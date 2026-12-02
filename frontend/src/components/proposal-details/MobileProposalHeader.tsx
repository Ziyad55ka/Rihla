import { useLanguage } from '../../lib/language'
import { placeName } from '../../lib/places'
import type { Proposal, ProposalCosts } from '../../types/proposal'
import { dateRange } from '../mobile/format'
import { nightsLabel } from './nights'
import { PlacePhoto } from './PlacePhoto'

/** The phone summary: the place photo (or a gradient), dates and the price per person. Group fit sits at the end of the page. */
export function MobileProposalHeader({ proposal, costs, stale = false }: { proposal: Proposal; costs?: ProposalCosts; stale?: boolean }) {
  const { t, locale, language } = useLanguage()
  const nights = proposal.cities.reduce((sum, stay) => sum + stay.nights, 0)
  const total = costs?.scenarios.find((scenario) => scenario.rooms === 'single')?.per_person_total
  const travellers = proposal.fit?.member_count
  const summary = [dateRange(proposal.start_date, proposal.end_date, locale), nightsLabel(nights, language, t, locale)]
  if (travellers) summary.push(travellers === 1 ? t('1 traveller') : t('{count} travellers', { count: travellers.toLocaleString(locale) }))
  const place = placeName(proposal.destination, language, proposal.destination_ar)
  return <header className={`m-proposal-hero m-proposal-hero--${proposal.option_number}${proposal.image ? ' m-has-photo' : ''}`}>
    <PlacePhoto image={proposal.image} place={place} variant="hero" />
    <h1 className="m-proposal-hero-place"><bdi>{place}</bdi></h1>
    <p className="m-proposal-hero-summary">{summary.map((part, index) => <span key={index}>{index > 0 && ' · '}<bdi>{part}</bdi></span>)}</p>
    <dl className="m-proposal-hero-tiles">
      <div><dt>{t('Per person')}</dt><dd><bdi>{total?.amount_sar != null && !stale ? Number(total.amount_sar).toLocaleString(locale, { style: 'currency', currency: 'SAR', maximumFractionDigits: 0 }) : '—'}</bdi></dd></div>
    </dl>
  </header>
}
