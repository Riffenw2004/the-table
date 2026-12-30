// Läser den vanliga delen av OpenStreetMaps opening_hours. Okänd syntax ger null, aldrig en gissning.
const DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']
export const DAY_NAMES = ['måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag', 'söndag']
export type Spans = [number, number][]
export type Week = (Spans | null)[] // minuter per veckodag (0 = måndag); slut efter 1440 = efter midnatt; null = dagen nämns inte

export function parseHours(text: string | null | undefined): Week | null {
  if (!text?.trim()) return null
  if (text.trim() === '24/7') return DAYS.map(() => [[0, 1440]])
  const week: Week = DAYS.map(() => null)
  // "Mo-Fr 11:00-14:00, Mo-Sa 17:00-24:00": komma före en veckodag lägger till tider, semikolon ersätter.
  for (const raw of text.replace(/(\d|off|closed)\s*,\s*(?=(?:Mo|Tu|We|Th|Fr|Sa|Su)\b)/g, '$1;+').split(';').map((r) => r.trim()).filter(Boolean)) {
    const adds = raw[0] === '+', rule = raw.replace(/^\+/, '')
    if (/^(PH|SH)\b/.test(rule)) continue
    const m = rule.match(/^((?:(?:Mo|Tu|We|Th|Fr|Sa|Su|PH)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?(?:,\s*)?)+)?\s*(.*)$/)!
    const days = m[1] ? m[1].split(',').map((d) => d.trim()).filter((d) => d && d !== 'PH').flatMap((d) => {
      const [a, b = a] = d.split('-').map((x) => DAYS.indexOf(x)), out = [a]
      for (let i = a; i !== b;) out.push(i = (i + 1) % 7)
      return out
    }) : DAYS.map((_, i) => i)
    const spans: Spans = []
    if (!/^(off|closed)$/.test(m[2])) for (const part of m[2].split(',')) {
      const t = part.trim().match(/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/)
      if (!t) return null
      const from = +t[1] * 60 + +t[2], to = +t[3] * 60 + +t[4]
      spans.push([from, to <= from ? to + 1440 : to])
    }
    for (const d of days) week[d] = adds ? [...(week[d] ?? []), ...spans] : spans
  }
  return week
}
const clock = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
export const formatDay = (spans: Spans | null) => !spans ? 'Uppgift saknas' : spans.length ? spans.map(([a, b]) => `${clock(a)}–${clock(b)}`).join(', ') : 'Stängt'
/** Stockholmstid, oavsett var koden körs. */
export function stockholmNow(at = new Date()): { day: number; minute: number } {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Stockholm', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(at).map((x) => [x.type, x.value]))
  return { day: DAYS.findIndex((d) => p.weekday.startsWith(d)), minute: +p.hour * 60 + +p.minute }
}
/** null = vi vet inte. */
export function isOpen(week: Week, { day, minute }: { day: number; minute: number }): boolean | null {
  if (week[day]?.some(([a, b]) => minute >= a && minute < b) || week[(day + 6) % 7]?.some(([, b]) => minute + 1440 < b)) return true
  return week[day] ? false : null
}
export const servesDinner = (week: Week, day: number) => week[day]?.some(([a, b]) => a <= 20 * 60 && b >= 19 * 60) ?? null
