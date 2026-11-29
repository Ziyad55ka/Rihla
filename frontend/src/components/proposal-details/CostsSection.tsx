import { useDetailId } from './detailScope'
import { useState } from 'react'
import { useLanguage } from '../../lib/language'
import type { CostAmount, CostAssumption, CostCategory, OwnBudget, ProposalCosts, RoomPlan } from '../../types/proposal'
import { Hint } from './Hint'
import { CostsTitleIcon, MetIcon, UnverifiedIcon, WarningIcon } from './icons'
import { SectionTitle } from './SectionTitle'
import { useSar } from './useSar'
import { StatusBadge } from './values'

const categoryLabels: Record<CostCategory, string> = {
  flights: 'Flights',
  accommodation: 'Accommodation',
  transport: 'Travel between cities',
  activities: 'Selected activities',
  meals: 'Meals and other expenses',
}

const roomLabels: Record<RoomPlan, string> = {
  single: 'One person per room',
  shared: 'Two people per room',
}

const assumptionText: Record<CostAssumption, string> = {
  activities_allowance: 'SAR 75 a day for activities until you save your choices.',
  rooms_single: 'One person per room, so it errs high.',
  rooms_shared: 'Two per room, split evenly.',
  flights_own_city: 'Round-trip flights from your city.',
  flights_one_way: 'Outbound flight only; return not included.',
  flights_missing: 'No flights from your city, so none counted.',
  meals_allowance: 'A general daily allowance for meals.',
  activities_selected: 'Your saved activities are included.',
  activities_not_included: 'Activities are not included yet.',
  group_total_all_cities: 'Group total: everyone’s flights plus shared costs.',
  group_total_unavailable: 'Group total unavailable right now.',
  prices_may_change: 'Prices may change before booking.',
  last_night_unused: 'Your flight leaves after midnight, so the last night isn’t counted.',
}

const budgetMessages: Record<OwnBudget, string> = {
  within: 'Within your budget',
  over: 'Over your budget by {amount}',
  unconfirmed: 'Within your budget on the known prices, but some prices are unconfirmed or missing',
  unknown: 'We could not check this against your budget',
}

export function Amount({ amount }: { amount: CostAmount }) {
  const { t } = useLanguage()
  const sar = useSar()
  if (amount.amount_sar === null) return <span className="details-value">— <StatusBadge status="Not available" /></span>
  const value = sar(amount.amount_sar)
  // One note under the table says these are estimates, instead of a badge on every row.
  return <span className="details-value">
    <span>{amount.status === 'Sourced' ? value : t('About {amount}', { amount: value })}</span>
    {amount.partial && <span className="details-hint">{t('Some costs are missing or not verified. This total is incomplete.')}</span>}
  </span>
}

function BudgetCheck({ status, overBy }: { status: OwnBudget; overBy: string | null }) {
  const { t } = useLanguage()
  const sar = useSar()
  const Icon = status === 'within' ? MetIcon : status === 'over' ? WarningIcon : UnverifiedIcon
  return <p className={`details-budget details-budget--${status}`} role={status === 'over' ? 'alert' : 'status'}>
    <Icon /> <span>{t(budgetMessages[status], { amount: overBy ? sar(overBy) : '' })}</span>
    <Hint text={t('Only you see this. Your budget is never shown to other members.')} />
  </p>
}

/** US-13: the member's own costs, the group total, the assumptions and a budget warning. */
export function CostsSection({ costs, final = false }: { costs?: ProposalCosts; final?: boolean }) {
  const detailId = useDetailId()
  const { t, locale } = useLanguage()
  const [rooms, setRooms] = useState<RoomPlan>('single')
  if (!costs) return <section aria-labelledby={detailId('details-costs')}>
    <SectionTitle id={detailId('details-costs')} icon={<CostsTitleIcon />} title={t('Costs and budget')} />
    <p className="details-card details-hint">{t('The cost breakdown is not available right now. Try again later.')}</p>
  </section>
  const plan = costs.scenarios.find((item) => item.rooms === rooms) ?? costs.scenarios[0]
  return <section aria-labelledby={detailId('details-costs')}>
    <SectionTitle id={detailId('details-costs')} icon={<CostsTitleIcon />} title={t(final ? 'Your costs' : 'Costs and budget')} hint={<Hint text={t(final ? 'Saved when the plan was finalized. The budget is settled.' : 'Estimated costs for this proposal. Prices come from the sections above, and every estimate is labelled.')} />} />
    <div className="details-card details-costs">
      {!final && <BudgetCheck status={plan.own_budget} overBy={plan.over_by_sar} />}
      {costs.scenarios.length > 1 && <fieldset className="details-rooms">
        <legend>{t('Rooms')}</legend>
        {costs.scenarios.map((item) => <label key={item.rooms}>
          <input type="radio" name={detailId('details-rooms')} value={item.rooms} checked={plan.rooms === item.rooms} onChange={() => setRooms(item.rooms)} />
          {t(roomLabels[item.rooms])}
        </label>)}
      </fieldset>}
      <table className="details-cost-table">
        <caption>{t('Per person, for {days} days and {nights} nights', { days: costs.days.toLocaleString(locale), nights: costs.nights.toLocaleString(locale) })}</caption>
        <thead><tr><th scope="col">{t('Cost')}</th><th scope="col">{t('Per person')}</th></tr></thead>
        <tbody>
          {plan.lines.map((line) => <tr key={line.category} className={line.counted ? undefined : 'is-muted'}>
            <th scope="row">{t(line.category === 'activities' && costs.assumptions.includes('activities_allowance') ? 'Activities (allowance or selections)' : categoryLabels[line.category])}</th>
            <td>{line.counted ? <Amount amount={line.per_person} /> : <span className="details-hint">{t('Not added to the total yet')}</span>}</td>
          </tr>)}
        </tbody>
        <tfoot>
          <tr><th scope="row">{t('Total per person')}</th><td><Amount amount={plan.per_person_total} /></td></tr>
          <tr><th scope="row">{t('Total for the group')}</th><td>{plan.group_total ? <Amount amount={plan.group_total} /> : <span className="details-hint">{t('Not available right now')}</span>}</td></tr>
        </tfoot>
      </table>
      <p className="details-hint details-ai-note">{t('All amounts are estimates worked out by AI, which can make mistakes. Check the price on the booking site before you book.')}</p>
      <details className="details-assumptions">
        <summary>{t('How this is calculated')}</summary>
        <ul>{costs.assumptions.filter((item) => item !== 'prices_may_change').map((item) => <li key={item}>{t(assumptionText[item])}</li>)}</ul>
      </details>
    </div>
  </section>
}
