import { describe, expect, it } from 'vitest'
import { askedUsToSuggest, discoveryInterests } from './discovery'
import { formatInterestPreference } from './preferences'

it('turns answers into interests and soft wishes without inventing bookable destinations', () => {
  const result = discoveryInterests({ experience: 'beach', pace: 'relaxed', reach: 'nearby' })
  expect(result.focus).toEqual(['beaches_water', 'nature_outdoors'])
  expect(result.notes.join(' ')).toContain('when feasible')
  expect(result).not.toHaveProperty('price')
  expect(result).not.toHaveProperty('destination')
})

it('keeps surprise answers open to the group planner', () => {
  expect(discoveryInterests({ experience: 'surprise', pace: 'balanced', reach: 'anywhere' }).focus).toEqual([])
})

describe('askedUsToSuggest', () => {
  it('is true when the interests came from the "Not sure where to go?" answers', () => {
    const answers = discoveryInterests({ experience: 'surprise', pace: 'active', reach: 'anywhere' })
    expect(askedUsToSuggest(formatInterestPreference(answers.focus, answers.notes.join('\n')))).toBe(true)
  })
  it('is false when the member chose their own interests', () => {
    expect(askedUsToSuggest(formatInterestPreference(['landmarks', 'food'], 'quiet places'))).toBe(false)
    expect(askedUsToSuggest('')).toBe(false)
    expect(askedUsToSuggest(null)).toBe(false)
  })
})
