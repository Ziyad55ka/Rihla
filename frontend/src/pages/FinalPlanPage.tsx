import { useEffect, useState } from 'react'
import { MobileTopBar } from '../components/mobile/MobileTopBar'
import { usePhone } from '../components/mobile/usePhone'
import { MobileProposalHeader } from '../components/proposal-details/MobileProposalHeader'
import { BadgeCheck, BedDouble, CalendarDays, Link2, Plane, Users } from 'lucide-react'
import { DailyActivityPlan } from '../components/ActivitiesPanel'
import { BookFlight } from '../components/proposal-details/FlightActions'
import { PlacePhoto } from '../components/proposal-details/PlacePhoto'
import { CostsAndCompatibility } from '../components/proposal-details/CostsAndCompatibility'
import { airlineName } from '../lib/airlines'
import { getFinalPlan } from '../lib/finalPlan'
import { useLanguage } from '../lib/language'
import { calendarDate } from '../lib/planning'
import { placeName } from '../lib/places'
import { proposalTitle } from '../lib/proposals'
import type { FinalPlan } from '../types/finalPlan'
import '../planning.css'
import '../proposals.css'
import '../proposal-details.css'
import '../activities.css'

/** US-24: the agreed plan, read only from the snapshot saved when it was finalized. */
export function FinalPlanView({ plan }: { plan: FinalPlan }) {
  const { t, language, locale } = useLanguage()
  const proposal = plan.proposal
  const phone = usePhone()
  // US-24-AC01: the sources saved with the plan. Flight sources are never listed, and only safe links are shown.
  const sources = (proposal.sources ?? []).filter(source => source.kind !== 'flight' && source.url.startsWith('https://'))
  // No ticket link for flights that cannot be booked: past dates or not confirmed.
  const passed = proposal.start_date < new Date().toISOString().slice(0, 10)
  const bookable = (route: FinalPlan['proposal']['flights'][number]) => !passed && route.legs.length > 0 && route.group_availability !== 'not_found' && (route.schedule_confirmed === true || route.group_availability === 'available')
  const sar = (value: string | number | null | undefined) => value === null || value === undefined ? t('Not available') : Number(value).toLocaleString(locale, { style: 'currency', currency: 'SAR', maximumFractionDigits: 0 })
  return <article className="proposal-details final-plan">
    {phone && <div className="m-final-hero">
      <span className="m-badge"><BadgeCheck size={14} aria-hidden="true" /> {t('Final plan')} · {t('Finalized on {date}', { date: new Date(plan.finalized_at).toLocaleDateString(locale, { dateStyle: 'medium' }) })}</span>
      <MobileProposalHeader proposal={proposal} costs={plan.costs ?? undefined} />
      <ul className="final-plan-members" aria-label={t('Travellers')}>{plan.members.map(member => <li key={member.display_name}>{member.display_name}{member.administrator && <small> · {t('Trip administrator')}</small>}</li>)}</ul>
    </div>}
    {!phone && <header className="details-card final-plan-hero">
      <span className="final-plan-badge"><BadgeCheck size={18} aria-hidden="true" /> {t('Final plan')}</span>
      <h1><bdi>{proposalTitle(proposal, language)}</bdi></h1>
      <p className="details-hint"><bdi>{placeName(proposal.destination, language, proposal.destination_ar)}</bdi> · {calendarDate(proposal.start_date, locale)} – {calendarDate(proposal.end_date, locale)}</p>
      <p className="details-hint">{t('Finalized on {date}', { date: new Date(plan.finalized_at).toLocaleDateString(locale, { dateStyle: 'long' }) })}</p>
      <ul className="final-plan-members" aria-label={t('Travellers')}><Users size={16} aria-hidden="true" />{plan.members.map(member => <li key={member.display_name}>{member.display_name}{member.administrator && <small> · {t('Trip administrator')}</small>}</li>)}</ul>
    </header>}

    <section className="final-plan-section" aria-labelledby="final-flights">
      <h2 id="final-flights" className="details-title"><span className="details-title-icon"><Plane size={20} aria-hidden="true" /></span><span>{t('Your flights')}</span></h2>
      {proposal.flights.length === 0 ? <p className="details-card details-hint">{t('Not available')}</p> : proposal.flights.map(route => <div key={route.origin} className="details-card final-plan-flight">
        <h3><bdi>{placeName(route.origin, language)}</bdi> ⇄ <bdi>{placeName(proposal.destination, language, proposal.destination_ar)}</bdi></h3>
        <ul>{route.legs.map(leg => <li key={`${leg.direction}-${leg.date}`}>
          <strong>{t(leg.direction === 'outbound' ? 'Outbound' : 'Return')}</strong>
          <span>{calendarDate(leg.date, locale)}</span>
          <span><bdi>{airlineName(leg.airline.value ?? route.airline.value ?? '', language) || t('Not available')}</bdi>{leg.flight_number && ` · ${leg.flight_number}`}</span>
          {leg.departure_time && <span>{leg.departure_time.slice(11, 16)}</span>}
        </li>)}</ul>
        <p className="final-plan-price">{t('Per person when finalized')}: <strong>{sar(route.price_per_person.amount_sar)}</strong></p>
        {bookable(route) ? <>
          <p className="details-hint">{t('Flight prices change. Check today’s price before you book.')}</p>
          {(() => { const ticket = route.legs.map(leg => leg.booking_url).find(url => url?.startsWith('https://')); return ticket && <a className="details-text-link" href={ticket} target="_blank" rel="noopener noreferrer">{t('Open the tickets')}</a> })()}
          <BookFlight tripId={plan.trip_id} proposalId={plan.proposal_id} leg="round_trip" label={t('Check today’s price and book')} cooldownMinutes={2} onChanged={() => undefined} />
        </> : <p className="details-note" role="status">{t(passed ? 'These dates have passed, so these flights can no longer be booked.' : 'These flights were not confirmed for these dates, so no booking link is shown.')}</p>}
      </div>)}
    </section>

    <section className="final-plan-section" aria-labelledby="final-stays">
      <h2 id="final-stays" className="details-title"><span className="details-title-icon"><BedDouble size={20} aria-hidden="true" /></span><span>{t('Accommodation')}</span></h2>
      <ol className="final-plan-stays">{proposal.cities.map(stay => <li key={stay.order} className="details-card">
        {(stay.hotel_image ?? stay.image) && <PlacePhoto image={stay.hotel_image ?? stay.image} place={stay.hotel_name.value ?? stay.city} />}
        <h3><span className="details-order">{stay.order}</span> <bdi>{placeName(stay.city, language, stay.city_ar)}</bdi></h3>
        <p className="details-hint">{t('{count} nights', { count: stay.nights })}</p>
        <p><bdi>{stay.hotel_name.value ?? t('Hotel to choose · estimated price')}</bdi></p>
        <p className="final-plan-price">{t('Per night')}: <strong>{sar(stay.hotel_price_per_night.amount_sar)}</strong></p>
        <p className="details-hint">{t('The price may be better when you book.')}</p>
        {(stay.hotel_url ?? stay.booking_url) && <a className="details-text-link" href={(stay.hotel_url ?? stay.booking_url) as string} target="_blank" rel="noopener noreferrer">{t('Open the hotel')}</a>}
      </li>)}</ol>
    </section>

    <section className="final-plan-section final-plan-days" aria-labelledby="final-days">
      <h2 id="final-days" className="details-title"><span className="details-title-icon"><CalendarDays size={20} aria-hidden="true" /></span><span>{t('Your daily plan')}</span></h2>
      <DailyActivityPlan proposal={proposal} ids={plan.activity_ids} />
    </section>

    <CostsAndCompatibility proposal={proposal} costs={plan.costs ?? undefined} final />

    {sources.length > 0 && <section className="final-plan-section final-plan-sources" aria-labelledby="final-sources">
      <h2 id="final-sources" className="details-title"><span className="details-title-icon"><Link2 size={20} aria-hidden="true" /></span><span>{t('Sources')}</span></h2>
      <p className="details-hint">{t('Where the details in this plan came from, as saved when it was finalized.')}</p>
      <ol className="details-card final-plan-source-list">
        {sources.map(source => <li key={source.id}>
          <a className="details-text-link" href={source.url} target="_blank" rel="noopener noreferrer"><bdi>{source.title || source.url}</bdi></a>
          {source.retrieved_at && <small className="details-hint"> · {t('Read on {date}', { date: new Date(source.retrieved_at).toLocaleDateString(locale, { dateStyle: 'medium' }) })}</small>}
        </li>)}
      </ol>
    </section>}
  </article>
}

export function FinalPlanPage({ tripId, onBack }: { tripId: string; onBack: () => void }) {
  const { t } = useLanguage()
  const [plan, setPlan] = useState<FinalPlan | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setError('')
    getFinalPlan(tripId, controller.signal).then(value => { if (!controller.signal.aborted) setPlan(value) })
      .catch((cause: unknown) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not load the final plan.') })
    return () => controller.abort()
  }, [tripId, attempt])
  return <section className="final-plan-page">
    <MobileTopBar onBack={onBack} backLabel={t('Back to the trip')} title={t('Final plan')} />
    <button type="button" className="trip-back" onClick={onBack}>← {t('Back to the trip')}</button>
    {error ? <div className="trip-feedback trip-feedback--error" role="alert">{t(error)} <button type="button" className="trip-text-button" onClick={() => setAttempt(value => value + 1)}>{t('Try again')}</button></div>
      : !plan ? <p className="trip-loading" role="status">{t('Loading the final plan…')}</p>
      : <FinalPlanView plan={plan} />}
  </section>
}
