import type { InterestFocus } from './preferences'

export type DiscoveryAnswers = {
  experience: 'culture' | 'beach' | 'adventure' | 'surprise'
  pace: 'relaxed' | 'balanced' | 'active'
  reach: 'nearby' | 'anywhere'
}

const PACE_NOTES = { relaxed: 'A relaxed trip with free time.', balanced: 'A balanced mix of activities and rest.', active: 'An active trip with varied experiences.' } as const
const REACH_NOTES = { nearby: 'Prefer a nearby destination and shorter travel time when feasible.', anywhere: 'Open to international destinations when feasible.' } as const

/**
 * True when the member answered "Not sure where to go?" instead of choosing their own interests.
 * Those members get activities suggested and their days planned for them after generation.
 */
export function askedUsToSuggest(interests: string | null | undefined): boolean {
  if (!interests) return false
  return [...Object.values(PACE_NOTES), ...Object.values(REACH_NOTES)].some((note) => interests.includes(note))
}

export function discoveryInterests(answers: DiscoveryAnswers): { focus: InterestFocus[]; notes: string[] } {
  const focus: Record<DiscoveryAnswers['experience'], InterestFocus[]> = {
    culture: ['landmarks', 'museums_history', 'food'],
    beach: ['beaches_water', 'nature_outdoors'],
    adventure: ['adventure_sports', 'nature_outdoors'],
    surprise: [],
  }
  return { focus: focus[answers.experience], notes: [PACE_NOTES[answers.pace], REACH_NOTES[answers.reach]] }
}
