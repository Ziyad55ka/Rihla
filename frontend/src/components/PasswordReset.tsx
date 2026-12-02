import { useEffect, useState, type FormEvent } from 'react'
import { useAuth } from './AuthProvider'
import { PasswordField } from './AuthForm'
import { TakeoffIcon } from './FlightIcons'
import { authErrorMessage, readResetEmail, rememberResetEmail, requestPasswordReset, setNewPassword } from '../lib/auth'
import { useLanguage } from '../lib/language'
import { navigate } from '../lib/navigation'
import { initialAuthLinkError, supabase } from '../lib/supabase'

const RESEND_SECONDS = 60

/** A1: ask for a reset link. The answer never says whether the email has an account. */
export function ForgotPasswordForm({ intro, heading = 'Forgot your password?' }: { intro?: string; heading?: string }) {
  const { t, locale } = useLanguage()
  const [email, setEmail] = useState(readResetEmail)
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  const [wait, setWait] = useState(0)
  useEffect(() => {
    if (wait <= 0) return
    const timer = window.setTimeout(() => setWait((value) => value - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [wait])
  async function send(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault()
    if (!supabase || busy || wait > 0) return
    setBusy(true); setError('')
    try {
      await requestPasswordReset(supabase, email, window.location.origin)
      rememberResetEmail(email); setSent(true); setWait(RESEND_SECONDS)
    } catch (cause) { setError(authErrorMessage(cause)) }
    finally { setBusy(false) }
  }
  return <div className="auth-form-view">
    <div className="auth-form-heading">
      <p className="auth-eyebrow">{t('RESET YOUR PASSWORD')}</p>
      <h2 id="account-title">{t(heading)}</h2>
      <p>{t(intro ?? 'Enter your email and we’ll send you a link to choose a new password.')}</p>
    </div>
    <form className="auth-form" onSubmit={(event) => void send(event)} aria-labelledby="account-title" aria-busy={busy}>
      <div className="auth-field"><label htmlFor="reset-email">{t('Email address')}</label>
        <input id="reset-email" name="email" type="email" autoComplete="email" required maxLength={254} placeholder="you@example.com"
          value={email} disabled={busy} onChange={(event) => { setEmail(event.target.value); setSent(false) }} /></div>
      {error && <p className="auth-feedback auth-feedback--error" role="alert">{t(error)}</p>}
      {sent && <p className="auth-feedback auth-feedback--success" role="status">{t('If an account exists for this email, we sent a reset link. Check your inbox and spam folder.')}</p>}
      <button className="auth-submit" disabled={busy || wait > 0} type="submit">
        <span>{busy ? t('Sending…') : wait > 0 ? t('Send again in {seconds}s', { seconds: wait.toLocaleString(locale) }) : t(sent ? 'Send the link again' : 'Send reset link')}</span>
        {busy ? <span className="auth-spinner" aria-hidden="true" /> : <TakeoffIcon />}
      </button>
    </form>
    <p className="auth-switch-prompt"><button type="button" disabled={busy} onClick={() => navigate('/login')}>{t('Back to sign in')}</button></p>
  </div>
}

/** A1: the page a recovery link opens. Supabase signs the person in through the link. */
export function ResetPasswordForm() {
  const { t } = useLanguage()
  const { session } = useAuth()
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (initialAuthLinkError || !session) {
    return <ForgotPasswordForm heading="This link no longer works" intro="This reset link has expired or was already used. Send yourself a new one below." />
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || busy) return
    setError('')
    if (password !== confirmation) { setError('The passwords do not match.'); return }
    setBusy(true)
    try {
      await setNewPassword(supabase, password)
      navigate('/trips', true)
    } catch (cause) { setError(authErrorMessage(cause)) }
    finally { setBusy(false) }
  }
  return <div className="auth-form-view">
    <div className="auth-form-heading">
      <p className="auth-eyebrow">{t('RESET YOUR PASSWORD')}</p>
      <h2 id="account-title">{t('Choose a new password')}</h2>
      <p>{t('You’ll be signed in and taken to your trips.')}</p>
    </div>
    <form className="auth-form" onSubmit={(event) => void submit(event)} aria-labelledby="account-title" aria-busy={busy}>
      <PasswordField id="new-password" label="New password" value={password} onChange={setPassword} newPassword disabled={busy} t={t} />
      <p className="auth-password-hint">{t("At least 8 characters. Make it a password that’s just for you.")}</p>
      <PasswordField id="confirm-password" label="Confirm password" value={confirmation} onChange={setConfirmation} newPassword disabled={busy} t={t} />
      {error && <p className="auth-feedback auth-feedback--error" role="alert">{t(error)}</p>}
      <button className="auth-submit" disabled={busy} type="submit">
        <span>{t(busy ? 'Saving…' : 'Save new password')}</span>
        {busy ? <span className="auth-spinner" aria-hidden="true" /> : <TakeoffIcon />}
      </button>
    </form>
  </div>
}
