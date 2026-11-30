import { describe, expect, it } from 'vitest'
import type { PlanningStatus } from '../types/planning'
import { nameList, nextStep } from './trip-stage'

const members = [
  { user_id: 'a', display_name: 'Eyad', role: 'administrator' as const },
  { user_id: 'z', display_name: 'Ziyad', role: 'member' as const },
  { user_id: 'l', display_name: 'Ali', role: 'member' as const },
]
const status = (extra: Partial<PlanningStatus> = {}): PlanningStatus => ({
  own_readiness: { status: 'Ready', missing_fields: [], has_saved_preferences: true },
  all_members_ready: true,
  member_readiness: members.map((m) => ({ user_id: m.user_id, status: 'Ready' as const })),
  member_dates: [],
  shared_dates: { status: 'available', start: '2027-01-10', end: '2027-01-15', duration_days: 6 },
  ...extra,
} as PlanningStatus)
const context = (extra = {}) => ({ members, me: 'a', isAdmin: true, proposals: { count: 0, stale: false, generating: false }, finalized: false, ...extra })

describe('A3 trip status: stage, next step and who we wait for', () => {
  it('names the members still adding preferences, never anyone else', () => {
    const step = nextStep(status({ all_members_ready: false, member_readiness: [{ user_id: 'a', status: 'Ready' }, { user_id: 'z', status: 'Incomplete' }, { user_id: 'l', status: 'Incomplete' }] }), context())
    expect(step.key).toBe('members')
    expect(step.waiting).toEqual(['Ziyad', 'Ali'])
    expect(nameList(step.waiting, 'en')).toBe('Ziyad and Ali')
    expect(nameList(step.waiting, 'ar')).toBe('Ziyad وAli')
  })

  it('asks me first when my own preferences are missing', () => {
    const step = nextStep(status({ own_readiness: { status: 'Incomplete', missing_fields: ['max_budget_sar'], has_saved_preferences: false } } as Partial<PlanningStatus>), context())
    expect([step.key, step.action]).toEqual(['you', 'preferences'])
  })

  it('tells the administrator to generate, and a member who generates', () => {
    expect(nextStep(status(), context()).key).toBe('generate')
    const member = nextStep(status(), context({ me: 'z', isAdmin: false }))
    expect([member.key, member.waiting]).toEqual(['waiting_admin', ['Eyad']])
    expect(nextStep(status(), context({ proposals: { count: 3, stale: true, generating: false } })).title).toBe('Generate the proposals again')
  })

  it('follows the trip to proposals, choosing and the final plan', () => {
    expect(nextStep(status(), context({ proposals: { count: 0, stale: false, generating: true } })).key).toBe('generating')
    expect(nextStep(status(), context({ proposals: { count: 3, stale: false, generating: false } })).key).toBe('choose')
    expect(nextStep(status(), context({ finalized: true })).action).toBe('final')
  })

  it('puts overlapping dates before anything else', () => {
    expect(nextStep(status({ shared_dates: { status: 'conflict', start: null, end: null, duration_days: null } } as Partial<PlanningStatus>), context()).key).toBe('conflict')
  })
})
