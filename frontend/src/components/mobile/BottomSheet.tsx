import { useEffect, useRef, type ReactNode, type PointerEvent } from 'react'

/**
 * A modal that rises from the bottom on phones (scrim, drag handle, safe-area padding)
 * and stays a centred dialog on larger screens. Built on <dialog> for focus and Escape.
 */
export function BottomSheet({ open, onClose, labelledBy, className = '', children }: {
  open: boolean; onClose: () => void; labelledBy?: string; className?: string; children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const drag = useRef<{ start: number; offset: number } | null>(null)
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal?.()
    if (!open && dialog.open) dialog.close()
  }, [open])
  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current || !ref.current) return
    drag.current.offset = Math.max(0, event.clientY - drag.current.start)
    ref.current.style.translate = `0 ${drag.current.offset}px`
  }
  const end = () => {
    if (!ref.current || !drag.current) return
    const closed = drag.current.offset > 90
    ref.current.style.translate = ''
    drag.current = null
    if (closed) onClose()
  }
  return <dialog ref={ref} className={`m-sheet ${className}`.trim()} aria-labelledby={labelledBy} onClose={onClose}
    onCancel={(event) => { event.preventDefault(); onClose() }}
    onClick={(event) => { if (event.target === ref.current) onClose() }}>
    <div className="m-sheet-handle" aria-hidden="true"
      onPointerDown={(event) => { drag.current = { start: event.clientY, offset: 0 }; event.currentTarget.setPointerCapture(event.pointerId) }}
      onPointerMove={move} onPointerUp={end} onPointerCancel={end}><span /></div>
    <div className="m-sheet-body">{children}</div>
  </dialog>
}
