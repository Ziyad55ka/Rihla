import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { LanguageProvider } from '../../lib/language'
import { StatusBadge } from './values'

describe('A3 price labels', () => {
  it('say what each price label means, for first-time users and screen readers', () => {
    const sourced = renderToStaticMarkup(<LanguageProvider><StatusBadge status="Sourced" /></LanguageProvider>)
    expect(sourced).toContain('Source-backed')
    expect(sourced).toContain('Taken from a live search or a booking site at the last check.')
    const rough = renderToStaticMarkup(<LanguageProvider><StatusBadge status="Unconfirmed" /></LanguageProvider>)
    expect(rough).toContain('A rough guide only.')
  })
})
