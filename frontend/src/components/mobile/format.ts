/** "12–20 Jan" style ranges for the compact phone cards. */
export function dateRange(start: string, end: string, locale: string): string {
  const parse = (value: string) => new Date(`${value}T00:00:00`)
  const format = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' })
  try { return format.formatRange(parse(start), parse(end)) } catch { return `${format.format(parse(start))} – ${format.format(parse(end))}` }
}
