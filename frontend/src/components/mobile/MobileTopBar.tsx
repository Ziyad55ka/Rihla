import type { ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useLanguage } from '../../lib/language'
import { LanguageSwitcher } from '../LanguageSwitcher'

/**
 * The compact phone header: back button, a title that truncates, then the language switch
 * (or any trailing control). Hidden from 768px up, where the desktop navbar stays.
 */
export function MobileTopBar({ title, onBack, backLabel, leading, trailing, language = true }: {
  title?: ReactNode; onBack?: () => void; backLabel?: string; leading?: ReactNode; trailing?: ReactNode; language?: boolean
}) {
  const { t, language: current } = useLanguage()
  const Back = current === 'ar' ? ChevronRight : ChevronLeft
  return <div className="m-topbar">
    {onBack ? <button type="button" className="m-icon-btn" onClick={onBack} aria-label={backLabel ?? t('Back')}><Back size={22} aria-hidden="true" /></button> : leading}
    {title !== undefined && <h1 className="m-topbar-title">{title}</h1>}
    <div className="m-topbar-end">{language && <LanguageSwitcher />}{trailing}</div>
  </div>
}
