import type { PlanningStatus } from '../types/planning'

export type TripStage = { key: 'you' | 'members' | 'conflict' | 'ai'; label: string; detail: string }

export function tripStage(status: PlanningStatus): TripStage {
  if (status.shared_dates.status === 'conflict') return {
    key: 'conflict', label: 'Dates do not overlap', detail: 'Update your dates to find a shared travel window.',
  }
  if (status.own_readiness.status === 'Incomplete') return {
    key: 'you', label: 'Waiting for your preferences', detail: 'Add your travel essentials to move the plan forward.',
  }
  if (status.all_members_ready === true && status.shared_dates.status === 'available') return {
    key: 'ai', label: 'Ready for AI proposals', detail: 'Your group is ready. Open the trip to see or generate proposals.',
  }
  return { key: 'members', label: 'Waiting for members’ preferences', detail: 'Your part is done. Give your people a little time.' }
}

/** What the proposals part of the trip looks like, from the proposals panel. */
export interface ProposalsState { count: number; stale: boolean; generating: boolean }

export interface NextStep {
  key: 'final' | 'conflict' | 'you' | 'members' | 'generating' | 'generate' | 'waiting_admin' | 'choose'
  /** Which stage the trip is at. */
  label: string
  /** What to do now, in a few words. */
  title: string
  detail: string
  /** Who the trip is waiting for, by name. Empty when nobody. */
  waiting: string[]
  action: 'preferences' | 'proposals' | 'final' | null
}

/** A3: the trip page always answers what stage the trip is at, what I need to do
 * now and who we are waiting for. Names only, never anyone's preferences. */
export function nextStep(status: PlanningStatus, context: {
  members: { user_id: string; display_name: string; role: 'administrator' | 'member' }[]
  me: string | null; isAdmin: boolean; proposals: ProposalsState | null; finalized: boolean
}): NextStep {
  const admin = context.members.find((member) => member.role === 'administrator')?.display_name ?? ''
  const step = (key: NextStep['key'], label: string, title: string, detail: string, action: NextStep['action'], waiting: string[] = []): NextStep =>
    ({ key, label, title, detail, waiting, action })
  if (context.finalized) return step('final', 'Final plan ready', 'Your trip is final', 'Open the final plan for your flights, hotels, daily plan and costs.', 'final')
  if (status.shared_dates.status === 'conflict') return step('conflict', 'Dates do not overlap', 'Choose dates that overlap', 'Update your dates to find a shared travel window.', 'preferences')
  if (status.own_readiness.status === 'Incomplete') return step('you', 'Collecting preferences', 'Add your travel essentials', 'Your preferences help Rihla plan a trip that suits everyone.', 'preferences')
  if (status.all_members_ready !== true) {
    const ready = new Set((status.member_readiness ?? []).filter((item) => item.status === 'Ready').map((item) => item.user_id))
    const waiting = context.members.filter((member) => member.user_id !== context.me && !ready.has(member.user_id)).map((member) => member.display_name)
    return step('members', 'Collecting preferences', 'Your part is done', waiting.length ? 'They’re still adding their preferences.' : 'Give your people a little time.', null, waiting)
  }
  const proposals = context.proposals
  if (proposals?.generating) return step('generating', 'Preparing proposals', 'Proposals are on their way', 'Rihla is checking live flights and hotels. This takes a few minutes.', 'proposals')
  if (!proposals || proposals.count === 0 || proposals.stale) {
    return context.isAdmin
      ? step('generate', 'Ready for proposals', proposals?.stale ? 'Generate the proposals again' : 'Generate the proposals', proposals?.stale ? 'The group’s details changed since the last proposals.' : 'Everyone is ready. Rihla will suggest up to three trips.', 'proposals')
      : step('waiting_admin', 'Ready for proposals', 'Everyone is ready', 'The administrator generates the proposals.', null, admin ? [admin] : [])
  }
  return context.isAdmin
    ? step('choose', 'Choosing a proposal', 'Compare and approve one', 'Open a proposal to request changes, then approve the one the group agrees on.', 'proposals')
    : step('choose', 'Choosing a proposal', 'Compare the proposals', 'The administrator approves the one the group agrees on.', 'proposals', admin ? [admin] : [])
}

/** "Ziyad and Ali" / "زياد وعلي", in the page language. */
export function nameList(names: string[], locale: string): string {
  try { return new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' }).format(names) }
  catch { return names.join(', ') }
}
