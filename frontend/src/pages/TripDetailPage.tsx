import { useEffect, useState } from 'react'
import { MobileTopBar } from '../components/mobile/MobileTopBar'
import { BadgeCheck } from 'lucide-react'
import { LeaveTrip } from '../components/LeaveTrip'
import { navigate } from '../lib/navigation'
import { getFinalPlan } from '../lib/finalPlan'
import { PlanningPanel, type TripSection } from '../components/PlanningPanel'
import { usePhone } from '../components/mobile/usePhone'
import { getTrip } from '../lib/trips'
import type { TripDetail } from '../types/trips'
import { useLanguage } from '../lib/language'
import '../trip-detail.css'

export function TripDetailPage({ tripId, notice, onBack, onPreferences }: { tripId: string; notice: string; onBack: () => void; onPreferences: () => void }) {
  const { t } = useLanguage()
  const [trip, setTrip] = useState<TripDetail | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [finalized, setFinalized] = useState(false)
  const phone = usePhone()
  const [section, setSection] = useState<TripSection | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    // 404 until the trip is finalized; any failure just hides the link.
    getFinalPlan(tripId, controller.signal).then(() => { if (!controller.signal.aborted) setFinalized(true) }).catch(() => undefined)
    return () => controller.abort()
  }, [tripId, attempt])
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === 'visible') setAttempt((value) => value + 1) }
    const timer = window.setInterval(refresh, 15000)
    window.addEventListener('focus', refresh)
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refresh) }
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    setError('')
    getTrip(tripId, controller.signal).then((value) => { if (!controller.signal.aborted) setTrip(value) })
      .catch((err: unknown) => { if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Could not load this trip.') })
    return () => controller.abort()
  }, [tripId, attempt])
  const finalCard = trip && <section className="trip-final-plan-card">
    <span aria-hidden="true"><BadgeCheck size={28} /></span>
    <div><h2>{t('Your final plan is ready')}</h2><p>{t('The administrator finalized this trip. Your flights, hotels, daily plan and costs are saved.')}</p></div>
    <a className="trip-primary" href={`/trips/${trip.id}/final-plan`} onClick={event => { if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return; event.preventDefault(); navigate(`/trips/${trip.id}/final-plan`) }}>{t('Open the final plan')}</a>
  </section>
  return <section className="trip-detail-page">
    <MobileTopBar onBack={onBack} backLabel={t('Back to your trips')} title={trip?.title ?? ''} />
    <button type="button" className="trip-back" onClick={onBack}>← {t('Back to your trips')}</button>
    {error && !trip ? <div className="trip-feedback trip-feedback--error" role="alert">{t(error)}<button type="button" className="trip-text-button" onClick={() => setAttempt((value) => value + 1)}>{t("Try again")}</button></div>
      : !trip ? <p className="trip-loading" role="status">{t('Getting your group together…')}</p>
      : <>{notice && <p className="trip-feedback trip-feedback--success" role="status">{t(notice)}</p>}
        {error && <p className="trip-feedback trip-feedback--error" role="alert">{t("Could not refresh the group.")} {t(error)}</p>}
        {finalized && !phone && finalCard}
        <PlanningPanel key={`planning-${trip.id}`} finalized={finalized} trip={trip} revision={attempt} onRefresh={() => setAttempt((value) => value + 1)} onPreferences={onPreferences}
          section={section ?? (finalized ? 'final' : 'proposals')} onSection={setSection}
          finalPanel={finalized ? finalCard : <div className="trip-state-panel"><h3>{t('No final plan yet')}</h3><p>{t('When the group agrees, the administrator finalizes one proposal. It will appear here.')}</p></div>}
          membersExtra={!finalized && <LeaveTrip trip={trip} onLeft={onBack} />} />
        {!finalized && !phone && <LeaveTrip trip={trip} onLeft={onBack} />}
      </>}
  </section>
}
