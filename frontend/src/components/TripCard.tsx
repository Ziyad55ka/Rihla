import { useEffect, useState } from 'react'
import { getTrip } from '../lib/trips'
import { getPlanningStatus } from '../lib/planning'
import { navigate } from '../lib/navigation'
import { tripStage } from '../lib/trip-stage'
import type { PlanningStatus } from '../types/planning'
import type { TripDetail, TripSummary } from '../types/trips'
import { useLanguage } from '../lib/language'
import { FlyIcon } from './FlightIcons'
import { CalendarDays, ChevronLeft, ChevronRight, UsersRound } from 'lucide-react'
import { usePhone } from './mobile/usePhone'
import { dateRange } from './mobile/format'

export function TripCard({ trip, index, revision }: { trip: TripSummary; index: number; revision: number }) {
  const { t, language, locale } = useLanguage()
  const phone = usePhone()
  const [detail, setDetail] = useState<TripDetail | null>(null)
  const [planning, setPlanning] = useState<PlanningStatus | null>(null)
  const [namesError, setNamesError] = useState(false)
  const [planningError, setPlanningError] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    void getTrip(trip.id, controller.signal)
      .then((value) => { if (!controller.signal.aborted) { setDetail(value); setNamesError(false) } })
      .catch(() => { if (!controller.signal.aborted) setNamesError(true) })
    void getPlanningStatus(trip.id, controller.signal)
      .then((value) => { if (!controller.signal.aborted) { setPlanning(value); setPlanningError(false) } })
      .catch(() => { if (!controller.signal.aborted) setPlanningError(true) })
    return () => controller.abort()
  }, [trip.id, revision])
  const stage = planning && !planningError ? tripStage(planning) : null
  if (phone) {
    const readiness = planning?.member_readiness ?? null
    const readyCount = readiness?.filter((member) => member.status === 'Ready').length ?? 0
    const total = readiness?.length ?? trip.member_count
    const allReady = planning?.all_members_ready === true
    const dates = planning?.shared_dates.status === 'available' ? dateRange(planning.shared_dates.start, planning.shared_dates.end, locale) : null
    const Chevron = language === 'ar' ? ChevronLeft : ChevronRight
    return <button type="button" className="m-trip-card" onClick={() => navigate(`/trips/${trip.id}`)} aria-label={`${t('Open')} ${trip.title}`}>
      <span className="m-trip-card-top">
        <span className={`m-badge${stage?.key === 'ai' ? '' : stage?.key === 'conflict' ? ' m-badge--alert' : ' m-badge--waiting'}`}>{t(planningError ? 'Planning status unavailable' : stage?.label ?? 'Checking your plan…')}</span>
        <Chevron size={20} aria-hidden="true" className="m-trip-card-chevron" />
      </span>
      <span className="m-trip-card-title">{trip.title}</span>
      <span className="m-trip-card-meta">
        <span><UsersRound size={16} aria-hidden="true" />{trip.member_count === 1 ? t('1 member') : t('{count} members', { count: trip.member_count.toLocaleString(locale) })}</span>
        <span><CalendarDays size={16} aria-hidden="true" /><bdi>{dates ?? t('Dates pending')}</bdi></span>
      </span>
      <span className="m-trip-card-foot">
        <span>{t(trip.role === 'administrator' ? 'You’re the administrator' : 'You’re a member')}</span>
        <span className="m-trip-card-count">{allReady ? t('All preferences in') : readiness ? t('{ready} of {total} ready', { ready: readyCount.toLocaleString(locale), total: total.toLocaleString(locale) }) : ''}</span>
      </span>
      {(allReady || readiness) && <span className="m-progress" aria-hidden="true"><span style={{ width: `${allReady ? 100 : total ? Math.round(readyCount / total * 100) : 0}%` }} /></span>}
    </button>
  }
  return <button type="button" className="trip-card" onClick={() => navigate(`/trips/${trip.id}`)} aria-label={`${t('Open')} ${trip.title}`}>
    <div className="trip-card-top"><span className="trip-card-number">{t('TRIP')} / {(index + 1).toString().padStart(2, '0')}</span><span className="trip-role">{t(trip.role === 'administrator' ? 'Admin' : 'Member')}</span></div>
    <h3>{trip.title}</h3>
    <p className="trip-card-description">{trip.description || t('A new place. Your favourite people.')}</p>
    <div className="trip-card-people"><div className="trip-avatar-stack" aria-hidden="true">{(detail?.members ?? []).slice(0, 3).map((member) => <span key={member.user_id}>{member.display_name.slice(0, 1).toUpperCase()}</span>)}</div>
      <div><span className="trip-card-label">{t('YOUR PEOPLE')}</span><p>{namesError ? t('Member names could not be refreshed') : detail ? detail.members.map((member) => member.display_name).join(', ') : t('Loading members…')}</p></div></div>
    <div className={`trip-card-stage trip-card-stage--${stage?.key ?? 'loading'}`}><span className="trip-stage-dot" aria-hidden="true" /><span>{t(planningError ? 'Planning status unavailable' : stage?.label ?? 'Checking your plan…')}</span></div>
    <div className="trip-card-footer"><span>{t(stage?.detail ?? 'Open the trip for details and a fresh check.')}</span><span className="trip-card-arrow" aria-hidden="true"><FlyIcon /></span></div>
  </button>
}
