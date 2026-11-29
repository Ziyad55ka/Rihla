import type { Proposal, ProposalCosts } from './proposal'

/** US-24: `GET /api/trips/{trip_id}/final-plan`. Read only from the frozen snapshot;
 * flights, costs and activity choices are the caller's own. */
export interface FinalPlan {
  trip_id: string
  proposal_id: string
  finalized_at: string
  proposal: Proposal
  members: { display_name: string; administrator: boolean }[]
  costs: ProposalCosts | null
  activity_ids: string[]
}
