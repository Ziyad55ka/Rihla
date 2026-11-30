import { useCallback, useSyncExternalStore } from 'react'

/** The last trip this person opened on this device, for the "Current trip" tab. Presentation only. */
const KEY = 'rihla.lastTrip'
const EVENT = 'rihla:last-trip'
interface LastTrip { userId: string; tripId: string }

function readAll(): string | null {
  try { return localStorage.getItem(KEY) } catch { return null }
}
function subscribe(callback: () => void) {
  window.addEventListener(EVENT, callback)
  window.addEventListener('storage', callback)
  return () => { window.removeEventListener(EVENT, callback); window.removeEventListener('storage', callback) }
}

export function useLastTrip(userId: string | undefined): [string | null, (tripId: string | null) => void] {
  const raw = useSyncExternalStore(subscribe, readAll, () => null)
  let tripId: string | null = null
  try {
    const value = raw ? JSON.parse(raw) as Partial<LastTrip> : null
    if (value && value.userId === userId && typeof value.tripId === 'string') tripId = value.tripId
  } catch { tripId = null }
  const remember = useCallback((next: string | null) => {
    try {
      if (next && userId) localStorage.setItem(KEY, JSON.stringify({ userId, tripId: next }))
      else localStorage.removeItem(KEY)
    } catch { /* The tab simply stays disabled when storage is blocked. */ }
    window.dispatchEvent(new Event(EVENT))
  }, [userId])
  return [tripId, remember]
}
