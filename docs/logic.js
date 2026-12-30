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
// events: the person's timed calendar events of the same day. An event wins over a lesson at the same time.
export function schoolStatus(person, now, events = []) {
  const lessons = mergeDay(person.week && person.kid !== false ? lessonsFor(person, now).lessons : [], events), t = hm(now)
  if (!lessons.length) return { state: 'none' }
  const running = lessons.filter(l => lessonState(l, t) === 'cur'), cur = running.find(l => l.event) || running[0]
  if (cur) return { state: 'cur', lesson: cur }
  const next = lessons.find(l => l.start > t)
  return next ? { state: 'next', lesson: next } : { state: 'over' }
}

// ---------- calendar events ----------
export const calendarUrl = s => /^https:\/\/script\.google\.com\/(a\/)?macros\/([\w.-]+\/)?s\/[\w-]+\/exec$/.test(s)
export function toEvents(json) {
  if (!json || !Array.isArray(json.events)) throw new Error('not a calendar answer')
  return json.events.filter(e => e && typeof e.title === 'string' && typeof e.calendar === 'string'
    && (e.allDay ? typeof e.start === 'string' && typeof e.end === 'string' : Number.isFinite(e.start) && Number.isFinite(e.end)))
}
// Whose calendar it is: as chosen in settings, or the person with the same name, or the whole family.
export function calendarOwner(calendar, people, owners) {
  const chosen = owners[calendar]
  if (chosen === 'family' || people.some(p => p.id === chosen)) return chosen
  const same = people.find(p => p.name.trim() === calendar.trim())
  return same ? same.id : 'family'
}
// In a family calendar "נועה: רופא", "נועה ודני - חוג" and "נועה רופא" belong to the people named.
export function namedIn(title, people) {
  const id = name => { const p = people.find(p => p.name.trim() === name.trim()); return p && p.id }
  const parts = title.match(/^([^:]+?)\s*(?::|\s[-–]\s)\s*(\S.*)$/)
  if (parts) {
    const ids = (id(parts[1]) ? [parts[1]] : parts[1].split(/\s*[,+&]\s*|\s+ו(?=\S)/)).map(id)
    if (ids.every(Boolean)) return { ids, title: parts[2] }
    if (ids.some(Boolean)) return { ids: ids.filter(Boolean), title }
  }
  const first = people.filter(p => p.name.trim() && title.startsWith(p.name.trim() + ' ')).sort((a, b) => b.name.length - a.name.length)[0]
  return first ? { ids: [first.id], title: title.slice(first.name.trim().length).trim() } : { ids: ['family'], title }
}
export function assignEvents(events, people, owners) {
  return events.map(e => {
    const owner = calendarOwner(e.calendar, people, owners)
    return { ...e, ...(owner === 'family' ? namedIn(e.title.trim(), people) : { ids: [owner] }) }
  })
}
export function eventsFor(assigned, id, date) {
  const key = dayKey(date), from = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime(), to = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime()
  const mine = assigned.filter(e => e.ids.includes(id))
  return {
    allDay: mine.filter(e => e.allDay && e.start <= key && key < e.end).map(e => e.title || 'אירוע'),
    timed: mine.filter(e => !e.allDay && e.start < to && (e.end > from || e.start >= from)).sort((a, b) => a.start - b.start)
      .map(e => ({ event: true, name: e.title || 'אירוע', start: e.start < from ? '00:00' : hm(new Date(e.start)), end: e.end >= to ? '24:00' : hm(new Date(e.end)) })),
  }
}
// Lessons keep their order, also those without hours; each event goes before the first later lesson.
export function mergeDay(lessons, events) {
  const list = lessons.slice()
  for (const e of events) {
    const at = list.findIndex(l => l.start > e.start)
    list.splice(at < 0 ? list.length : at, 0, e)
  }
  return list
}

// "origin-city<->stop-city-2#" → the stop's name when the ride ends in the town it is boarded in, otherwise the town.
export function destination(longName, boardingCity) {
  const end = (longName.split('<->')[1] || longName).replace(/-[^-]*$/, '')
  const cut = end.lastIndexOf('-')
  if (cut < 0) return end
  const city = end.slice(cut + 1)
  return (city === boardingCity ? end.slice(0, cut).split('/')[0] : city).replace(/''/g, '״')
}

export function toRides(rows) {
  const seen = new Set()
  return rows
    .filter(r => !seen.has(r.gtfs_ride_id) && seen.add(r.gtfs_ride_id))
    .map(r => ({ line: r.gtfs_route__route_short_name, to: destination(r.gtfs_route__route_long_name || '', r.gtfs_stop__city), at: Date.parse(r.arrival_time) }))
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

// ---------- family ----------
const COLORS = ['#0f7a6c', '#b3480f', '#6b46b8', '#35556e', '#8c3155', '#2f6b2f', '#1f5fa8', '#7a5c00', '#a1303a', '#4b5563']
const bells = () => [['08:00', '08:45'], ['08:50', '09:35'], ['09:55', '10:40'], ['10:45', '11:30'], ['11:45', '12:30'], ['12:35', '13:20'], ['13:30', '14:15'], ['14:20', '15:05'], ['', ''], ['', '']]
const emptyWeek = () => [[], [], [], [], [], [], []]
export const freeColor = people => COLORS.find(c => !people.some(p => p.color === c)) || COLORS[people.length % COLORS.length]
// Marking a child as an adult keeps the timetable, so a mistaken tap can be undone.
export const setKid = (p, kid) => ({ ...p, kid, ...(kid && { bells: p.bells || bells(), week: p.week || emptyWeek(), special: p.special || {} }) })
export function newPerson(people, name, kid) {
  let n = people.length + 1
  while (people.some(p => p.id === 'm' + n)) n++
  return setKid({ id: 'm' + n, name, color: freeColor(people) }, kid)
}
export const withoutLessons = p => (p.week ? { ...p, week: emptyWeek(), special: {} } : p)
export function movePerson(people, id, step) {
  const from = people.findIndex(p => p.id === id), to = from + step
  if (from < 0 || to < 0 || to >= people.length) return people
  const list = people.slice()
  list.splice(to, 0, list.splice(from, 1)[0])
  return list
}
// The person's tasks go to newOwner, or are deleted when there is none.
export function removePerson(state, id, newOwner) {
  return {
    ...state,
    people: state.people.filter(p => p.id !== id),
    tasks: newOwner ? state.tasks.map(t => (t.owner === id ? { ...t, owner: newOwner } : t)) : state.tasks.filter(t => t.owner !== id),
  }
}

// ---------- saved data ----------
// Before the city could be chosen everyone got the weather of Petah Tikva, and nothing was saved about it.
// So a missing city means "saved by the old version", while null means "not chosen yet".
const OLD_CITY = { name: 'פתח תקווה', lat: 32.09, lon: 34.89, tz: 'Asia/Jerusalem' }
export const migrate = s => (s.city === undefined ? { ...s, city: { ...OLD_CITY } } : s)
export const placeKey = city => `${city.lat},${city.lon}`
export const forecastIsFor = (wx, city) => !!wx && !!city && (wx.place || placeKey(OLD_CITY)) === placeKey(city)
const validCity = c => c === undefined || c === null || (typeof c.name === 'string' && Number.isFinite(c.lat) && Number.isFinite(c.lon) && typeof c.tz === 'string')
const validCalendar = c => c === undefined || (!!c && (c.url === '' || calendarUrl(c.url)) && !!c.owners && typeof c.owners === 'object')
export function validBackup(s) {
  return !!s && s.version === 1 && Array.isArray(s.tasks) && Array.isArray(s.stops) && Array.isArray(s.people) && validCity(s.city) && validCalendar(s.calendar)
    && s.people.every(p => /^\w+$/.test(p.id) && (!p.kid || (Array.isArray(p.bells) && Array.isArray(p.week) && p.week.length === 7 && !!p.special)))
    && s.tasks.every(t => Array.isArray(t.days)) && s.stops.every(x => typeof x.lines === 'string' && Number.isFinite(x.walk))
}

// ---------- city search ----------
// Both sources match the exact spelling only, and Hebrew town names are written in more than one way.
export function spellings(name) {
  const base = name.trim().replace(/\s+/g, ' ')
  const swaps = [[/קריית/g, 'קרית'], [/קרית/g, 'קריית'], [/תקוה/g, 'תקווה'], [/זיכרון/g, 'זכרון'], [/יי/g, 'י'], [/וו/g, 'ו'], [/[-־]/g, ' ']]
  return [base, ...swaps.map(([a, b]) => base.replace(a, b))].filter((x, i, all) => x && all.indexOf(x) === i)
}
export function toCities(results) {
  return (results || []).map(r => ({
    name: r.name, lat: r.latitude, lon: r.longitude, tz: r.timezone || 'Asia/Jerusalem',
    where: [r.admin1, r.country].filter(Boolean).join(', '),
  }))
}
// Fallback: a town's bus stops. The middle stop, because a few are listed far from their town.
export function cityFromStops(stops) {
  if (!stops.length) return []
  const middle = k => stops.map(s => s[k]).sort((a, b) => a - b)[Math.floor(stops.length / 2)]
  return [{ name: stops[0].city, lat: middle('lat'), lon: middle('lon'), tz: 'Asia/Jerusalem', where: 'ישראל' }]
}

// ---------- layout ----------
const columns = n => (n <= 4 ? Math.max(n, 1) : n <= 6 ? 3 : n <= 8 ? 4 : 5)
// Column counts for the grids in style.css. The wide board has 4 columns, shared by children and adults (with the family card).
export function boardLayout(kids, others) {
  const kidSpan = kids === 0 ? 0 : kids === 1 || (kids === 2 && others > 3) ? 2 : 3
  const tiles = kids + others
  return {
    kidSpan: kidSpan || 4, kidCols: columns(kids),
    adultSpan: 4 - kidSpan, adultCols: kidSpan === 0 ? columns(others) : kidSpan === 2 && others > 3 ? 2 : 1,
    adultColsTall: columns(others),
    tileCols: tiles <= 7 ? tiles : Math.ceil(tiles / 2), tileColsTall: columns(tiles), manyTiles: tiles > 7,
  }
}
