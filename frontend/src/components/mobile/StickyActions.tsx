import type { ReactNode } from 'react'

/** The bottom action bar on phones (safe-area aware). From 768px up it sits in the page flow. */
export function StickyActions({ children, aboveTabs = false, className = '' }: { children: ReactNode; aboveTabs?: boolean; className?: string }) {
  return <div className={`m-sticky-actions${aboveTabs ? ' m-sticky-actions--above-tabs' : ''} ${className}`.trim()}>{children}</div>
}
