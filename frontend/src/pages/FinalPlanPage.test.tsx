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
    schedule_confirmed: true, legs: [{ direction: 'outbound', date: '2026-12-13', airline: info('Saudia'), duration: info('3h'), price: price('450'), booking_url: null, flight_number: 'SV301' }] }],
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
  it('offers tickets only for confirmed flights on dates still ahead', () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-01T00:00:00Z'))
    try {
      expect(renderToStaticMarkup(<LanguageProvider><FinalPlanView plan={plan} /></LanguageProvider>)).toContain('Check today’s price and book')
      const unconfirmed = { ...plan, proposal: { ...proposal, flights: proposal.flights.map(route => ({ ...route, schedule_confirmed: false })) } }
      expect(renderToStaticMarkup(<LanguageProvider><FinalPlanView plan={unconfirmed} /></LanguageProvider>)).toContain('not confirmed for these dates')
      vi.setSystemTime(new Date('2027-01-01T00:00:00Z'))
      const html = renderToStaticMarkup(<LanguageProvider><FinalPlanView plan={plan} /></LanguageProvider>)
      expect(html).toContain('These dates have passed')
      expect(html).not.toContain('Open the tickets')
    } finally { vi.useRealTimers() }
  })
  it('lists the sources saved with the plan, but not flight sources or unsafe links (US-24-AC01)', () => {
    const sources = [
      { id: 1, title: 'Cairo hotel guide', url: 'https://example.com/cairo-hotels', kind: 'booking', retrieved_at: '2026-11-28T09:00:00Z' },
      { id: 2, title: 'Flight search page', url: 'https://example.com/flights', kind: 'flight' },
      { id: 3, title: 'Unsafe page', url: 'javascript:alert(1)', kind: 'ideas' },
    ]
    const withSources = { ...plan, proposal: { ...proposal, sources } as unknown as Proposal }
    const html = renderToStaticMarkup(<LanguageProvider><FinalPlanView plan={withSources} /></LanguageProvider>)
    expect(html).toContain('Sources')
    expect(html).toContain('href="https://example.com/cairo-hotels"')
    expect(html).toContain('Cairo hotel guide')
    expect(html).toContain('Read on')
    expect(html).not.toContain('Flight search page')
    expect(html).not.toContain('Unsafe page')
    expect(renderToStaticMarkup(<LanguageProvider><FinalPlanView plan={plan} /></LanguageProvider>)).not.toContain('final-sources')
  })
  it('has its own address under the trip', () => {
    const id = '44444444-4444-4444-8444-444444444444'
    expect(readRoute(`/trips/${id}/final-plan`)).toEqual({ page: 'final-plan', tripId: id })
    expect(readRoute(`/trips/${id}/preferences`)).toEqual({ page: 'preferences', tripId: id })
  })
})
