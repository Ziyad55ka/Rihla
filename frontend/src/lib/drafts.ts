/** A2: what a person typed survives a sign-in in the same tab. Session storage
 * only, so it never outlives the tab or reaches another device. */
const PREFIX = 'rihla.draft.'

export function saveDraft(key: string, value: unknown) {
  try { sessionStorage.setItem(PREFIX + key, JSON.stringify(value)) } catch { /* optional */ }
}
export function readDraft<T>(key: string): T | null {
  try {
    const raw = sessionStorage.getItem(PREFIX + key)
    return raw === null ? null : JSON.parse(raw) as T
  } catch { return null }
}
export function clearDraft(key: string) {
  try { sessionStorage.removeItem(PREFIX + key) } catch { /* optional */ }
}
