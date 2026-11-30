import { authenticatedRequest } from './http'
import type { FinalPlan } from '../types/finalPlan'

/** US-24: 404 until the trip is finalized. */
export const getFinalPlan = (tripId: string, signal?: AbortSignal) =>
  authenticatedRequest<FinalPlan>(`/api/trips/${encodeURIComponent(tripId)}/final-plan`, { signal })
