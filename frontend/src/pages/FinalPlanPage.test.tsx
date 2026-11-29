import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LanguageProvider } from '../lib/language'
import { readRoute } from '../lib/navigation'
import type { FinalPlan } from '../types/finalPlan'
import type { Proposal } from '../types/proposal'
import { FinalPlanView } from './FinalPlanPage'

const info = (value: string | null) => ({ value, status: 'Sourced' as const, evidence: [] })
const price = (amount: string | null) => ({ amount_sar: amount, status: 'Sourced' as const, evidence: [] })
const proposal = {
  id: 'p1', trip_id: 't1', version: 1, option_number: 1, title: 'Cairo week', destination: 'Egypt', start_date: '2026-12-13', end_date: '2026-12-17',
  cities: [{ order: 1, city: 'Cairo', nights: 4, hotel_name: info('Nile Hotel'), hotel_price_per_night: price('450'), booking_url: null }],
  flights: [{ origin: 'Riyadh', trip_type: 'round_trip', airline: info('Saudia'), duration: info('3h'), price_per_person: price('900'),
    legs: [{ direction: 'outbound', date: '2026-12-13', airline: info('Saudia'), duration: info('3h'), price: price('450'), booking_url: null, flight_number: 'SV301' }] }],
  intercity_transport: [], flexible_adjustments: [], budget_status: 'within_group_budget', sources: [],
} as unknown as Proposal
const plan: FinalPlan = {
  trip_id: 't1', proposal_id: 'p1', finalized_at: '2026-11-29T10:00:00Z', proposal, costs: null, activity_ids: [],
  members: [{ display_name: 'Alice', administrator: true }, { display_name: 'Bob', administrator: false }],
}

beforeEach(() => {
  const saved = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => saved.set(key, value) })
})

describe('FinalPlanView', () => {
  it('shows the frozen plan: travellers, flights, hotels and the daily plan', () => {
    const html = renderToStaticMarkup(<LanguageProvider><FinalPlanView plan={plan} /></LanguageProvider>)
    expect(html).toContain('Final plan')
    expect(html).toContain('Cairo week')
    expect(html).toContain('Alice')
    expect(html).toContain('Trip administrator')
    expect(html).toContain('SV301')
    expect(html).toContain('Nile Hotel')
    expect(html).toContain('Your daily plan')
  })
  it('has its own address under the trip', () => {
    const id = '44444444-4444-4444-8444-444444444444'
    expect(readRoute(`/trips/${id}/final-plan`)).toEqual({ page: 'final-plan', tripId: id })
    expect(readRoute(`/trips/${id}/preferences`)).toEqual({ page: 'preferences', tripId: id })
  })
})
