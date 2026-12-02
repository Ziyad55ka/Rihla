import { createFixtureDatabase } from './fixture.mjs'
import { before, beforeEach, afterEach, after, test } from 'node:test'
import assert from 'node:assert/strict'

// US-21 / US-22: leaving a trip and handing over the administrator role.
let db
const ALICE = '11111111-1111-4111-8111-111111111111'
const BOB = '22222222-2222-4222-8222-222222222222'
const CAROL = '33333333-3333-4333-8333-333333333333'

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
const commitChecks = () => db.exec('set constraints all immediate')

before(async () => { db = await createFixtureDatabase() })
beforeEach(() => db.exec('begin'))
afterEach(async () => { await db.exec('rollback'); await root() })
after(() => db.close())

// Alice creates the trip; Bob joins before Carol.
async function trip(members = [BOB, CAROL]) {
  await role(ALICE)
  const created = await rpc('rihla_create_trip', ['A weekend away', ''])
  for (const user of members) {
    await role(ALICE)
    const invitation = await rpc('rihla_issue_invitation', [created.id])
    await role(user)
    await rpc('rihla_join_trip', [invitation.token])
    await root()
    await db.query("update public.trip_members set joined_at = joined_at + make_interval(secs => $3) where trip_id = $1 and user_id = $2", [created.id, user, members.indexOf(user) + 1])
  }
  return created.id
}
const admin = async (id) => (await db.query('select created_by from public.trips where id = $1', [id])).rows[0].created_by
const isMember = async (id, user) => (await db.query('select 1 from public.trip_members where trip_id = $1 and user_id = $2', [id, user])).rowCount === 1

test('a member leaves and their preferences go with them', async () => {
  const id = await trip()
  await role(CAROL)
  await rpc('rihla_save_preferences', [id, JSON.stringify({
    departure_city: 'Jeddah', max_budget_sar: '4500', available_start: '2026-12-10', available_end: '2026-12-15',
    destinations: { value: '', importance: 'Flexible' }, flights: { value: '', importance: 'Flexible' },
  })])
  const result = await rpc('rihla_leave_trip', [id, null])
  await commitChecks()
  assert.deepEqual(result, { left: true, archived: false, new_admin_id: null })
  await root()
  assert.equal(await isMember(id, CAROL), false)
  assert.equal((await db.query('select 1 from public.member_preferences where trip_id = $1 and user_id = $2', [id, CAROL])).rowCount, 0)
  assert.equal(await admin(id), ALICE)
})

test('the administrator leaving hands the role to the member who joined first', async () => {
  const id = await trip()
  await role(ALICE)
  const result = await rpc('rihla_leave_trip', [id, null])
  await commitChecks()
  assert.equal(result.new_admin_id, BOB)
  await root()
  assert.equal(await admin(id), BOB)
  await role(BOB)
  assert.equal((await rpc('rihla_get_trip', [id])).role, 'administrator')
})

test('the administrator can choose who takes over, but only a current member', async () => {
  const id = await trip()
  await role(ALICE)
  await refused(() => rpc('rihla_leave_trip', [id, ALICE]), 'invalid_new_admin')
  await refused(() => rpc('rihla_leave_trip', [id, '44444444-4444-4444-8444-444444444444']), 'invalid_new_admin')
  assert.equal((await rpc('rihla_leave_trip', [id, CAROL])).new_admin_id, CAROL)
  await commitChecks()
  await root()
  assert.equal(await admin(id), CAROL)
})

test('the last member leaving archives the trip', async () => {
  const id = await trip([])
  await role(ALICE)
  assert.equal((await rpc('rihla_leave_trip', [id, null])).archived, true)
  await commitChecks()
  await root()
  assert.notEqual((await db.query('select archived_at from public.trips where id = $1', [id])).rows[0].archived_at, null)
})

test('nobody can leave an approved trip, and outsiders cannot leave at all', async () => {
  const id = await trip()
  await role(BOB)
  await refused(() => rpc('rihla_leave_trip', ['55555555-5555-4555-8555-555555555555', null]), 'trip_access_denied')
  await root()
  await db.query('insert into public.proposal_generations(trip_id, latest_version, input_fingerprint) values ($1, 1, rihla_private.trip_inputs_fingerprint($1))', [id])
  const { rows } = await db.query(`insert into public.proposals(trip_id, version, option_number, data) values ($1, 1, 1, '{"revision":1,"id":"99999999-9999-4999-8999-999999999999"}') returning id`, [id])
  void rows
  await rpc('rihla_finalize_trip', [id, '99999999-9999-4999-8999-999999999999', ALICE, '{}'])
  await role(BOB)
  await refused(() => rpc('rihla_leave_trip', [id, null]), 'trip_approved')
})

test('the administrator cannot simply be removed without a hand-over', async () => {
  const id = await trip()
  await root()
  await db.query('delete from public.trip_members where trip_id = $1 and user_id = $2', [id, ALICE])
  await refused(() => commitChecks(), 'trip_admin_required')
})

test('a finalized trip takes no new members, but welcomes back an existing one', async () => {
  await role(ALICE)
  const created = await rpc('rihla_create_trip', ['A weekend away', ''])
  const invitation = await rpc('rihla_issue_invitation', [created.id])
  await root()
  await db.query("update public.trips set approved_at = now(), approved_proposal_id = gen_random_uuid() where id = $1", [created.id])
  await role(BOB)
  await refused(() => rpc('rihla_join_trip', [invitation.token]), 'trip_closed')
  await role(ALICE)
  assert.equal((await rpc('rihla_join_trip', [invitation.token])).already_member, true)
})
