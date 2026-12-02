import { renderToString } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { LanguageProvider } from '../lib/language'
import { ErrorBoundary } from './ErrorBoundary'

function Broken(): never { throw new Error('boom') }

describe('A2 ErrorBoundary', () => {
  it('shows a way out instead of a blank page', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const state = ErrorBoundary.getDerivedStateFromError()
    expect(state).toEqual({ failed: true })
    const boundary = new ErrorBoundary({ children: <Broken /> })
    boundary.state = state
    const html = renderToString(<LanguageProvider>{boundary.render()}</LanguageProvider>)
    expect(html).toContain('This page could not open.')
    expect(html).toContain('Try again')
    expect(html).toContain('Back to your trips')
  })
})
