import { useEffect, useRef, type KeyboardEvent } from 'react'

/** A horizontally scrollable tab list. Arrow keys follow the reading direction. */
export function SegmentedControl<T extends string>({ items, value, onChange, label, idPrefix }: {
  items: { value: T; label: string }[]; value: T; onChange: (value: T) => void; label: string; idPrefix: string
}) {
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    list.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [value])
  const keys = (event: KeyboardEvent<HTMLDivElement>) => {
    const rtl = getComputedStyle(event.currentTarget).direction === 'rtl'
    const step = event.key === 'ArrowRight' ? (rtl ? -1 : 1) : event.key === 'ArrowLeft' ? (rtl ? 1 : -1) : 0
    const index = items.findIndex((item) => item.value === value)
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : step ? (index + step + items.length) % items.length : -1
    if (next < 0) return
    event.preventDefault()
    onChange(items[next].value)
    list.current?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus()
  }
  return <div className="m-segmented" role="tablist" aria-label={label} ref={list} onKeyDown={keys}>
    {items.map((item) => <button key={item.value} type="button" role="tab" id={`${idPrefix}-tab-${item.value}`}
      aria-controls={`${idPrefix}-panel-${item.value}`} aria-selected={item.value === value} tabIndex={item.value === value ? 0 : -1}
      onClick={() => onChange(item.value)}>{item.label}</button>)}
  </div>
}
