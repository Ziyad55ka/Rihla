import type { SupabaseClient } from '@supabase/supabase-js'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { authErrorMessage, requestPasswordReset, resendConfirmation, setNewPassword } from '../lib/auth'
import { LanguageProvider } from '../lib/language'
import { readRoute } from '../lib/navigation'
import { ForgotPasswordForm, ResetPasswordForm } from './PasswordReset'

function client(auth: Record<string, unknown>) { return { auth } as unknown as SupabaseClient }
const render = (node: React.ReactNode) => renderToStaticMarkup(<LanguageProvider>{node}</LanguageProvider>)

beforeEach(() => {
  const saved = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => saved.set(key, value) })
})

describe('A1 forgot password', () => {
  it('asks Supabase for a link back to the reset page, with a trimmed email', async () => {
    const resetPasswordForEmail = vi.fn().mockResolvedValue({ data: {}, error: null })
    await requestPasswordReset(client({ resetPasswordForEmail }), ' me@example.test ', 'http://localhost:5173')
    expect(resetPasswordForEmail).toHaveBeenCalledWith('me@example.test', { redirectTo: 'http://localhost:5173/reset-password' })
  })

  it('never reveals whether an email has an account, but reports a rate limit', async () => {
    const unknown = vi.fn().mockResolvedValue({ data: {}, error: { code: 'user_not_found', status: 400 } })
    await expect(requestPasswordReset(client({ resetPasswordForEmail: unknown }), 'x@example.test', 'http://a')).resolves.toBeUndefined()
    const limited = vi.fn().mockResolvedValue({ data: {}, error: { code: 'over_email_send_rate_limit', status: 429 } })
    await expect(requestPasswordReset(client({ resetPasswordForEmail: limited }), 'x@example.test', 'http://a')).rejects.toMatchObject({ code: 'over_email_send_rate_limit' })
  })

  it('sets the new password only for the session the link opened', async () => {
    const updateUser = vi.fn().mockResolvedValue({ data: {}, error: null })
    await expect(setNewPassword(client({ getSession: vi.fn().mockResolvedValue({ data: { session: null } }), updateUser }), 'new-password-1')).rejects.toMatchObject({ code: 'reset_link_invalid' })
    expect(updateUser).not.toHaveBeenCalled()
    await setNewPassword(client({ getSession: vi.fn().mockResolvedValue({ data: { session: { access_token: 't' } } }), updateUser }), 'new-password-1')
    expect(updateUser).toHaveBeenCalledWith({ password: 'new-password-1' })
  })

  it('explains an expired link and a reused password', () => {
    expect(authErrorMessage({ code: 'otp_expired' })).toContain('expired or was already used')
    expect(authErrorMessage({ code: 'same_password' })).toContain('different from your current one')
  })

  it('has its own pages', () => {
    expect(readRoute('/forgot-password')).toEqual({ page: 'forgot' })
    expect(readRoute('/reset-password')).toEqual({ page: 'reset' })
  })

  it('shows the email form, and on a dead link offers a new one instead of the password form', () => {
    expect(render(<ForgotPasswordForm />)).toContain('Send reset link')
    const expired = render(<ResetPasswordForm />)
    expect(expired).toContain('This link no longer works')
    expect(expired).toContain('expired or was already used')
    expect(expired).toContain('Send reset link')
    expect(expired).not.toContain('Save new password')
  })
})

describe('A2 unconfirmed email', () => {
  it('sends the confirmation email again to the same address', async () => {
    const resend = vi.fn().mockResolvedValue({ data: {}, error: null })
    await resendConfirmation(client({ resend }), ' me@example.test ', 'http://localhost:5173')
    expect(resend).toHaveBeenCalledWith({ type: 'signup', email: 'me@example.test', options: { emailRedirectTo: 'http://localhost:5173' } })
  })
})
