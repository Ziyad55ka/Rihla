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
import { getProposals } from '../lib/proposals'
import { getTrip } from '../lib/trips'
import type { StoredProposals } from '../types/proposal'
import '../planning.css'
import '../proposals.css'
import '../proposal-details.css'

export function ProposalDetailView({ stored, proposalId, isAdmin, onBack, onChanged = () => undefined }: { stored: StoredProposals; proposalId: string; isAdmin: boolean; onBack: () => void; onChanged?: () => void }) {
  const { t, language, locale } = useLanguage()
  const root = useRef<HTMLElement>(null)
  useSectionReveal(root)
  const proposal = stored.proposals.find((item) => item.id === proposalId)
  const back = <><MobileTopBar onBack={onBack} backLabel={t('Back to the trip')} title={proposal ? t('Option {number}', { number: proposal.option_number.toLocaleString(locale) }) : ''} />
    <button type="button" className="trip-back" onClick={onBack}><BackIcon rtl={language === 'ar'} /> {t('Back to the trip')}</button></>
  if (!proposal) return <section className="proposal-details">{back}
    <div className="trip-state-panel"><h3 role="status">{t('This proposal has been replaced.')}</h3><button type="button" className="trip-secondary" onClick={onBack}>{t('Back to the trip')}</button></div>
  </section>
  const approved = Boolean(stored.approved_at)
  const limits = { freshHours: stored.price_fresh_hours ?? 3, staleHours: stored.price_stale_hours ?? 24, fallback: stored.generated_at }
  return <article className="proposal-details" ref={root}>
    {back}
    <ProposalHeader proposal={proposal} total={stored.proposals.length} stale={stored.needs_regeneration} />
    <SmartSummary proposal={proposal} stale={stored.needs_regeneration} />
    <FlightPriceReview routes={proposal.flights} minutes={stored.price_review_minutes ?? 15} />
    {stored.needs_regeneration && <p className="proposals-review" role="status">{t(isAdmin ? 'The trip’s details changed after these proposals were generated. Generate them again to include the changes.' : 'The trip’s details changed after these proposals were generated. The administrator needs to generate them again.')}</p>}
    <FlightsSection key={proposal.revision} proposal={proposal} isAdmin={isAdmin} limits={limits} cooldownMinutes={stored.refresh_cooldown_minutes ?? 2} onChanged={onChanged} />
    <CityStaysSection proposal={proposal} limits={limits} />
    <TransfersSection proposal={proposal} />
    <ActivitiesSection key={`${proposal.id}:${proposal.revision ?? 1}`} proposal={proposal} onChanged={onChanged} locked={approved} />
    <CostsAndCompatibility proposal={proposal} costs={stored.costs?.find((item) => item.proposal_id === proposal.id)} stale={stored.needs_regeneration} />
    {!approved && <ProposalFeedback key={proposal.id} proposal={proposal} isAdmin={isAdmin} stale={stored.needs_regeneration || stored.generating} onChanged={onChanged} />}
    <TripApproval stored={stored} proposal={proposal} isAdmin={isAdmin} onChanged={onChanged} />
  </article>
}

export function ProposalDetailPage({ tripId, proposalId, onBack }: { tripId: string; proposalId: string; onBack: () => void }) {
  const { t, language } = useLanguage()
  const [loaded, setLoaded] = useState<{ stored: StoredProposals; isAdmin: boolean } | null>(null)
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
  return <ProposalDetailView stored={loaded.stored} proposalId={proposalId} isAdmin={loaded.isAdmin} onBack={onBack} onChanged={() => setAttempt((value) => value + 1)} />
}
