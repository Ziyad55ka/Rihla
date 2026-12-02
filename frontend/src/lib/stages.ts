import { ApiError } from './http'

/** A2: the step of generation or revision that stopped, in plain words. */
export type FailureStage = 'flights' | 'research' | 'planner' | 'validation' | 'save'

export const stageLabels: Record<FailureStage, string> = {
  flights: 'Stopped while checking flights.',
  research: 'Stopped while searching hotels, places and prices.',
  planner: 'Stopped while the AI was planning.',
  validation: 'Stopped while checking the plan against the group’s requirements.',
  save: 'Stopped while saving.',
}

export function readStage(value: unknown): FailureStage | null {
  return typeof value === 'string' && value in stageLabels ? value as FailureStage : null
}

/** The stage carried by a failed request, if the backend named one. */
export function failureStage(cause: unknown): FailureStage | null {
  const detail = cause instanceof ApiError ? cause.detail : null
  return typeof detail === 'object' && detail !== null && 'stage' in detail ? readStage(detail.stage) : null
}
