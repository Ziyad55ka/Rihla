import { createFixtureDatabase } from './fixture.mjs'
import { before, beforeEach, afterEach, after, test } from 'node:test'
import assert from 'node:assert/strict'

// US-23 / US-24: finalizing a proposal saves a frozen snapshot, locks the trip and
// lets each member read their own part of it. Real PostgreSQL in memory.
let db
const ALICE = '11111111-1111-4111-8111-111111111111'
const BOB = '22222222-2222-4222-8222-222222222222'
const STRANGER = '33333333-3333-4333-8333-333333333333'

async function role(user) {
  await db.exec('set local role authenticated')
  await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: user, role: 'authenticated' })])
}
const root = () => db.exec('reset role')
async function rpc(name, args = []) {
  const placeholders = args.map((_, index) => `$${index + 1}`).join(',')
  return (await db.query(`select public.${name}(${placeholders}) as result`, args)).rows[0].result
}
async function refused(action, message) {
  await db.exec('savepoint expected_failure')
  try { await assert.rejects(action, (error) => error.message === message) }
  finally { await db.exec('rollback to savepoint expected_failure; release savepoint expected_failure') }
}

before(async () => { db = await createFixtureDatabase() })
beforeEach(() => db.exec('begin'))
afterEach(async () => { await db.exec('rollback'); await root() })
after(() => db.close())

const prefs = (city) => JSON.stringify({
  departure_city: city, max_budget_sar: '4500', available_start: '2026-12-10', available_end: '2026-12-15',
  destinations: { value: '', importance: 'Flexible' }, flights: { value: '', importance: 'Flexible' },
})
const data = { revision: 1, flights: [{ origin: 'Riyadh', airline: 'A' }, { origin: 'Jeddah', airline: 'B' }] }
const snapshot = (proposal) => JSON.stringify({
  proposal: data,
  members: [
    { user_id: ALICE, display_name: 'Alice', administrator: true, departure_city: 'Riyadh', activity_ids: ['a1'] },
    { user_id: BOB, display_name: 'Bob', administrator: false, departure_city: 'Jeddah', activity_ids: [] },
  ],
  member_costs: { [ALICE]: { proposal_id: proposal, mine: 'alice' }, [BOB]: { proposal_id: proposal, mine: 'bob' } },
})

// Alice is the administrator, Bob a member; both have preferences and the saved
// proposals were generated from them.
async function tripWithProposal() {
  await role(ALICE)
  const trip = await rpc('rihla_create_trip', ['A weekend away', ''])
  await rpc('rihla_save_preferences', [trip.id, prefs('Riyadh')])
  const invitation = await rpc('rihla_issue_invitation', [trip.id])
  await role(BOB)
  await rpc('rihla_join_trip', [invitation.token])
  await rpc('rihla_save_preferences', [trip.id, prefs('Jeddah')])
  await root()
  await db.query('insert into public.proposal_generations(trip_id, latest_version, input_fingerprint) values ($1, 1, rihla_private.trip_inputs_fingerprint($1))', [trip.id])
  // The app's proposal id lives in data; the row has its own, different id.
  const proposal = '99999999-9999-4999-8999-999999999999'
  const { rows } = await db.query('insert into public.proposals(trip_id, version, option_number, data) values ($1, 1, 1, $2) returning id', [trip.id, JSON.stringify({ ...data, id: proposal })])
  await db.query("insert into public.activity_selections(proposal_id, user_id, activity_ids) values ($1, $2, '{}')", [rows[0].id, ALICE])
  return { trip: trip.id, proposal, row: rows[0].id }
}
const finalize = (trip, proposal, admin = ALICE) => rpc('rihla_finalize_trip', [trip, proposal, admin, snapshot(proposal)])

test('only the administrator finalizes, only the latest proposal, and only once', async () => {
  const { trip, proposal } = await tripWithProposal()
  await refused(() => finalize(trip, proposal, BOB), 'trip_access_denied')
  await refused(() => finalize(trip, trip), 'proposal_not_found')
  const approved = await finalize(trip, proposal)
  assert.equal(approved.approved_proposal_id, proposal)
  assert.equal((await db.query('select status from public.trips where id = $1', [trip])).rows[0].status, 'finalized')
  await refused(() => finalize(trip, proposal), 'trip_approved')
})

test('a proposal generated before the members changed cannot be finalized', async () => {
  const { trip, proposal } = await tripWithProposal()
  await role(BOB)
  await rpc('rihla_save_preferences', [trip, prefs('Dammam')])
  await root()
  await refused(() => finalize(trip, proposal), 'proposal_stale')
})

test('the snapshot is frozen and browsers cannot read the table directly', async () => {
  const { trip, proposal } = await tripWithProposal()
  await finalize(trip, proposal)
  await refused(() => db.query(`update public.trip_final_plans set snapshot = '{}' where trip_id = $1`, [trip]), 'final_plan_immutable')
  await role(BOB)
  await assert.rejects(() => db.query('select * from public.trip_final_plans'))
})

test('each member reads only their own flights, costs and choices from the snapshot', async () => {
  const { trip, proposal } = await tripWithProposal()
  await role(BOB)
  await refused(() => rpc('rihla_get_final_plan', [trip]), 'final_plan_not_found')
  await root()
  await finalize(trip, proposal)
  // A later change to the live proposal is not shown.
  await db.query(`update public.proposals set data = jsonb_set(data, '{refreshed}', 'true') where data->>'id' = $1`, [proposal])
  await role(BOB)
  const plan = await rpc('rihla_get_final_plan', [trip])
  assert.deepEqual(plan.proposal.flights, [{ origin: 'Jeddah', airline: 'B' }])
  assert.equal(plan.proposal.refreshed, undefined)
  assert.equal(plan.costs.mine, 'bob')
  assert.deepEqual(plan.activity_ids, [])
  assert.deepEqual(plan.members.map((m) => m.display_name), ['Alice', 'Bob'])
  assert.equal(JSON.stringify(plan).includes('departure_city'), false)
  await role(ALICE)
  assert.deepEqual((await rpc('rihla_get_final_plan', [trip])).activity_ids, ['a1'])
  await role(STRANGER)
  await refused(() => rpc('rihla_get_final_plan', [trip]), 'trip_access_denied')
})

test('finalizing queues one final-plan email per member', async () => {
  const { trip, proposal } = await tripWithProposal()
  await finalize(trip, proposal)
  const { rows } = await db.query("select user_id from rihla_private.trip_email_jobs where trip_id = $1 and event_key like 'final/%' order by user_id", [trip])
  assert.deepEqual(rows.map((r) => r.user_id), [ALICE, BOB])
  const job = await rpc('rihla_claim_trip_email')
  assert.ok(['final', 'ready'].includes(job.kind))
})

test('after finalizing members can no longer change their choices or the proposals', async () => {
  const { trip, proposal } = await tripWithProposal()
  await finalize(trip, proposal)
  await role(BOB)
  await refused(() => rpc('rihla_save_preferences', [trip, prefs('Riyadh')]), 'trip_approved')
  await refused(() => rpc('rihla_leave_trip', [trip, null]), 'trip_approved')
  await root()
  const { rows } = await db.query("select id from public.proposals where data->>'id' = $1", [proposal])
  await refused(() => db.query('insert into public.activity_selections(proposal_id, user_id) values ($1, $2)', [rows[0].id, BOB]), 'trip_approved')
  await refused(() => db.query(`update public.proposals set data = '{"revision":2}' where id = $1`, [rows[0].id]), 'trip_approved')
  await refused(() => db.query("update public.proposal_generations set locked_until = now() + interval '5 minutes' where trip_id = $1", [trip]), 'trip_approved')
})

test('finalizing reads the members choices through the proposal row', async () => {
  const { trip, proposal } = await tripWithProposal()
  const inputs = await rpc('rihla_final_plan_inputs', [trip, proposal, ALICE])
  assert.equal(inputs.proposal.id, proposal)
  assert.deepEqual(inputs.members.map((m) => m.departure_city), ['Riyadh', 'Jeddah'])
})
