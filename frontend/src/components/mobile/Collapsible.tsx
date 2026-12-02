import { useId, useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { usePhone } from './usePhone'

/**
 * A card section that folds on phones (icon, title, summary, chevron) and is always open
 * on larger screens, where the page has room for everything.
 */
export function Collapsible({ title, summary, icon, defaultOpen = false, className = '', onToggle, children }: {
  title: ReactNode; summary?: ReactNode; icon?: ReactNode; defaultOpen?: boolean; className?: string; onToggle?: (open: boolean) => void; children: ReactNode
}) {
  const phone = usePhone()
  const [open, setOpen] = useState(defaultOpen)
  const id = useId()
  if (!phone) return <>{children}</>
  return <section className={`m-collapsible${open ? ' is-open' : ''} ${className}`.trim()}>
    <h2 className="m-collapsible-heading">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => { onToggle?.(!open); setOpen(!open) }}>
        {icon && <span className="m-collapsible-icon" aria-hidden="true">{icon}</span>}
        <span className="m-collapsible-text"><span className="m-collapsible-title">{title}</span>{summary && <span className="m-collapsible-summary">{summary}</span>}</span>
        <ChevronDown className="m-collapsible-chevron" size={20} aria-hidden="true" />
      </button>
    </h2>
    <div id={id} className="m-collapsible-body" hidden={!open}>{children}</div>
  </section>
}
