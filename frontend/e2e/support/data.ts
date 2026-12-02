import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Test data in the hosted Supabase project (docs/e2e.md):
 * - users are rihla.test+<id>@gmail.com, created confirmed through the admin API,
 *   so no email is sent;
 * - every trip title starts with "[TEST]";
 * - every created ID is recorded in backend/evals/created-data.json. Nothing is
 *   deleted automatically: cleanup is only ever by these recorded IDs.
 * Keys are read from backend/.env and never printed.
 */
const here = dirname(fileURLToPath(import.meta.url))
const BACKEND_DIR = resolve(here, '../../../backend')
export const RECORD_FILE = resolve(BACKEND_DIR, 'evals/created-data.json')
export const BACKEND = 'http://localhost:8002'

function readEnv(): Record<string, string> {
  const values: Record<string, string> = {}
  for (const line of readFileSync(resolve(BACKEND_DIR, '.env'), 'utf8').split('\n')) {
    const match = /^([A-Z_]+)=(.*)$/.exec(line.trim())
    if (match) values[match[1]] = match[2]
  }
  return values
}
const env = readEnv()
const SUPABASE_URL = env.SUPABASE_URL.replace(/\/+$/, '')

export interface TestUser { id: string; email: string; password: string; name: string }
interface Run { run: string; kind: string; started_at: string; users: TestUser[]; trips: { id: string; title: string }[] }
interface Record_ { note: string; runs: Run[] }

function load(): Record_ {
  if (!existsSync(RECORD_FILE)) return { note: 'Created by E2E tests and evals. Cleanup only by these IDs, after approval.', runs: [] }
  return JSON.parse(readFileSync(RECORD_FILE, 'utf8')) as Record_
}
function save(record: Record_) {
  mkdirSync(dirname(RECORD_FILE), { recursive: true })
  writeFileSync(RECORD_FILE, JSON.stringify(record, null, 2) + '\n')
}

/** One run per test file run, so cleanup can be decided per run. */
export function startRun(kind: string): string {
  const run = `${kind}-${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}-${randomBytes(2).toString('hex')}`
  const record = load()
  record.runs.push({ run, kind, started_at: new Date().toISOString(), users: [], trips: [] })
  save(record)
  return run
}

function update(run: string, change: (entry: Run) => void) {
  const record = load()
  const entry = record.runs.find((item) => item.run === run)
  if (!entry) throw new Error(`Unknown run ${run}`)
  change(entry)
  save(record)
}

export function recordTrip(run: string, id: string, title: string) {
  update(run, (entry) => { entry.trips.push({ id, title }) })
}

/** A confirmed test account with a profile name. */
export async function createUser(run: string, name: string): Promise<TestUser> {
  const tag = `${run.split('-').slice(-2).join('')}${randomBytes(2).toString('hex')}`
  const email = `rihla.test+${tag}@gmail.com`
  const password = `T${randomBytes(9).toString('base64url')}9!`
  const response = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: 'POST',
    headers: { apikey: env.SUPABASE_SECRET_KEY, Authorization: `Bearer ${env.SUPABASE_SECRET_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, email_confirm: true }),
  })
  if (!response.ok) throw new Error(`Could not create a test user (HTTP ${response.status}).`)
  const { id } = await response.json() as { id: string }
  const user = { id, email, password, name }
  update(run, (entry) => { entry.users.push(user) })
  await setProfileName(user)
  return user
}

export async function accessToken(user: TestUser): Promise<string> {
  const response = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: user.email, password: user.password }),
  })
  if (!response.ok) throw new Error(`Test sign-in failed (HTTP ${response.status}).`)
  return ((await response.json()) as { access_token: string }).access_token
}

async function setProfileName(user: TestUser) {
  const token = await accessToken(user)
  const response = await fetch(`${BACKEND}/api/profile`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ display_name: user.name }),
  })
  if (!response.ok) throw new Error(`Could not name the test user (HTTP ${response.status}).`)
}
