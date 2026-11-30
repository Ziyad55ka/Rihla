import { useId, useRef, useState } from 'react'
import { LogOut } from 'lucide-react'
import { authenticatedRequest } from '../lib/http'
import { useLanguage } from '../lib/language'
import type { TripDetail } from '../types/trips'

/** US-21/22: leave the trip; the administrator can choose who takes over. */
export function LeaveTrip({ trip, onLeft }: { trip: TripDetail; onLeft: () => void }) {
  const { t } = useLanguage()
  const field = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [next, setNext] = useState('')
  const isAdmin = trip.role === 'administrator'
  const others = trip.members.filter(member => member.role !== 'administrator')
  const alone = trip.members.length <= 1
  async function leave() {
    setBusy(true); setError('')
    try {
      await authenticatedRequest(`/api/trips/${encodeURIComponent(trip.id)}/leave`, { method: 'POST', body: isAdmin && next ? { new_admin_id: next } : {} })
      dialog.current?.close()
      onLeft()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not leave the trip.') }
    finally { setBusy(false) }
  }
  return <div className="trip-leave">
    <button type="button" className="trip-leave-button" onClick={() => { setError(''); dialog.current?.showModal() }}><LogOut size={16} aria-hidden="true" />{t('Leave trip')}</button>
    <dialog ref={dialog} className="trip-leave-dialog" aria-labelledby={`${field}-title`} onCancel={event => { if (busy) event.preventDefault() }}>
      <span className="trip-leave-icon" aria-hidden="true"><LogOut size={26} /></span>
      <h3 id={`${field}-title`}>{t('Leave this trip?')}</h3>
      <p>{t('Your preferences and activity choices will be removed, and the proposals will need to be generated again.')}</p>
      {isAdmin && !alone && <>
        <label htmlFor={field}>{t('Who becomes the administrator?')}</label>
        <select id={field} value={next} disabled={busy} onChange={event => setNext(event.target.value)}>
          <option value="">{t('The member who joined first')}</option>
          {others.map(member => <option key={member.user_id} value={member.user_id}>{member.display_name}</option>)}
        </select>
      </>}
      {alone && <p className="trip-leave-warning">{t('You are the last member. The trip will be archived.')}</p>}
      {error && <p role="alert" className="trip-feedback trip-feedback--error">{t(error)}</p>}
      <div className="trip-leave-actions">
        <button type="button" className="trip-secondary" disabled={busy} onClick={() => dialog.current?.close()}>{t('Cancel')}</button>
        <button type="button" className="trip-danger" disabled={busy} onClick={() => void leave()}>{t(busy ? 'Leaving…' : 'Yes, leave')}</button>
      </div>
    </dialog>
  </div>
}
