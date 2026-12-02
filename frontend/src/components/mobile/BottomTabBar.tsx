import { Compass, Map, UserRound } from 'lucide-react'
import { useLanguage } from '../../lib/language'
import { navigate } from '../../lib/navigation'

export type MobileTab = 'trips' | 'current' | 'account'

/** Fixed phone navigation: Trips, Current trip (last opened) and Account. */
export function BottomTabBar({ active, currentTripId }: { active: MobileTab | null; currentTripId: string | null }) {
  const { t } = useLanguage()
  const tabs = [
    { key: 'trips' as const, label: t('Trips'), Icon: Map, path: '/trips' },
    { key: 'current' as const, label: t('Current trip'), Icon: Compass, path: currentTripId ? `/trips/${currentTripId}` : null },
    { key: 'account' as const, label: t('Account'), Icon: UserRound, path: '/account' },
  ]
  return <nav className="m-tabbar" aria-label={t('Main navigation')}>
    {tabs.map(({ key, label, Icon, path }) => <button key={key} type="button" className="m-tab"
      aria-current={active === key ? 'page' : undefined} disabled={!path}
      onClick={() => { if (path) navigate(path) }}>
      <span className="m-tab-icon" aria-hidden="true"><Icon size={22} /></span>
      <span className="m-tab-label">{label}</span>
    </button>)}
  </nav>
}
