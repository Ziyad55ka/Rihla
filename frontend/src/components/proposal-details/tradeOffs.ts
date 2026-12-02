import type { Proposal } from '../../types/proposal'

/** Trade-offs worth showing: a topic whose Flexible check was met has nothing given up, whatever the AI wrote. */
export function visibleTradeOffs(proposal: Proposal) {
  const checks = proposal.compatibility ?? []
  const met = new Set(checks.filter((item) => item.importance === 'Flexible' && item.status === 'met' && !checks.some((other) => other.topic === item.topic && other.importance === 'Flexible' && other.status !== 'met')).map((item) => item.topic))
  return proposal.flexible_adjustments.filter((item) => !met.has(item.category))
}
