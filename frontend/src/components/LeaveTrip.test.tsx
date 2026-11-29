import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { LanguageProvider } from '../lib/language'
import type { TripDetail, TripMember } from '../types/trips'
import { LeaveTrip } from './LeaveTrip'

const member = (user_id: string, display_name: string, role: TripMember['role'] = 'member'): TripMember => ({ user_id, display_name, role, joined_at: '2026-11-01T00:00:00Z' })
const trip = (role: TripMember['role'], members: TripMember[]): TripDetail => ({ id: 't1', title: 'Trip', description: '', created_at: '2026-11-01T00:00:00Z', role, member_count: members.length, members })
const render = (value: TripDetail) => renderToStaticMarkup(<LanguageProvider><LeaveTrip trip={value} onLeft={() => undefined} /></LanguageProvider>)

describe('LeaveTrip', () => {
  it('asks the administrator who takes over, defaulting to the first member to join', () => {
    const html = render(trip('administrator', [member('a', 'Alice', 'administrator'), member('b', 'Bob'), member('c', 'Carol')]))
    expect(html).toContain('Leave trip')
    expect(html).toContain('Who becomes the administrator?')
    expect(html).toContain('The member who joined first')
    expect(html).toContain('>Bob</option>')
    expect(html).not.toContain('>Alice</option>')
  })
  it('lets a member leave without choosing anyone', () => {
    const html = render(trip('member', [member('a', 'Alice', 'administrator'), member('b', 'Bob')]))
    expect(html).toContain('Leave this trip?')
    expect(html).not.toContain('Who becomes the administrator?')
  })
  it('warns the last member that the trip will be archived', () => {
    expect(render(trip('administrator', [member('a', 'Alice', 'administrator')]))).toContain('The trip will be archived')
  })
})
