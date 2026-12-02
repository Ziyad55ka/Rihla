import { useEffect, useRef, useState } from 'react'
import { MobileTopBar } from '../components/mobile/MobileTopBar'
import { AiStatus } from '../components/AiStatus'
import { ActivitiesSection } from '../components/proposal-details/ActivitiesSection'
import { CityStaysSection } from '../components/proposal-details/CityStaysSection'
import { CostsAndCompatibility } from '../components/proposal-details/CostsAndCompatibility'
import { FlightsSection } from '../components/proposal-details/FlightsSection'
import { BackIcon } from '../components/proposal-details/icons'
import { ProposalHeader } from '../components/proposal-details/ProposalHeader'
import { SmartSummary } from '../components/proposal-details/SmartSummary'
import { ProposalFeedback } from '../components/proposal-details/ProposalFeedback'
import { TripApproval } from '../components/proposal-details/TripApproval'
import { FlightPriceReview } from '../components/FlightPriceReview'
import { TransfersSection } from '../components/proposal-details/TransfersSection'
import { openingMessages } from '../lib/aiStatus'
import { useLanguage } from '../lib/language'
import { useSectionReveal } from '../lib/motion'
import { BedDouble, CircleDollarSign, Compass, Plane, Route, UsersRound } from 'lucide-react'
import { Collapsible } from '../components/mobile/Collapsible'
import { StickyActions } from '../components/mobile/StickyActions'
import { usePhone } from '../components/mobile/usePhone'
import { MobileProposalHeader } from '../components/proposal-details/MobileProposalHeader'
import { CostsSection } from '../components/proposal-details/CostsSection'
import { CompatibilitySection } from '../components/proposal-details/CompatibilitySection'
import { nightsLabel } from '../components/proposal-details/nights'
import { placeName } from '../lib/places'
import { durationLabel } from '../lib/proposals'
import { getPreferences } from '../lib/preferences'
import { askedUsToSuggest } from '../lib/discovery'
import { getProposals } from '../lib/proposals'
import { getTrip } from '../lib/trips'
import type { StoredProposals } from '../types/proposal'
import '../planning.css'
import '../proposals.css'
import '../proposal-details.css'

export function ProposalDetailView({ stored, proposalId, isAdmin, onBack, onChanged = () => undefined, suggestForMe = false }: { stored: StoredProposals; proposalId: string; isAdmin: boolean; onBack: () => void; onChanged?: () => void; suggestForMe?: boolean }) {
  const { t, language, locale } = useLanguage()
  const root = useRef<HTMLElement>(null)
  useSectionReveal(root)
  const phone = usePhone()
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const [approvalRequest, setApprovalRequest] = useState(0)
  const [approvalBlocked, setApprovalBlocked] = useState(true)
  // Opening Activities is the request: the search starts without asking again.
  const [activitiesOpened, setActivitiesOpened] = useState(false)
  const proposal = stored.proposals.find((item) => item.id === proposalId)
  const revision = proposal?.revision ?? 1
  const back = <><MobileTopBar onBack={onBack} backLabel={t('Back to the trip')} title={proposal ? t('Option {number}', { number: proposal.option_number.toLocaleString(locale) }) : ''}
    language={false} trailing={revision > 1 ? <span className="m-badge">{t('Version {number}', { number: revision.toLocaleString(locale) })}</span> : undefined} />
    <button type="button" className="trip-back" onClick={onBack}><BackIcon rtl={language === 'ar'} /> {t('Back to the trip')}</button></>
  if (!proposal) return <section className="proposal-details">{back}
    <div className="trip-state-panel"><h3 role="status">{t('This proposal has been replaced.')}</h3><button type="button" className="trip-secondary" onClick={onBack}>{t('Back to the trip')}</button></div>
  </section>
  const approved = Boolean(stored.approved_at)
  const limits = { freshHours: stored.price_fresh_hours ?? 3, staleHours: stored.price_stale_hours ?? 24, fallback: stored.generated_at }
  const costs = stored.costs?.find((item) => item.proposal_id === proposal.id)
  const stale = stored.needs_regeneration
  const adminActions = isAdmin && !approved
  if (phone) {
    const flight = proposal.flights[0]
    const firstStay = proposal.cities[0]
    const nights = proposal.cities.reduce((sum, stay) => sum + stay.nights, 0)
    const total = costs?.scenarios.find((scenario) => scenario.rooms === 'single')?.per_person_total
    // Each part keeps its own direction (airline names can be Arabic on an English page).
    const join = (parts: (string | null | undefined | false)[]) => parts.filter(Boolean).map((part, index) => <span key={index}>{index > 0 && ' · '}<bdi>{part}</bdi></span>)
    return <article className={`proposal-details m-proposal-details${adminActions ? ' m-has-actions' : ''}`} ref={root}>
      {back}
      <MobileProposalHeader proposal={proposal} costs={costs} stale={stale} />
      <p className="m-proposal-estimate">{t('Estimated · check final fees and availability')}</p>
      <SmartSummary proposal={proposal} stale={stale} />
      <FlightPriceReview routes={proposal.flights} minutes={stored.price_review_minutes ?? 15} />
      {stale && <p className="proposals-review" role="status">{t(isAdmin ? 'The trip’s details changed after these proposals were generated. Generate them again to include the changes.' : 'The trip’s details changed after these proposals were generated. The administrator needs to generate them again.')}</p>}
      <Collapsible defaultOpen title={t('Flights')} icon={<Plane size={20} />} summary={flight ? join([flight.airline.value, durationLabel(flight.duration.value, language, locale)]) : t('Not available')}>
        <FlightsSection key={proposal.revision} proposal={proposal} isAdmin={isAdmin} limits={limits} cooldownMinutes={stored.refresh_cooldown_minutes ?? 2} onChanged={onChanged} />
      </Collapsible>
      <Collapsible title={t('Stays')} icon={<BedDouble size={20} />} summary={join([firstStay?.hotel_stars ? `${firstStay.hotel_stars.toLocaleString(locale)}★` : null, firstStay?.area, nightsLabel(nights, language, t, locale)])}>
        <CityStaysSection proposal={proposal} limits={limits} />
      </Collapsible>
      {proposal.intercity_transport.length > 0 && <Collapsible title={t('Travel between cities')} icon={<Route size={20} />} summary={proposal.intercity_transport.map((leg) => `${placeName(leg.from_city, language)} → ${placeName(leg.to_city, language)}`).join(' · ')}>
        <TransfersSection proposal={proposal} />
      </Collapsible>}
      <Collapsible title={t('Activities')} icon={<Compass size={20} />} onToggle={(open) => { if (open) setActivitiesOpened(true) }} summary={proposal.cities.map((stay) => (language === 'ar' && stay.city_ar) || placeName(stay.city, language)).join(' · ')}>
        <ActivitiesSection key={`${proposal.id}:${proposal.revision ?? 1}`} proposal={proposal} onChanged={onChanged} locked={approved} autoStart={(activitiesOpened || suggestForMe) && !approved} autoPlan={suggestForMe} />
      </Collapsible>
      <Collapsible title={t('Costs per person')} icon={<CircleDollarSign size={20} />} summary={total?.amount_sar != null ? Number(total.amount_sar).toLocaleString(locale, { style: 'currency', currency: 'SAR', maximumFractionDigits: 0 }) : undefined}>
        <CostsSection costs={costs} />
      </Collapsible>
      {!approved && <ProposalFeedback key={proposal.id} proposal={proposal} isAdmin={isAdmin} stale={stale || stored.generating} onChanged={onChanged}
        sheetOpen={feedbackOpen} onSheetClose={() => setFeedbackOpen(false)} />}
      <TripApproval stored={stored} proposal={proposal} isAdmin={isAdmin} onChanged={onChanged} approvalRequest={approvalRequest} onBlockedChange={setApprovalBlocked} />
      {!stale && <Collapsible title={t('Group fit')} icon={<UsersRound size={20} />} summary={proposal.fit ? t('Fits everyone: at least {percent}', { percent: (proposal.fit.least_satisfied_percent / 100).toLocaleString(locale, { style: 'percent' }) }) : undefined}>
        <CompatibilitySection proposal={proposal} />
      </Collapsible>}
      {adminActions && <StickyActions>
        <button type="button" className="m-btn m-btn--secondary" disabled={stale || stored.generating} onClick={() => setFeedbackOpen(true)}>{t('Request changes')}</button>
        <button type="button" className="m-btn m-btn--primary" disabled={approvalBlocked} onClick={() => setApprovalRequest((value) => value + 1)}>{t('Finalize plan')}</button>
      </StickyActions>}
    </article>
  }
  return <article className="proposal-details" ref={root}>
    {back}
    <ProposalHeader proposal={proposal} total={stored.proposals.length} stale={stored.needs_regeneration} />
    <SmartSummary proposal={proposal} stale={stored.needs_regeneration} />
    <FlightPriceReview routes={proposal.flights} minutes={stored.price_review_minutes ?? 15} />
    {stored.needs_regeneration && <p className="proposals-review" role="status">{t(isAdmin ? 'The trip’s details changed after these proposals were generated. Generate them again to include the changes.' : 'The trip’s details changed after these proposals were generated. The administrator needs to generate them again.')}</p>}
    <FlightsSection key={proposal.revision} proposal={proposal} isAdmin={isAdmin} limits={limits} cooldownMinutes={stored.refresh_cooldown_minutes ?? 2} onChanged={onChanged} />
    <CityStaysSection proposal={proposal} limits={limits} />
    <TransfersSection proposal={proposal} />
    <ActivitiesSection key={`${proposal.id}:${proposal.revision ?? 1}`} proposal={proposal} onChanged={onChanged} locked={approved} autoStart={suggestForMe && !approved} autoPlan={suggestForMe} />
    <CostsAndCompatibility proposal={proposal} costs={stored.costs?.find((item) => item.proposal_id === proposal.id)} stale={stored.needs_regeneration} />
    {!approved && <ProposalFeedback key={proposal.id} proposal={proposal} isAdmin={isAdmin} stale={stored.needs_regeneration || stored.generating} onChanged={onChanged} />}
    <TripApproval stored={stored} proposal={proposal} isAdmin={isAdmin} onChanged={onChanged} />
  </article>
}

export function ProposalDetailPage({ tripId, proposalId, onBack }: { tripId: string; proposalId: string; onBack: () => void }) {
  const { t, language } = useLanguage()
  const [loaded, setLoaded] = useState<{ stored: StoredProposals; isAdmin: boolean } | null>(null)
  // Members who answered "Not sure where to go?" get activities suggested and planned for them.
  const [suggestForMe, setSuggestForMe] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    getPreferences(tripId, controller.signal).then((saved) => { if (!controller.signal.aborted) setSuggestForMe(askedUsToSuggest(saved.interests.value)) }).catch(() => undefined)
    return () => controller.abort()
  }, [tripId])
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setError('')
    Promise.all([getProposals(tripId, controller.signal), getTrip(tripId, controller.signal)])
      .then(([stored, trip]) => { if (!controller.signal.aborted) setLoaded({ stored, isAdmin: trip.role === 'administrator' }) })
      .catch((err: unknown) => { if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Could not load proposals.') })
    return () => controller.abort()
  }, [tripId, attempt])
  if (error) return <section className="proposal-details">
    <MobileTopBar onBack={onBack} backLabel={t('Back to the trip')} />
    <button type="button" className="trip-back" onClick={onBack}><BackIcon rtl={language === 'ar'} /> {t('Back to the trip')}</button>
    <div className="trip-feedback trip-feedback--error" role="alert">{t(error)}<button type="button" className="trip-text-button" onClick={() => setAttempt((value) => value + 1)}>{t('Try again')}</button></div>
  </section>
  if (!loaded) return <p className="trip-loading proposal-details"><AiStatus messages={openingMessages} /></p>
  return <ProposalDetailView stored={loaded.stored} proposalId={proposalId} isAdmin={loaded.isAdmin} suggestForMe={suggestForMe} onBack={onBack} onChanged={() => setAttempt((value) => value + 1)} />
}
