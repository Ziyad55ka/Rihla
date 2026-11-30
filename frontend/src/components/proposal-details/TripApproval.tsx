import { useEffect, useRef, useState } from 'react'
import { BadgeCheck, CheckCircle2, CircleAlert, Lock, ShieldCheck } from 'lucide-react'
import { ApiError, authenticatedRequest } from '../../lib/http'
import { navigate } from '../../lib/navigation'
import { useLanguage } from '../../lib/language'
import type { Proposal, StoredProposals } from '../../types/proposal'

// One or two words each, so the check fits on one line.
const shortMissing: Record<string, string> = {
  dates_passed: 'dates have passed', flight_dates: 'flights for these dates',
  flights: 'flight prices', member_flights: 'flights for every member', accommodation: 'hotels',
  activities: 'activities', compatibility: 'group fit',
}

/** Final approval: the administrator approves one proposal, then nothing can change. */
export function TripApproval({ stored, proposal, isAdmin, onChanged, approvalRequest = 0, onBlockedChange }: {
  stored: StoredProposals; proposal: Proposal; isAdmin: boolean; onChanged: () => void
  /** Phones: the sticky "Finalize plan" button bumps this to open the same confirmation. */
  approvalRequest?: number; onBlockedChange?: (blocked: boolean) => void
}) {
  const { t, language } = useLanguage()
  const dialog = useRef<HTMLDialogElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [missing, setMissing] = useState<string[]>([])
  // What is still missing, checked once when the card opens; null while checking.
  const [needs, setNeeds] = useState<string[] | null>(null)
  const checkable = isAdmin && !stored.approved_at && !stored.needs_regeneration && !stored.generating
  useEffect(() => {
    if (!checkable) return
    const controller = new AbortController()
    authenticatedRequest<{ missing: string[] }>(`/api/trips/${encodeURIComponent(proposal.trip_id)}/proposals/${encodeURIComponent(proposal.id)}/final-check`, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setNeeds(result.missing) })
      .catch(() => { if (!controller.signal.aborted) setNeeds([]) })
    return () => controller.abort()
  }, [checkable, proposal.trip_id, proposal.id, proposal.revision, proposal.activity_research_status])
  const blockedNow = !checkable || needs === null || needs.length > 0
  useEffect(() => { onBlockedChange?.(blockedNow) }, [blockedNow, onBlockedChange])
  useEffect(() => {
    if (!approvalRequest) return
    setError(''); setMissing([])
    dialog.current?.showModal()
  }, [approvalRequest])
  if (stored.approved_at) {
    const chosen = stored.approved_proposal_id === proposal.id
    return <section className={`trip-approval trip-approval--done${chosen ? ' trip-approval--chosen' : ''}`} role="status">
      <span className="trip-approval-icon" aria-hidden="true">{chosen ? <BadgeCheck size={28} /> : <Lock size={26} />}</span>
      <div><h3>{t(chosen ? 'Approved proposal' : 'Trip approved')}</h3>
        <p>{t(chosen ? 'This is the approved proposal. The trip is final and can no longer be changed.' : 'The trip is approved with another proposal and can no longer be changed.')}</p></div>
      <button type="button" className="trip-secondary" onClick={() => navigate(`/trips/${proposal.trip_id}/final-plan`)}>{t('Open the final plan')}</button>
    </section>
  }
  if (!isAdmin) return null
  const blocked = stored.needs_regeneration || stored.generating || needs === null || needs.length > 0
  async function approve() {
    setBusy(true); setError(''); setMissing([])
    try {
      await authenticatedRequest(`/api/trips/${encodeURIComponent(proposal.trip_id)}/approval`, { method: 'POST', body: { proposal_id: proposal.id } })
      dialog.current?.close()
      onChanged()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not approve the trip.')
      const detail = cause instanceof ApiError ? cause.detail : null
      if (detail && typeof detail === 'object' && 'details' in detail && Array.isArray(detail.details)) setMissing(detail.details.filter((item): item is string => typeof item === 'string'))
    }
    finally { setBusy(false) }
  }
  return <section className="trip-approval">
    <span className="trip-approval-icon" aria-hidden="true"><ShieldCheck size={28} /></span>
    <div>
      <h3>{t('Final approval')}</h3>
      <p>{t('Approve this proposal when the group agrees. After approval nobody can change the trip, its activities or the preferences.')}</p>
    </div>
    <button type="button" className="trip-primary" disabled={blocked || busy} onClick={() => { setError(''); setMissing([]); dialog.current?.showModal() }}>{t('Approve this proposal')}</button>
    {needs && <p className={`trip-approval-status${needs.length ? ' trip-approval-status--missing' : ''}`} role="status">
      {needs.length
        ? <><CircleAlert size={15} aria-hidden="true" />{t('Missing:')} {needs.map(code => t(shortMissing[code] ?? code)).join(language === 'ar' ? '، ' : ', ')}</>
        : <><CheckCircle2 size={15} aria-hidden="true" />{t('Ready to approve')}</>}
    </p>}
    <dialog ref={dialog} className="trip-approval-dialog" aria-labelledby="approval-title" onCancel={event => { if (busy) event.preventDefault() }}>
      <span className="trip-approval-icon trip-approval-icon--warn" aria-hidden="true"><ShieldCheck size={30} /></span>
      <h3 id="approval-title">{t('Are you sure?')}</h3>
      <p>{t('Approve this proposal as final? This cannot be undone.')}</p>
      <ul>
        <li>{t('Members can no longer change their preferences or activities.')}</li>
        <li>{t('No new proposals or revisions can be made.')}</li>
      </ul>
      {error && <div role="alert" className="trip-feedback trip-feedback--error">{t(error)}{missing.length > 0 && <ul className="trip-approval-missing">{missing.map(item => <li key={item}>{t(item)}</li>)}</ul>}</div>}
      <div className="trip-approval-actions">
        <button type="button" className="trip-secondary" disabled={busy} onClick={() => dialog.current?.close()}>{t('Cancel')}</button>
        <button type="button" className="trip-primary" disabled={busy} onClick={() => void approve()}>{t(busy ? 'Approving…' : 'Yes, approve')}</button>
      </div>
    </dialog>
  </section>
}
