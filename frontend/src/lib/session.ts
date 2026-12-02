import { rememberReturnPath } from './navigation'
import { supabase } from './supabase'

const EXPIRED_KEY = 'rihla.sessionExpired'

/** A2: a session that ended mid-task. Remember the page, sign out on this device,
 * and the sign-in screen explains it and returns the person here. */
export function sessionExpired() {
  if (typeof window !== 'undefined') rememberReturnPath(window.location.pathname)
  try { sessionStorage.setItem(EXPIRED_KEY, '1') } catch { /* the page still returns */ }
  void supabase?.auth.signOut({ scope: 'local' })
}

/** True once after a session expired, for the sign-in screen's notice. */
export function takeSessionExpired(): boolean {
  try {
    const expired = sessionStorage.getItem(EXPIRED_KEY) === '1'
    sessionStorage.removeItem(EXPIRED_KEY)
    return expired
  } catch { return false }
}
