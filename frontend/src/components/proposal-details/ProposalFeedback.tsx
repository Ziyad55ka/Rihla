import { failureStage, stageLabels, type FailureStage } from '../../lib/stages'
import { Hint } from './Hint'
import { useEffect, useId, useRef, useState } from 'react'
import { clearDraft, readDraft, saveDraft } from '../../lib/drafts'
import { History, MessageSquare, Sparkles } from 'lucide-react'
import { authenticatedRequest } from '../../lib/http'
import { useLanguage } from '../../lib/language'
import { calendarDate } from '../../lib/planning'
import { proposalTitle } from '../../lib/proposals'
import { longRequest } from '../../lib/proposalsHttp'
import type { Proposal } from '../../types/proposal'
import { BottomSheet } from '../mobile/BottomSheet'
import { usePhone } from '../mobile/usePhone'

/** On phones the form opens as a bottom sheet from the page's sticky "Request changes" button. */
// A failed request changes nothing, unless the message already says so.
const unchanged = (message: string) => !message.includes('unchanged')

export function ProposalFeedback({ proposal, isAdmin, stale, onChanged, sheetOpen = false, onSheetClose = () => undefined }: {
  proposal: Proposal; isAdmin: boolean; stale: boolean; onChanged: () => void; sheetOpen?: boolean; onSheetClose?: () => void
}) {
  const phone = usePhone()
  const { t, language, locale } = useLanguage()
  const field = useId()
  const input = useRef<HTMLTextAreaElement>(null)
  const draftKey = `feedback:${proposal.id}`
  const [feedback, setFeedback] = useState(() => readDraft<string>(draftKey) ?? '')
  const [open, setOpen] = useState(() => readDraft<string>(draftKey) !== null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [stage, setStage] = useState<FailureStage | null>(null)
  const [saved, setSaved] = useState(0)
  const [history, setHistory] = useState<Proposal[] | null>(null)
  const [reading, setReading] = useState(false)
  const base = `/api/trips/${proposal.trip_id}/proposals/${proposal.id}` as const
  const revision = proposal.revision ?? 1
  useEffect(() => { if (open || (phone && sheetOpen)) input.current?.focus() }, [open, phone, sheetOpen])
  useEffect(() => { if (feedback) saveDraft(draftKey, feedback); else clearDraft(draftKey) }, [draftKey, feedback])
  async function submit() {
    if (busy || stale || !feedback.trim() || saved > revision) return
    setBusy(true); setError(''); setStage(null)
    try {
      const result = await longRequest<{ revision: number }>(`${base}/revise`, {
        body: { feedback: feedback.trim(), revision }, timeoutMs: 600000,
      })
      setSaved(result.revision); setFeedback(''); clearDraft(draftKey); setOpen(false); setHistory(null); onSheetClose(); onChanged()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not revise this proposal.'); setStage(failureStage(cause)) }
    finally { setBusy(false) }
  }
  async function toggleHistory() {
    if (history) { setHistory(null); return }
    setReading(true); setError('')
    try { setHistory(await authenticatedRequest<Proposal[]>(`${base}/history`)) }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load proposals.') }
    finally { setReading(false) }
  }
  if (!isAdmin && revision === 1) return null
  const ideas = ['Add football stadiums', 'A cheaper hotel', 'Fewer cities', 'More family activities']
  const addIdea = (idea: string) => setFeedback(current => current.trim() ? `${current.trim()}${language === 'ar' ? '، ' : ', '}${t(idea)}` : t(idea))
  if (phone) {
    const versions = revision > 1 || saved > 0
    return <>
      {versions && <section className="proposal-feedback details-card m-feedback-versions">
        {saved > 0 && <p role="status">{t('Revision {number} saved.', { number: saved })}</p>}
        {revision > 1 && <div className="feedback-versions"><span className="feedback-version-badge">{t('Current version: {number}', { number: revision })}<Hint text={t('Each requested change saves a new version. Earlier versions stay readable.')} /></span><button type="button" className="trip-text-button" disabled={reading} aria-expanded={!!history} onClick={() => void toggleHistory()}><History size={16} aria-hidden="true" /> {t('Earlier versions')}</button></div>}
        {!sheetOpen && error && <p role="alert" className="trip-feedback trip-feedback--error">{t(error)}</p>}
        {history?.map(item => <details key={item.revision ?? 1} className="details-card"><summary>{t('Version {number}', { number: item.revision ?? 1 })} · {proposalTitle(item, language)}</summary>
          <p>{calendarDate(item.start_date, locale)} – {calendarDate(item.end_date, locale)}</p>
          <ol>{item.cities.map(city => <li key={city.order}>{(language === 'ar' && city.city_ar) || city.city} · {t('{count} nights', { count: city.nights })}{city.hotel_name.value && ` · ${city.hotel_name.value}`}</li>)}</ol>
        </details>)}
      </section>}
      {isAdmin && <BottomSheet open={sheetOpen} onClose={() => { if (!busy) onSheetClose() }} labelledBy={`${field}-title`} className="m-feedback-sheet">
        <h2 id={`${field}-title`}>{t('What do you want to change')}</h2>
        <p>{t('Only this option will be revised. A new itinerary needs fresh activity choices. Your other proposals stay the same.')}</p>
        <form className="m-feedback-form" onSubmit={event => { event.preventDefault(); void submit() }}>
          <textarea id={field} aria-label={t('Describe the change you want in this proposal.')} ref={input} value={feedback} maxLength={1500} rows={4} required disabled={busy} dir="auto" placeholder={t('For example: add Winter Wonderland and a stadium tour')} onChange={event => setFeedback(event.target.value)} />
          <small className="m-feedback-count">{feedback.length.toLocaleString(locale)} / {(1500).toLocaleString(locale)}</small>
          <div className="m-chips m-chips--wrap">{ideas.map(idea => <button key={idea} type="button" className="m-chip m-chip--soft" disabled={busy} onClick={() => addIdea(idea)}>{t(idea)}</button>)}</div>
          {error && <p role="alert" className="trip-feedback trip-feedback--error">{stage && <>{t(stageLabels[stage])} </>}{t(error)}{stage && unchanged(error) && <> {t('Your proposal is unchanged.')}</>}</p>}
          <button className="m-btn m-btn--primary m-feedback-submit" disabled={busy || stale || !feedback.trim() || saved > revision}>{t(busy ? 'Revising your proposal…' : 'Revise this proposal')}</button>
          <p className="m-feedback-note">{t('Only the trip administrator can request changes.')}</p>
        </form>
      </BottomSheet>}
    </>
  }
  return <section className="proposal-feedback details-card">
    <header className="feedback-header">
      <span className="feedback-icon" aria-hidden="true"><MessageSquare size={22} /></span>
      <div><h3>{t('What do you want to change')}</h3><p className="details-hint">{t('Tell us in your own words. Only this proposal changes; the others stay as they are.')}</p></div>
      {isAdmin && !open && <button type="button" className="trip-primary" aria-expanded={open} disabled={busy || stale || saved > revision} onClick={() => setOpen(true)}>{t('Request a change')}</button>}
    </header>
    {open && <form className="feedback-form" onSubmit={event => { event.preventDefault(); void submit() }}>
      <div className="feedback-ideas">{ideas.map(idea => <button key={idea} type="button" className="feedback-idea" disabled={busy} onClick={() => addIdea(idea)}><Sparkles size={14} aria-hidden="true" />{t(idea)}</button>)}</div>
      <textarea id={field} aria-label={t('Describe the change you want in this proposal.')} ref={input} value={feedback} maxLength={1500} rows={4} required disabled={busy} dir="auto" placeholder={t('For example: add Winter Wonderland and a stadium tour')} onChange={event => setFeedback(event.target.value)} />
      <div className="feedback-footer">
        <small>{feedback.length.toLocaleString(locale)} / {(1500).toLocaleString(locale)}</small>
        <button type="button" className="trip-secondary" disabled={busy} onClick={() => { setOpen(false); setFeedback('') }}>{t('Cancel')}</button>
        <button className="trip-primary" disabled={busy || stale || !feedback.trim() || saved > revision}>{t(busy ? 'Revising your proposal…' : 'Revise this proposal')}</button>
      </div>
    </form>}
    {saved > 0 && !open && <p role="status">{t('Revision {number} saved.', { number: saved })}</p>}
    {error && <p role="alert" className="trip-feedback trip-feedback--error">{stage && <>{t(stageLabels[stage])} </>}{t(error)}{stage && unchanged(error) && <> {t('Your proposal is unchanged.')}</>}</p>}
    {revision > 1 && <div className="feedback-versions"><span className="feedback-version-badge">{t('Current version: {number}', { number: revision })}<Hint text={t('Each requested change saves a new version. Earlier versions stay readable.')} /></span><button type="button" className="trip-text-button" disabled={reading} aria-expanded={!!history} onClick={() => void toggleHistory()}><History size={16} aria-hidden="true" /> {t('Earlier versions')}</button></div>}
    {history?.map(item => <details key={item.revision ?? 1} className="details-card"><summary>{t('Version {number}', { number: item.revision ?? 1 })} · {proposalTitle(item, language)}</summary>
      <p>{calendarDate(item.start_date, locale)} – {calendarDate(item.end_date, locale)}</p>
      <ol>{item.cities.map(city => <li key={city.order}>{(language === 'ar' && city.city_ar) || city.city} · {t('{count} nights', { count: city.nights })}{city.hotel_name.value && ` · ${city.hotel_name.value}`}</li>)}</ol>
      {item.flights.map(route => <p key={route.origin}>{route.origin} → {item.destination} · {route.airline.value ?? t('Not available')}</p>)}
    </details>)}
  </section>
}
