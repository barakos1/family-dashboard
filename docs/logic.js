// Pure functions: no DOM, no storage. Tested by test.mjs.
// Must run on iOS 12 Safari: no ?. or ??, no .at(), replaceAll() or Object.fromEntries().
const p2 = n => String(n).padStart(2, '0')
export const dayKey = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`
export const hm = d => `${p2(d.getHours())}:${p2(d.getMinutes())}`

// One-off tasks stay until done, then remain visible (ticked) for the rest of that day.
export function tasksFor(tasks, owner, now) {
  const today = dayKey(now)
  return tasks
    .filter(t => t.owner === owner && (t.days.length ? t.days.includes(now.getDay()) : !t.done || t.done === today))
    .map(t => ({ ...t, isDone: t.done === today }))
}

export function lessonsFor(kid, date) {
  const special = kid.special[dayKey(date)]
  const list = (special && special.lessons) || kid.week[date.getDay()] || []
  return {
    note: (special && special.note) || '',
    lessons: list
      .map((name, i) => { const [start = '', end = ''] = kid.bells[i] || []; return { name: (name || '').trim(), start, end } })
      .filter(l => l.name),
  }
}

export function lessonState(l, time) {
  if (l.end && time >= l.end) return 'past'
  return l.start && l.end && time >= l.start ? 'cur' : ''
}

// ---------- Hebrew calendar ----------
export function gematria(n) {
  let s = ''
  for (const [v, c] of [[400, 'ת'], [300, 'ש'], [200, 'ר'], [100, 'ק']]) while (n >= v) { s += c; n -= v }
  if (n === 15 || n === 16) { s += n === 15 ? 'טו' : 'טז'; n = 0 }
  if (n >= 10) { s += 'יכלמנסעפצ'[Math.floor(n / 10) - 1]; n %= 10 }
  if (n) s += 'אבגדהוזחט'[n - 1]
  return s.length > 1 ? `${s.slice(0, -1)}״${s.slice(-1)}` : s + '׳'
}
const hebrewFormat = new Intl.DateTimeFormat('he-u-ca-hebrew-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' })
export function hebrewDate(date) {
  const part = {}
  for (const p of hebrewFormat.formatToParts(date)) part[p.type] = p.value
  const day = gematria(parseInt(part.day)), month = part.month.trim()
  return { short: `${day} ${month}`, full: `${day} ב${month} ${gematria(parseInt(part.year) % 1000)}` }
}
// The Hebrew day starts at sunset, so in the evening we show the coming date as "אור ל…".
export function hebrewNow(now, sunset) {
  if (!sunset || hm(now) < sunset) return hebrewDate(now).full
  return 'אור ל' + hebrewDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 12)).full
}

// ---------- week ----------
export function weekOf(now, offset = 0) {
  return Array.from({ length: 7 }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay() + i + offset * 7, 12))
}
export function schoolStatus(kid, now) {
  const { lessons } = lessonsFor(kid, now), t = hm(now)
  if (!lessons.length) return { state: 'none' }
  const cur = lessons.find(l => lessonState(l, t) === 'cur')
  if (cur) return { state: 'cur', lesson: cur }
  const next = lessons.find(l => l.start > t)
  return next ? { state: 'next', lesson: next } : { state: 'over' }
}

// "origin-city<->stop-city-2#" → stop name inside Petah Tikva, otherwise the city.
export function destination(longName) {
  const end = (longName.split('<->')[1] || longName).replace(/-[^-]*$/, '')
  const cut = end.lastIndexOf('-')
  if (cut < 0) return end
  const city = end.slice(cut + 1)
  return (city === 'פתח תקווה' ? end.slice(0, cut).split('/')[0] : city).replace(/''/g, '״')
}

export function toRides(rows) {
  const seen = new Set()
  return rows
    .filter(r => !seen.has(r.gtfs_ride_id) && seen.add(r.gtfs_ride_id))
    .map(r => ({ line: r.gtfs_route__route_short_name, to: destination(r.gtfs_route__route_long_name || ''), at: Date.parse(r.arrival_time) }))
    .sort((a, b) => a.at - b.at)
}

export function upcoming(rides, stop, now, max = 4) {
  const lines = stop.lines.split(/[,\s]+/).filter(Boolean)
  return rides
    .filter(r => !lines.length || lines.includes(r.line))
    .map(r => ({ ...r, min: Math.floor((r.at - now) / 60000) }))
    .filter(r => r.at >= now && r.min >= stop.walk)
    .slice(0, max)
}
