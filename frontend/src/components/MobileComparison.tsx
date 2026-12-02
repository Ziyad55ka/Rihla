import { useEffect, useRef, useState, type RefObject } from 'react'
import { useLanguage } from '../lib/language'
import { navigate } from '../lib/navigation'
import { placeName } from '../lib/places'
import { durationLabel } from '../lib/proposals'
import type { Proposal, StoredProposals } from '../types/proposal'
import { MobileTopBar } from './mobile/MobileTopBar'
import { StickyActions } from './mobile/StickyActions'
import { CityStaysSection } from './proposal-details/CityStaysSection'
import { CompatibilitySection } from './proposal-details/CompatibilitySection'
import { CostsSection } from './proposal-details/CostsSection'
import { DetailScope } from './proposal-details/detailScope'
import { FlightsSection } from './proposal-details/FlightsSection'
import { nightsLabel } from './proposal-details/nights'
import { visibleTradeOffs } from './proposal-details/tradeOffs'

type Facet = 'overview' | 'flights' | 'stays' | 'costs' | 'fit'

/**
 * Phones: one section at a time (chips), the proposals as a swipeable carousel with the next card
 * peeking in, page dots, and a sticky button that opens the card in view.
 */
export function MobileComparison({ dialog, proposals, stored, isAdmin, onChanged }: {
  dialog: RefObject<HTMLDialogElement | null>; proposals: Proposal[]; stored: StoredProposals; isAdmin: boolean; onChanged: () => void
}) {
  const { t, locale, language } = useLanguage()
  const [facet, setFacet] = useState<Facet>('overview')
  const [visible, setVisible] = useState(0)
  const track = useRef<HTMLDivElement>(null)
  const limits = { freshHours: stored.price_fresh_hours ?? 3, staleHours: stored.price_stale_hours ?? 24, fallback: stored.generated_at }
  const close = () => dialog.current?.close()
  useEffect(() => {
    const element = track.current
    if (!element) return
    // Scroll positions are negative in right-to-left layouts, so measure the distance from the start.
    const update = () => {
      const card = element.firstElementChild as HTMLElement | null
      if (!card) return
      const step = card.offsetWidth + parseFloat(getComputedStyle(element).columnGap || '0')
      setVisible(Math.min(proposals.length - 1, Math.max(0, Math.round(Math.abs(element.scrollLeft) / step))))
    }
    element.addEventListener('scroll', update, { passive: true })
    return () => element.removeEventListener('scroll', update)
  }, [proposals.length])
  const goTo = (index: number) => {
    const card = track.current?.children[index] as HTMLElement | undefined
    card?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'start' })
  }
  const facets: { value: Facet; label: string }[] = [
    { value: 'overview', label: t('Overview') }, { value: 'flights', label: t('Flights') }, { value: 'stays', label: t('Stays') },
    { value: 'costs', label: t('Costs') }, { value: 'fit', label: t('Group fit') },
  ]
  const current = proposals[visible]
  const money = (amount: string | null | undefined) => amount != null ? Number(amount).toLocaleString(locale, { style: 'currency', currency: 'SAR', maximumFractionDigits: 0 }) : '—'
  return <div className="m-compare">
    <MobileTopBar onBack={close} backLabel={t('Back to the trip')} title={t('Compare proposals')} language={false}
      trailing={<button type="button" className="m-text-btn" onClick={close}>{t('Change')}</button>} />
    <div className="m-chips m-compare-chips" role="group" aria-label={t('Compare one section at a time')}>
      {facets.map((item) => <button key={item.value} type="button" className="m-chip" aria-pressed={facet === item.value} onClick={() => setFacet(item.value)}>{item.label}</button>)}
    </div>
    <div className="m-compare-track" ref={track} aria-label={t('Proposals')} role="region">
      {proposals.map((proposal, index) => {
        const costs = stored.costs?.find((item) => item.proposal_id === proposal.id)
        const total = costs?.scenarios.find((scenario) => scenario.rooms === 'single')?.per_person_total
        const flight = proposal.flights[0]
        const stay = proposal.cities[0]
        const nights = proposal.cities.reduce((sum, item) => sum + item.nights, 0)
        const tradeOff = stored.needs_regeneration ? null : visibleTradeOffs(proposal)[0]
        const rows: [string, string | null][] = [
          [t('Per person'), stored.needs_regeneration ? '—' : money(total?.amount_sar)],
          [t('Group fit'), proposal.fit && !stored.needs_regeneration ? (proposal.fit.group_percent / 100).toLocaleString(locale, { style: 'percent' }) : '—'],
          [t('Flights'), flight ? [flight.legs[0]?.stops === 0 ? t('Direct') : flight.airline.value, durationLabel(flight.duration.value, language, locale)].filter(Boolean).join(' · ') || '—' : '—'],
          [t('Stay'), [stay?.hotel_stars ? `${stay.hotel_stars.toLocaleString(locale)}★` : null, stay?.area ?? stay?.hotel_name.value].filter(Boolean).join(' · ') || '—'],
          [t('Nights'), nightsLabel(nights, language, t, locale)],
        ]
        return <DetailScope.Provider key={proposal.id} value={proposal.id}>
          <article className={`m-compare-card m-compare-card--${proposal.option_number}`} aria-label={t('Option {number}', { number: proposal.option_number.toLocaleString(locale) })} aria-current={index === visible ? 'true' : undefined}>
            <header className="m-compare-card-head">
              <span>{t('Option {number}', { number: proposal.option_number.toLocaleString(locale) })}</span>
              <h3><bdi>{placeName(proposal.destination, language, proposal.destination_ar)}</bdi></h3>
            </header>
            <div className="m-compare-card-body">
              {facet === 'overview' && <>
                <dl className="m-compare-rows">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd><bdi>{value}</bdi></dd></div>)}</dl>
                {tradeOff && <div className="m-compare-tradeoff"><strong>{t('Trade-off')}</strong><p><bdi>{language === 'ar' ? tradeOff.explanation_ar || t('Adjusted to suit the whole group.') : tradeOff.explanation}</bdi></p></div>}
              </>}
              {facet === 'flights' && <FlightsSection proposal={proposal} isAdmin={isAdmin} limits={limits} cooldownMinutes={stored.refresh_cooldown_minutes ?? 2} onChanged={onChanged} />}
              {facet === 'stays' && <CityStaysSection proposal={proposal} limits={limits} />}
              {facet === 'costs' && <CostsSection costs={costs} />}
              {facet === 'fit' && (stored.needs_regeneration ? <p className="proposals-review">{t('Regenerate to recheck budget and preferences')}</p> : <CompatibilitySection proposal={proposal} />)}
            </div>
          </article>
        </DetailScope.Provider>
      })}
    </div>
    <div className="m-compare-dots">{proposals.map((proposal, index) => <button key={proposal.id} type="button" aria-label={t('Show option {number}', { number: proposal.option_number.toLocaleString(locale) })} aria-current={index === visible ? 'true' : undefined} onClick={() => goTo(index)}><span /></button>)}</div>
    {visible < proposals.length - 1 && <p className="m-compare-hint">{t('Swipe to see Option {number}', { number: proposals[visible + 1].option_number.toLocaleString(locale) })}</p>}
    {current && <StickyActions>
      <button type="button" className="m-btn m-btn--primary" onClick={() => navigate(`/trips/${current.trip_id}/proposals/${current.id}`)}>{t('Open Option {number}', { number: current.option_number.toLocaleString(locale) })}</button>
    </StickyActions>}
  </div>
}
