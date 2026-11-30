import { Component, type ErrorInfo, type ReactNode } from 'react'
import { useLanguage } from '../lib/language'
import { Brand } from './Brand'

function Fallback({ onRetry }: { onRetry: () => void }) {
  const { t } = useLanguage()
  return <div className="route-message" role="alert">
    <Brand />
    <main>
      <p className="trip-eyebrow">{t('SOMETHING WENT WRONG')}</p>
      <h1>{t('This page could not open.')}</h1>
      <p>{t('Nothing you saved was lost. Try again, or go back to your trips.')}</p>
      <div className="route-message-actions">
        <button type="button" className="trip-primary" onClick={onRetry}>{t('Try again')}</button>
        <button type="button" className="trip-secondary" onClick={() => { window.location.assign('/trips') }}>{t('Back to your trips')}</button>
      </div>
    </main>
  </div>
}

/** A2: an error while showing a page never leaves a blank screen. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(error: Error, info: ErrorInfo) {
    // The message only, never the page's data.
    console.error('page_error', error.name, info.componentStack?.split('\n')[1]?.trim())
  }
  render() {
    if (!this.state.failed) return this.props.children
    // A new deployment can make an old page chunk unavailable; a reload fixes that.
    return <Fallback onRetry={() => { this.setState({ failed: false }); window.location.reload() }} />
  }
}
