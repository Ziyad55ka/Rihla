import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearDraft, readDraft, saveDraft } from './drafts'
import { readReturnPath } from './navigation'
import { sessionExpired, takeSessionExpired } from './session'

const { signOut } = vi.hoisted(() => ({ signOut: vi.fn() }))
vi.mock('./supabase', () => ({ supabase: { auth: { signOut } } }))

beforeEach(() => {
  const store = new Map<string, string>()
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
  })
  vi.stubGlobal('window', { location: { pathname: '/trips/44444444-4444-4444-8444-444444444444/preferences' } })
})
afterEach(() => { vi.unstubAllGlobals(); vi.resetAllMocks() })

describe('A2 session expired mid-task', () => {
  it('signs out here, remembers the page and tells the sign-in screen once', () => {
    sessionExpired()
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' })
    expect(readReturnPath()).toBe('/trips/44444444-4444-4444-8444-444444444444/preferences')
    expect(takeSessionExpired()).toBe(true)
    expect(takeSessionExpired()).toBe(false)
  })

  it('keeps what was typed until it is saved', () => {
    saveDraft('feedback:p1', 'Add Winter Wonderland')
    expect(readDraft<string>('feedback:p1')).toBe('Add Winter Wonderland')
    clearDraft('feedback:p1')
    expect(readDraft('feedback:p1')).toBeNull()
  })
})
