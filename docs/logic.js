// Pure functions: no DOM, no storage. Tested by test.mjs.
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
  const list = special?.lessons ?? kid.week[date.getDay()] ?? []
  return {
    note: special?.note ?? '',
    lessons: list
      .map((name, i) => ({ name: (name ?? '').trim(), start: kid.bells[i]?.[0] ?? '', end: kid.bells[i]?.[1] ?? '' }))
      .filter(l => l.name),
  }
}

export function lessonState(l, time) {
  if (l.end && time >= l.end) return 'past'
  return l.start && l.end && time >= l.start ? 'cur' : ''
}

// "origin-city<->stop-city-2#" → stop name inside Petah Tikva, otherwise the city.
export function destination(longName) {
  const end = (longName.split('<->')[1] ?? longName).replace(/-[^-]*$/, '')
  const cut = end.lastIndexOf('-')
  if (cut < 0) return end
  const city = end.slice(cut + 1)
  return (city === 'פתח תקווה' ? end.slice(0, cut).split('/')[0] : city).replaceAll("''", '״')
}

export function toRides(rows) {
  const seen = new Set()
  return rows
    .filter(r => !seen.has(r.gtfs_ride_id) && seen.add(r.gtfs_ride_id))
    .map(r => ({ line: r.gtfs_route__route_short_name, to: destination(r.gtfs_route__route_long_name ?? ''), at: Date.parse(r.arrival_time) }))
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
