import { useSyncExternalStore } from 'react'

/** Phones are anything under 768px. Tests and old browsers without matchMedia get the desktop layout. */
export const PHONE_QUERY = '(max-width:767.98px)'

function subscribe(callback: () => void) {
  if (typeof window === 'undefined' || !window.matchMedia) return () => undefined
  const query = window.matchMedia(PHONE_QUERY)
  query.addEventListener('change', callback)
  return () => query.removeEventListener('change', callback)
}
const read = () => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(PHONE_QUERY).matches

export function usePhone(): boolean {
  return useSyncExternalStore(subscribe, read, () => false)
}
