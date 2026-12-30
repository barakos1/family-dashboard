import { dayKey, hm, tasksFor, lessonsFor, lessonState, toRides, upcoming, hebrewDate, hebrewNow, weekOf, schoolStatus,
  setKid, newPerson, withoutLessons, movePerson, removePerson, migrate, placeKey, forecastIsFor, validBackup, spellings, toCities, cityFromStops, boardLayout,
  calendarUrl, toEvents, calendarOwner, assignEvents, eventsFor, mergeDay } from './logic.js'
import { initial } from './sample.js'

// Must run on iOS 12 Safari: see the note in logic.js. <dialog> is filled in below when missing.
const $ = s => document.querySelector(s)
const dlg = $('#dlg')
if (!dlg.showModal) {
  dlg.showModal = () => { dlg.open = true; dlg.setAttribute('open', ''); document.body.classList.add('modal') }
  dlg.close = () => { dlg.open = false; dlg.removeAttribute('open'); document.body.classList.remove('modal') }
}
const esc = s => String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת']
const FAMILY = { id: 'family', name: 'משימות משפחתיות', color: '#0b6e8a' }

const load = (k, fallback) => { try { return JSON.parse(localStorage.getItem(k)) || fallback } catch { return fallback } }
const saved = load('dashboard', null)
let state = saved ? migrate(saved) : initial(true)   // nothing saved: the sample stays behind the welcome screen
let busCache = load('buses', {})
let wx = load('weather', null)
let cal = load('calendar', null), calFailed = false
let selected = null, weekOffset = 0, lastTouch = Date.now()   // overview display: whose week is open
let busFailed = {}, wxFailed = false
if (!forecastIsFor(wx, state.city)) wx = null
const store = (k, v) => localStorage.setItem(k, JSON.stringify(v))
const save = () => { store('dashboard', state); render() }

// ---------- data ----------
async function getJSON(url) {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 30000)
  try {
    const r = await fetch(url, { signal: stop.signal })
    if (!r.ok) throw new Error(r.status)
    return await r.json()
  } finally { clearTimeout(timer) }
}
async function loadWeather() {
  const city = state.city
  if (!city) return
  const current = () => state.city && placeKey(state.city) === placeKey(city)   // false if another city was chosen meanwhile
  try {
    const j = await getJSON(`https://api.open-meteo.com/v1/forecast?latitude=${city.lat}&longitude=${city.lon}&current=temperature_2m,weather_code&hourly=temperature_2m,weather_code,precipitation_probability&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code,sunset&timezone=${encodeURIComponent(city.tz)}&forecast_days=7`)
    if (!current()) return
    wx = { ...j, place: placeKey(city), fetched: Date.now() }; wxFailed = false; store('weather', wx)
  } catch { if (!current()) return; wxFailed = true }
  render()
}
function setCity(city) {
  state.city = city
  if (!forecastIsFor(wx, city)) { wx = null; wxFailed = false }
  save(); loadWeather()
}
async function findCities(text) {
  const names = spellings(text)
  const found = await Promise.all(names.map(name => getJSON('https://geocoding-api.open-meteo.com/v1/search?count=6&language=he&format=json&name=' + encodeURIComponent(name)).then(j => toCities(j.results), () => null)))
  const hit = found.find(list => list && list.length)
  if (hit) return hit
  const today = dayKey(new Date())
  const stops = await Promise.all(names.map(city => getJSON('https://open-bus-stride-api.hasadna.org.il/gtfs_stops/list?' + new URLSearchParams({ city, date_from: today, date_to: today, limit: 100 })).then(cityFromStops, () => null)))
  const town = stops.find(list => list && list.length)
  if (!town && [...found, ...stops].includes(null)) throw new Error('offline')
  return town || []
}
async function loadBuses() {
  await Promise.all(state.stops.map(async ({ code }) => {
    if (!code) return
    try {
      const now = Date.now()
      const q = new URLSearchParams({ gtfs_stop__code: code, arrival_time_from: new Date(now).toISOString(), arrival_time_to: new Date(now + 4 * 36e5).toISOString(), order_by: 'arrival_time asc', limit: 500 })
      const rows = await getJSON('https://open-bus-stride-api.hasadna.org.il/gtfs_ride_stops/list?' + q)
      busCache[code] = { rides: toRides(rows), fetched: now }
      busFailed[code] = false
    } catch { busFailed[code] = true }
  }))
  store('buses', busCache); render()
}

// The address of the family's own Google script, see calendar.html. Events are read only.
const calendar = () => state.calendar || { url: '', owners: {} }
const calData = () => (cal && cal.url && cal.url === calendar().url ? cal : null)
async function loadCalendar() {
  const { url } = calendar()
  if (!url) return
  try {
    const j = await getJSON(url), events = toEvents(j)
    if (url !== calendar().url) return
    cal = { url, events, calendars: (j.calendars || []).map(String), missing: (j.missing || []).map(String), fetched: Date.now() }
    calFailed = false; store('calendar', cal)
  } catch { if (url !== calendar().url) return; calFailed = true }
  render(); showCalendarBox()
}

// ---------- widgets ----------
function wxLook(c) {
  if (c === 0) return ['☀️', 'בהיר']
  if (c <= 2) return ['🌤️', 'מעונן חלקית']
  if (c === 3) return ['☁️', 'מעונן']
  if (c <= 48) return ['🌫️', 'ערפל']
  if (c <= 57) return ['🌦️', 'טפטוף']
  if (c <= 67) return ['🌧️', 'גשם']
  if (c <= 77) return ['🌨️', 'שלג']
  if (c <= 82) return ['🌦️', 'ממטרים']
  if (c <= 86) return ['🌨️', 'שלג']
  return ['⛈️', 'סופת רעמים']
}
const sunsetOn = now => ((wx && wx.daily.sunset && wx.daily.sunset[wx.daily.time.indexOf(dayKey(now))]) || '').slice(11)
const ownCity = () => (state.city && !state.city.sample ? state.city : null)
// Old events may be wrong by now, so say so once an hour has passed without an update.
const calendarWarning = now => !calendar().url || !calFailed || (calData() && now - calData().fetched < 36e5) ? '' : `<div class="muted">${calData() ? `יומן: עודכן ב־${new Date(calData().fetched).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' })}, ${hm(new Date(calData().fetched))}` : 'אין חיבור ליומן'}</div>`
const nowView = now => `<div><div class="clock">${hm(now)}</div><div class="date">יום ${DAYS[now.getDay()]}, ${now.toLocaleDateString('he-IL', { day: 'numeric', month: 'long' })}</div><div class="hdate">${hebrewNow(now, sunsetOn(now))}</div>${calendarWarning(now)}</div>
  <div class="bar"><button class="btn" data-act="view" aria-label="החלפת תצוגה">תצוגה</button><button class="btn" data-act="settings">הגדרות</button>${state.sample ? `<button class="btn" data-act="clear">${ownCity() ? 'ניקוי הדוגמה' : 'הגדרת הלוח שלי'}</button>` : ''}</div>`

function weatherView(now, big) {
  if (!state.city) return '<h2>מזג אוויר</h2><p class="muted">יש לבחור עיר בהגדרות</p>'
  const day = wx ? wx.daily.time.indexOf(dayKey(now)) : -1
  if (day < 0) return `<h2>מזג אוויר</h2><p class="muted">${wxFailed ? 'אין חיבור לתחזית. ננסה שוב בקרוב.' : 'טוען תחזית…'}</p>`
  const [icon, text] = wxLook(wx.current.weather_code), d = wx.daily
  const from = wx.hourly.time.findIndex(t => t > `${dayKey(now)}T${hm(now)}`)
  const hours = (big ? [0, 1, 2, 3, 5, 7, 9, 11] : [0, 2, 4, 6, 8]).map(k => from + k).filter(i => from >= 0 && i < wx.hourly.time.length)
  return `<div><div class="wx"><span class="i">${icon}</span><span class="t"><bdi dir="ltr">${Math.round(wx.current.temperature_2m)}°</bdi></span><div>${text}<div class="muted"><bdi dir="ltr">${Math.round(d.temperature_2m_min[day])}°–${Math.round(d.temperature_2m_max[day])}°</bdi>, סיכוי לגשם ${d.precipitation_probability_max[day]}%</div></div></div></div>
  <div class="hours">${hours.map(i => `<div><span>${wx.hourly.time[i].slice(11)}</span><b>${wxLook(wx.hourly.weather_code[i])[0]} <bdi dir="ltr">${Math.round(wx.hourly.temperature_2m[i])}°</bdi></b><span>${wx.hourly.precipitation_probability[i]}%</span></div>`).join('')}</div>
  ${big && d.weather_code ? `<div class="forecast">${d.time.map((t, i) => i > day ? `<div><span>${DAYS[new Date(t + 'T12:00').getDay()]}</span><i>${wxLook(d.weather_code[i])[0]}</i><bdi dir="ltr">${Math.round(d.temperature_2m_min[i])}°–${Math.round(d.temperature_2m_max[i])}°</bdi><span>${d.precipitation_probability_max[i]}%</span></div>` : '').join('')}</div>` : ''}
  ${wxFailed ? `<div class="muted">אין חיבור, עודכן ב־${hm(new Date(wx.fetched))}</div>` : ''}`
}
function busView(stop, now, max) {
  const c = busCache[stop.code], failed = busFailed[stop.code]
  const rides = c ? upcoming(c.rides, stop, now.getTime(), max) : []
  const empty = !stop.code ? 'יש להזין מספר תחנה בהגדרות' : failed ? 'אין חיבור ללוח הזמנים. ננסה שוב בקרוב.' : !c ? 'טוען…' : 'אין אוטובוסים בשעות הקרובות'
  return `<div class="stop"><h2>${esc(stop.label)}</h2><div class="muted">${stop.walk ? `דקות עד היציאה, ` : ''}לפי לוח זמנים${c && failed ? `, עודכן ב־${hm(new Date(c.fetched))}` : ''}</div>
  ${rides.map(r => {
    const m = r.min - stop.walk
    const txt = m ? `${m} דק׳` : 'עכשיו'
    return `<div class="ride"><span class="ln">${esc(r.line)}</span><span class="to">${esc(r.to)}</span><span class="in">${txt}<small>${hm(new Date(r.at))}</small></span></div>`
  }).join('') || `<p class="muted">${empty}</p>`}</div>`
}
let assigned = []   // calendar events with their owners, refreshed on every render
const rows = (items, t) => items.map(l => `<span class="les ${l.event ? 'ev' : ''} ${t ? lessonState(l, t) : ''}"><time>${esc(l.start)}</time><span>${esc(l.name)}${l.event && l.end > l.start && l.end !== '24:00' ? ` <small>עד ${l.end}</small>` : ''}</span></span>`).join('')
const allDayRows = names => names.map(n => `<span class="allday">${esc(n)}</span>`).join('')
// Adults and the family have no timetable, so their events are not a button.
function eventsView(id, date, t) {
  const { allDay, timed } = eventsFor(assigned, id, date)
  return allDay.length || timed.length ? `<div class="agenda">${allDayRows(allDay)}${rows(timed, t)}</div>` : ''
}
function agendaView(kid, now) {
  const { lessons, note } = lessonsFor(kid, now), t = hm(now), { allDay, timed } = eventsFor(assigned, kid.id, now)
  return `<button class="agenda" data-act="day" data-id="${kid.id}" aria-label="שינוי מערכת ליום מסוים, ${esc(kid.name)}">
    ${allDayRows(allDay)}${lessons.length ? '' : '<span class="muted">אין לימודים היום</span>'}${rows(mergeDay(lessons, timed), t)}
    ${note ? `<span class="note">${esc(note)}</span>` : ''}</button>`
}
const taskItems = tasks => tasks.map(t => `<li class="${t.isDone ? 'done' : ''}"><input type="checkbox" data-act="tick" data-id="${esc(t.id)}" aria-label="${esc(t.text)}" ${t.isDone ? 'checked' : ''}><button data-act="edit" data-id="${esc(t.id)}">${esc(t.text)}</button></li>`).join('')
function card(p, now) {
  const tasks = tasksFor(state.tasks, p.id, now), agenda = p.kid ? agendaView(p, now) : eventsView(p.id, now, hm(now))
  return `<section class="card" style="--c:${esc(p.color)}"><header><h2>${esc(p.name)}</h2><button data-act="add" data-id="${p.id}" aria-label="הוספת משימה, ${esc(p.name)}">+</button></header>
  <div class="body">${agenda}<ul class="tasks">${taskItems(tasks) || (agenda ? '' : '<li class="muted">אין משימות להיום</li>')}</ul></div></section>`
}
// ---------- overview display ----------
const everyone = () => [...state.people, { ...FAMILY, name: 'משפחה' }]
function tile(p, now) {
  const open = tasksFor(state.tasks, p.id, now).filter(t => !t.isDone).length
  let school = ''
  const s = schoolStatus(p, now, eventsFor(assigned, p.id, now).timed)
  if (p.kid || s.lesson) {
    const note = p.kid ? lessonsFor(p, now).note : ''
    const text = { cur: () => `עכשיו: ${s.lesson.name}`, next: () => `${s.lesson.start} ${s.lesson.name}`, over: () => (lessonsFor(p, now).lessons.length ? 'סיום לימודים' : 'אין לימודים היום'), none: () => 'אין לימודים היום' }[s.state]()
    school = `<span>${esc(text)}</span>${note ? `<span class="note">${esc(note)}</span>` : ''}`
  }
  const count = open === 0 ? 'אין משימות פתוחות' : open === 1 ? 'משימה אחת' : `${open} משימות`
  return `<button class="tile" style="--c:${esc(p.color)}" data-act="person" data-id="${p.id}" aria-expanded="${p.id === selected}"><b>${esc(p.name)}</b>${school}<span class="count">${count}</span></button>`
}
function weekView(p, now) {
  const today = dayKey(now), t = hm(now)
  const days = weekOf(now, weekOffset).map(date => {
    const key = dayKey(date), isToday = key === today, i = date.getDay()
    let school = ''
    if (p.kid) {
      const { lessons, note } = lessonsFor(p, date), { allDay, timed } = eventsFor(assigned, p.id, date)
      school = `<button class="agenda" data-act="day" data-id="${p.id}" data-key="${key}" aria-label="שינוי ליום ${DAYS[i]}">${note ? `<span class="note">${esc(note)}</span>` : ''}${allDayRows(allDay)}${lessons.length ? '' : '<span class="muted">אין לימודים</span>'}${rows(mergeDay(lessons, timed), isToday && t)}</button>`
    } else school = eventsView(p.id, date, isToday && t)
    // One-off tasks have no date, so they belong to today's column only.
    const tasks = isToday ? taskItems(tasksFor(state.tasks, p.id, now))
      : state.tasks.filter(x => x.owner === p.id && x.days.includes(i)).map(x => `<li><button data-act="edit" data-id="${esc(x.id)}">${esc(x.text)}</button></li>`).join('')
    return `<div class="day ${isToday ? 'today' : ''}"><h3>${DAYS[i]} <bdi dir="ltr">${date.getDate()}.${date.getMonth() + 1}</bdi><small>${hebrewDate(date).short}</small></h3><div class="body">${school}<ul class="tasks">${tasks}</ul></div></div>`
  }).join('')
  return `<header><h2>${esc(p.name)}</h2><span class="tools"><button data-act="week" aria-pressed="${!weekOffset}" data-id="0">השבוע</button><button data-act="week" aria-pressed="${!!weekOffset}" data-id="1">השבוע הבא</button><button data-act="add" data-id="${p.id}">משימה חדשה</button><button data-act="person" data-id="${p.id}">סגירה</button></span></header><div class="grid body">${days}</div>`
}
const last = {}
function put(sel, html) {            // touch the DOM only on change, so scroll and focus survive the clock tick
  if (last[sel] === html) return
  const el = $(sel), tops = [...el.querySelectorAll('.body')].map(b => [b.scrollTop, b.scrollLeft])
  el.innerHTML = last[sel] = html
  el.querySelectorAll('.body').forEach((b, i) => { [b.scrollTop, b.scrollLeft] = tops[i] || [0, 0] })
}
function render() {
  const now = new Date()
  assigned = calData() ? assignEvents(cal.events, state.people, calendar().owners) : []
  put('#now', nowView(now))
  const overview = state.view === 'overview'
  if (selected && !dlg.open && Date.now() - lastTouch > 3 * 60000) selected = null   // left open: go back to the overview
  const person = overview && everyone().find(p => p.id === selected)
  const big = overview && !person
  const kids = state.people.filter(p => p.kid), others = [FAMILY, ...state.people.filter(p => !p.kid)]
  const l = boardLayout(kids.length, others.length)
  for (const k of ['kidSpan', 'kidCols', 'adultSpan', 'adultCols', 'adultColsTall', 'tileCols', 'tileColsTall']) $('#board').style.setProperty('--' + k, l[k])
  $('#kids').className = l.kidCols === 5 ? 'narrow' : ''
  $('#adults').className = l.adultCols === 2 && l.kidSpan === 2 && others.length % 2 ? 'odd' : ''
  $('#board').className = overview ? `overview${person ? ' open' : ''}${l.manyTiles ? ' many' : ''}` : ''
  put('#weather', weatherView(now, big))
  const used = state.stops.filter(s => s.code), stops = used.length ? used : state.stops.slice(0, 1)
  $('#buses').className = stops.length === 1 ? 'one' : ''
  put('#buses', stops.map(s => busView(s, now, !big ? 4 : stops.length === 1 ? 10 : 5)).join(''))
  $('#week').style.setProperty('--c', person ? person.color : '')
  put('#week', person ? weekView(person, now) : '')
  put('#tiles', overview ? everyone().map(p => tile(p, now)).join('') : '')
  put('#kids', overview ? '' : kids.map(p => card(p, now)).join(''))
  put('#adults', overview ? '' : others.map(p => card(p, now)).join(''))
}

// ---------- dialogs ----------
function open(html, wide = false) { dlg.className = wide ? 'wide' : ''; dlg.innerHTML = html; if (!dlg.open) dlg.showModal() }

function taskDialog(task) {
  const isNew = !task.id
  open(`<form><h2>${isNew ? 'משימה חדשה' : 'עריכת משימה'}</h2>
  <label>מה צריך לעשות<input name="text" required maxlength="120" value="${esc(task.text)}" autofocus></label>
  <label>של מי<select name="owner">${[FAMILY, ...state.people].map(p => `<option value="${p.id}" ${p.id === task.owner ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
  <p>חוזרת בימים (בלי סימון: חד־פעמית)</p>
  <div class="days">${DAYS.map((d, i) => `<label><input type="checkbox" name="days" value="${i}" ${task.days.includes(i) ? 'checked' : ''}>${d}</label>`).join('')}</div>
  <div class="bar"><button class="btn main">שמירה</button><button type="button" class="btn" data-act="close">ביטול</button>${isNew ? '' : '<button type="button" class="btn warn" data-act="del">מחיקה</button>'}</div></form>`)
  dlg.querySelector('form').onsubmit = e => {
    e.preventDefault()
    const f = new FormData(e.target), text = f.get('text').trim()
    if (!text) return
    const next = { ...task, text, owner: f.get('owner'), days: f.getAll('days').map(Number) }
    if (isNew) state.tasks.push({ ...next, id: Date.now().toString(36) })
    else state.tasks = state.tasks.map(t => t.id === task.id ? next : t)
    dlg.close(); save()
  }
  const del = dlg.querySelector('[data-act=del]')
  if (del) del.onclick = () => { state.tasks = state.tasks.filter(t => t.id !== task.id); dlg.close(); save() }
}

function dayDialog(kid, key = dayKey(new Date())) {
  const date = new Date(key + 'T12:00'), sp = kid.special[key]
  const list = (sp && sp.lessons) || kid.week[date.getDay()] || []
  open(`<form><h2>${esc(kid.name)}: שינוי ליום אחד</h2>
  <label>תאריך<input type="date" name="date" required value="${key}"></label>
  <label>הערה (מבחן, טיול, מה להביא)<input name="note" maxlength="160" value="${esc(sp && sp.note)}"></label>
  ${eventsFor(assigned, kid.id, date).timed.length ? '<p class="muted">כאן משנים שיעורים. אירועים מיומן Google משנים ביומן עצמו.</p>' : ''}<p>שיעורים ביום ${DAYS[date.getDay()]}</p>
  ${kid.bells.map((b, i) => `<div class="lrow"><span>${esc(b[0]) || i + 1}</span><input name="l" aria-label="שיעור ${i + 1}" value="${esc(list[i])}"></div>`).join('')}
  <div class="bar"><button class="btn main">שמירה</button><button type="button" class="btn" data-act="close">ביטול</button>${sp ? '<button type="button" class="btn warn" data-act="reset">חזרה למערכת הרגילה</button>' : ''}</div></form>`)
  const form = dlg.querySelector('form')
  const picker = form.querySelector('[name=date]')
  // iOS reports every turn of the date wheel, so wait until it settles before redrawing the form.
  let settle
  picker.onchange = () => { clearTimeout(settle); settle = setTimeout(() => { if (dlg.open && dlg.contains(picker) && picker.value) dayDialog(kid, picker.value) }, document.activeElement === picker && !window.PointerEvent ? 1500 : 0) }
  form.onsubmit = e => {
    e.preventDefault()
    if (picker.value !== key) return dayDialog(kid, picker.value)   // date changed but not redrawn yet
    const f = new FormData(form), lessons = f.getAll('l').map(s => s.trim())
    const regular = kid.week[date.getDay()] || []
    const same = lessons.every((l, i) => l === (regular[i] || ''))
    kid.special[key] = { note: f.get('note').trim(), ...(!same && { lessons }) }
    for (const k of Object.keys(kid.special)) if (k < dayKey(weekOf(new Date())[0])) delete kid.special[k]
    dlg.close(); save()
  }
  const reset = dlg.querySelector('[data-act=reset]')
  if (reset) reset.onclick = () => { delete kid.special[key]; dlg.close(); save() }
}

// ---------- city field, shared by settings and the welcome screen ----------
let cities = [], onCity = null, searches = 0
const cityField = city => `<p>העיר שנבחרה: <b id="cityname">${city ? esc(city.name) : 'עוד לא נבחרה'}</b></p>
  <div class="row find"><input id="cityq" aria-label="חיפוש עיר" placeholder="שם העיר" maxlength="60" autocomplete="off"><button type="button" class="btn" data-act="city-find">חיפוש</button></div>
  <div class="days" id="cityres" role="status"></div>`
async function searchCity() {
  const box = $('#cityres'), text = $('#cityq').value.trim(), mine = ++searches
  if (!text) return
  box.textContent = 'מחפש…'
  let html
  try {
    const list = await findCities(text)
    if (mine !== searches || !dlg.contains(box)) return
    cities = list
    html = list.length ? list.map((c, i) => `<button type="button" class="btn" data-act="city-pick" data-id="${i}">${esc(c.name)} <small class="muted">${esc(c.where)}</small></button>`).join('')
      : 'לא נמצאה עיר בשם הזה. אפשר לנסות איות אחר, שם באנגלית או עיר סמוכה.'
  } catch {
    if (mine !== searches || !dlg.contains(box)) return
    html = 'החיפוש לא הצליח. כדאי לבדוק את החיבור לאינטרנט ולנסות שוב.'
  }
  box.innerHTML = html
}
function pickCity(i) {
  const { where, ...city } = cities[i]
  searches++
  $('#cityname').textContent = city.name; $('#cityq').value = ''; $('#cityres').textContent = ''
  onCity(city)
}
dlg.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'cityq') { e.preventDefault(); searchCity() } })

// ---------- calendar in settings ----------
function calendarBox() {
  const d = calData()
  if (!calendar().url) return ''
  if (!d) return `<p class="muted">${calFailed ? 'אין תשובה מהיומן. כדאי לבדוק שהכתובת מלאה, ושב־Who has access נבחר Anyone.' : 'טוען את היומן…'}</p>`
  return `<p class="muted">${calFailed ? 'אין חיבור ליומן כרגע. ' : ''}עודכן ב־${hm(new Date(d.fetched))}, ${d.events.length} אירועים בשבועות הקרובים.</p>
  ${d.missing.length ? `<p>לא נמצאו ב־Google יומנים בשם: ${d.missing.map(esc).join(', ')}</p>` : ''}
  ${d.calendars.map((name, i) => { const owner = calendarOwner(name, state.people, calendar().owners); return `<div class="row cal"><label>של מי היומן ״${esc(name)}״<select data-cal="${i}">${[{ ...FAMILY, name: 'כל המשפחה' }, ...state.people].map(p => `<option value="${p.id}" ${p.id === owner ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label></div>` }).join('')}`
}
function showCalendarBox() {
  const box = $('#calbox')
  if (box && !box.contains(document.activeElement)) box.innerHTML = calendarBox()
}
function setCalendarUrl(url) {
  const ok = !url || calendarUrl(url)
  $('#calmsg').textContent = ok ? '' : 'זו לא כתובת של הסקריפט. היא מתחילה ב־https://script.google.com ומסתיימת ב־/exec.'
  if (!ok) return
  state.calendar = { ...calendar(), url }; calFailed = false
  if (!url) { cal = null; localStorage.removeItem('calendar') }
  save(); showCalendarBox(); loadCalendar()
}

// ---------- first run ----------
function welcomeDialog() {
  let city = ownCity()
  const again = !!load('dashboard', null)   // opened from the sample board, not on first run
  const sampleName = p => /^(ילד\/ה|הורה) \d$/.test(p.name)
  const row = (kid, p) => `<div class="person" ${p ? `data-id="${p.id}"` : ''}><input class="name" aria-label="שם" placeholder="שם" maxlength="30" value="${p && !sampleName(p) ? esc(p.name) : ''}"><label class="chip"><input type="checkbox" ${kid ? 'checked' : ''}>ילד/ה</label></div>`
  const rows = again ? state.people.map(p => row(p.kid, p)) : [row(true), row(true), row(false), row(false)]
  open(`<form><h2>ברוכים הבאים ללוח המשפחתי</h2>
  <p>כמה פרטים והלוח מוכן. אפשר לשנות הכול אחר כך בהגדרות. הפרטים נשמרים רק במכשיר הזה.</p>
  <h3>מי במשפחה?</h3><p class="muted">מסמנים ״ילד/ה״ למי שיש מערכת שעות. שורות ריקות לא ייכנסו ללוח.</p>
  <div id="rows">${rows.join('')}</div><button type="button" class="btn" id="more">עוד שורה</button>
  <h3>עיר, למזג האוויר</h3>${cityField(city)}
  <h3>תחנות אוטובוס</h3><p class="muted">מספר התחנה מופיע על השלט בתחנה. אפשר להשאיר ריק.</p>
  ${state.stops.map((s, i) => `<div class="row stop2"><label>מספר תחנה<input name="code" inputmode="numeric" pattern="[0-9]*" title="ספרות בלבד" value="${esc(s.code)}"></label><label>שם על הלוח<input name="label" maxlength="40" placeholder="תחנה ${i + 1}" value="${s.label === `תחנה ${i + 1}` ? '' : esc(s.label)}"></label></div>`).join('')}
  ${again ? '<p class="muted">בלחיצה על ״התחלה״ השיעורים והמשימות של הדוגמה יימחקו.</p>' : ''}
  <p id="msg" role="alert"></p>
  <div class="bar"><button class="btn main">התחלה</button>${again ? '<button type="button" class="btn" data-act="close">ביטול</button>' : '<button type="button" class="btn" data-act="sample">הצצה בלוח לדוגמה</button>'}<button type="button" class="btn" data-act="import">טעינת קובץ גיבוי</button></div></form>`)
  onCity = c => { city = c }
  $('#more').onclick = () => { $('#rows').insertAdjacentHTML('beforeend', row(false)); $('#rows').lastElementChild.querySelector('.name').focus() }
  dlg.querySelector('form').onsubmit = e => {
    e.preventDefault()
    if ($('#cityq').value.trim()) { $('#msg').textContent = 'צריך לבחור עיר מתוצאות החיפוש, או למחוק את מה שהוקלד.'; return searchCity() }
    const people = []
    for (const el of $('#rows').children) {
      const name = el.querySelector('.name').value.trim(), kid = el.querySelector('[type=checkbox]').checked
      if (!name) continue
      const old = state.people.find(p => p.id === el.dataset.id)
      people.push(old ? setKid({ ...withoutLessons(old), name }, kid) : newPerson(people, name, kid))
    }
    if (!people.length) { $('#msg').textContent = 'צריך להזין לפחות שם אחד.'; return }
    const f = new FormData(e.target), codes = f.getAll('code'), labels = f.getAll('label')
    const stops = state.stops.map((s, i) => ({ ...s, code: codes[i].trim(), label: labels[i].trim() || `תחנה ${i + 1}` }))
    state = { ...initial(false), view: state.view, people, stops, calendar: state.calendar }
    dlg.close(); setCity(city); loadBuses()
  }
}

function settingsDialog(kidId) {
  const kids = state.people.filter(p => p.kid), kid = kids.find(k => k.id === kidId) || kids[0], end = state.people.length - 1
  open(`<h2>הגדרות</h2>
  <h3>בני המשפחה</h3>${state.people.map((p, i) => `<div class="person"><input type="color" aria-label="צבע, ${esc(p.name)}" data-set="color" data-id="${p.id}" value="${esc(p.color)}"><input class="name" aria-label="שם" maxlength="30" data-set="name" data-id="${p.id}" value="${esc(p.name)}"><label class="chip"><input type="checkbox" data-act="role" data-id="${p.id}" ${p.kid ? 'checked' : ''}>ילד/ה</label><span class="moves"><button class="btn" data-act="up" data-id="${p.id}" aria-label="העברה למעלה, ${esc(p.name)}" ${i === 0 ? 'disabled' : ''}>↑</button><button class="btn" data-act="down" data-id="${p.id}" aria-label="העברה למטה, ${esc(p.name)}" ${i === end ? 'disabled' : ''}>↓</button><button class="btn warn" data-act="remove" data-id="${p.id}" aria-label="הסרה, ${esc(p.name)}">הסרה</button></span></div>`).join('')}
  <p class="muted">לילדים יש מערכת שעות. ביטול הסימון לא מוחק אותה.</p>
  <div class="bar"><button class="btn" data-act="new-kid">הוספת ילד/ה</button><button class="btn" data-act="new-adult">הוספת מבוגר</button></div>
  <h3>עיר, למזג האוויר</h3>${cityField(state.city)}
  <h3>תחנות אוטובוס</h3>${state.stops.map((s, i) => `<div class="row stops">
    <label>שם על הלוח<input data-stop="${i}" data-k="label" value="${esc(s.label)}"></label>
    <label>מספר תחנה<input inputmode="numeric" data-stop="${i}" data-k="code" value="${esc(s.code)}"></label>
    <label>רק הקווים (ריק: כולם)<input data-stop="${i}" data-k="lines" placeholder="1, 25" value="${esc(s.lines)}"></label>
    <label>דקות הליכה<input type="number" min="0" max="60" data-stop="${i}" data-k="walk" value="${s.walk}"></label></div>`).join('')}
  <h3>יומן Google</h3><p class="muted">חוגים, תורים ואירועים מהיומן יופיעו ליד השיעורים. <a href="calendar.html" target="_blank" rel="noopener">איך מחברים (כדאי במחשב)</a></p>
  <label>כתובת הסקריפט<input id="calurl" type="url" dir="ltr" autocomplete="off" placeholder="https://script.google.com/macros/s/…/exec" value="${esc(calendar().url)}"></label>
  <p id="calmsg" role="alert"></p><div id="calbox">${calendarBox()}</div>
  <h3>מערכת שעות שבועית</h3>${kid ? `<div class="days">${kids.map(k => `<button class="btn ${k === kid ? 'main' : ''}" data-act="kid" data-id="${k.id}">${esc(k.name)}</button>`).join('')}</div>
  <div class="scroll"><table><thead><tr><th>התחלה</th><th>סיום</th>${DAYS.slice(0, 6).map(d => `<th>${d}</th>`).join('')}</tr></thead><tbody>
  ${kid.bells.map((b, r) => `<tr>${[0, 1].map(e => `<td><input type="time" aria-label="${e ? 'סיום' : 'התחלה'} שיעור ${r + 1}" data-bell="${r}" data-e="${e}" value="${esc(b[e])}"></td>`).join('')}${DAYS.slice(0, 6).map((d, i) => `<td><input aria-label="יום ${d} שיעור ${r + 1}" data-day="${i}" data-r="${r}" value="${esc(kid.week[i][r])}"></td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '<p class="muted">מערכת השעות תופיע כאן אחרי שיסומנו ילדים ברשימת בני המשפחה.</p>'}
  <h3>גיבוי</h3><p class="muted">הכול נשמר רק במכשיר הזה. אפשר להקליד את המערכת במחשב, לשמור קובץ ולטעון אותו בטאבלט.</p>
  <div class="bar"><button class="btn" data-act="export">שמירת קובץ גיבוי</button><button class="btn" data-act="import">טעינת קובץ גיבוי</button><button class="btn main" data-act="close">סיום</button></div><p id="msg" role="status"></p>`, true)
  dlg.dataset.kid = kid ? kid.id : ''
  onCity = setCity
}
const focusPerson = (act, id) => { const el = dlg.querySelector(`[data-act=${act}][data-id=${id}]`); if (el) el.focus() }
function changePeople(people, kidId = dlg.dataset.kid) { state.people = people; save(); settingsDialog(kidId) }
function addPerson(kid) {
  const p = newPerson(state.people, kid ? 'ילד/ה' : 'מבוגר/ת', kid)
  changePeople([...state.people, p], kid ? p.id : undefined)
  const name = dlg.querySelector(`[data-set=name][data-id=${p.id}]`)
  name.focus(); name.select()
}
function removeDialog(p) {
  const n = state.tasks.filter(t => t.owner === p.id && (t.days.length || !t.done || t.done === dayKey(new Date()))).length
  const lessons = p.week && p.week.some(d => d.some(Boolean))
  open(`<h2>להסיר את ${esc(p.name)} מהלוח?</h2><p>${lessons ? 'מערכת השעות תימחק. ' : ''}${n ? `${n === 1 ? 'יש משימה אחת' : `יש ${n} משימות`} על השם הזה. אפשר להעביר למשימות המשפחתיות או למחוק.` : 'אין משימות על השם הזה.'} אי אפשר לבטל את ההסרה.</p>
  <div class="bar">${n ? `<button class="btn main" data-act="remove-move" data-id="${p.id}">הסרה והעברת המשימות למשפחה</button><button class="btn warn" data-act="remove-all" data-id="${p.id}">הסרה ומחיקת המשימות</button>` : `<button class="btn warn" data-act="remove-all" data-id="${p.id}">הסרה</button>`}<button class="btn" data-act="settings">ביטול</button></div>`)
}
dlg.addEventListener('change', e => {
  const el = e.target, d = el.dataset, v = el.value.trim()
  if (el.id === 'calurl') return setCalendarUrl(v)
  if (d.cal) state.calendar = { ...calendar(), owners: { ...calendar().owners, [cal.calendars[d.cal]]: v } }
  else if (d.set) { const p = state.people.find(p => p.id === d.id); p[d.set] = v || p[d.set]; const tab = dlg.querySelector(`[data-act=kid][data-id=${p.id}]`); if (tab) tab.textContent = p.name }
  else if (d.stop) { state.stops[d.stop][d.k] = d.k === 'walk' ? Math.min(60, Math.max(0, Math.round(+v) || 0)) : v; if (d.k === 'code') loadBuses() }
  else if (d.bell || d.day) {
    const kid = state.people.find(p => p.id === dlg.dataset.kid)
    if (d.bell) kid.bells[d.bell][d.e] = v
    else { const a = kid.week[d.day]; while (a.length <= +d.r) a.push(''); a[d.r] = v }
  } else return
  save()
})

function exportFile() {
  if (!window.PointerEvent) {   // iOS 12 cannot save files from a page, and would leave the app instead
    open(`<h2>גיבוי</h2><p>המכשיר הזה לא יכול לשמור קובץ. אפשר להעתיק את הטקסט ולשלוח אותו לעצמך.</p><textarea rows="12" readonly dir="ltr">${esc(JSON.stringify(state))}</textarea><div class="bar"><button class="btn main" data-act="close">סיום</button></div>`)
    return dlg.querySelector('textarea').select()
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(state, null, 1)], { type: 'application/json' }))
  a.download = `family-dashboard-${dayKey(new Date())}.json`
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4)
}
const readText = file => new Promise((ok, fail) => {
  const r = new FileReader()
  r.onload = () => ok(r.result); r.onerror = fail
  r.readAsText(file)
})
function importFile() {
  const i = document.createElement('input')
  i.type = 'file'; i.hidden = true
  dlg.appendChild(i)   // iOS opens the picker only for an input that is on the page
  i.onchange = async () => {
    try {
      const s = JSON.parse(await readText(i.files[0]))
      if (!validBackup(s)) throw 0
      state = { ...migrate(s), view: s.view || state.view }
      if (!forecastIsFor(wx, state.city)) wx = null
      save(); refresh(); settingsDialog(); $('#msg').textContent = 'הגיבוי נטען.'
    } catch { $('#msg').textContent = 'הקובץ אינו גיבוי של הלוח. הנתונים הקיימים לא השתנו.' }
  }
  i.click()
}

for (const type of ['touchstart', 'mousedown', 'keydown']) document.addEventListener(type, () => { lastTouch = Date.now() }, { capture: true, passive: true })
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]')
  if (!el) return
  const id = el.dataset.id
  switch (el.dataset.act) {
    case 'settings': return settingsDialog()
    case 'kid': return settingsDialog(id)
    case 'close': return dlg.close()
    case 'add': return taskDialog({ owner: id, text: '', days: [], done: '' })
    case 'edit': return taskDialog(state.tasks.find(t => t.id === id))
    case 'day': return dayDialog(state.people.find(p => p.id === id), el.dataset.key)
    case 'view': state.view = state.view === 'overview' ? 'columns' : 'overview'; selected = null; return save()
    case 'person': selected = selected === id ? null : id; weekOffset = 0; return render()
    case 'week': weekOffset = +id; return render()
    case 'tick': { const t = state.tasks.find(t => t.id === id), k = dayKey(new Date()); t.done = t.done === k ? '' : k; return save() }
    case 'export': return exportFile()
    case 'import': return importFile()
    case 'city-find': return searchCity()
    case 'city-pick': return pickCity(+id)
    case 'new-kid': return addPerson(true)
    case 'new-adult': return addPerson(false)
    case 'role': changePeople(state.people.map(p => p.id === id ? setKid(p, el.checked) : p), el.checked ? id : undefined); return focusPerson('role', id)
    case 'up': changePeople(movePerson(state.people, id, -1)); return focusPerson('up', id)
    case 'down': changePeople(movePerson(state.people, id, 1)); return focusPerson('down', id)
    case 'remove': return removeDialog(state.people.find(p => p.id === id))
    case 'remove-move': case 'remove-all':
      state = removePerson(state, id, el.dataset.act === 'remove-move' ? 'family' : undefined)
      save(); return settingsDialog()
    case 'sample': state = { ...initial(true), view: state.view }; dlg.close(); return save()
    case 'clear':
      if (!ownCity()) return welcomeDialog()
      open(`<h2>לנקות את נתוני הדוגמה?</h2><p>השיעורים והמשימות יימחקו. השמות, הצבעים, העיר והתחנות יישארו.</p><div class="bar"><button class="btn main" data-act="clear-yes">ניקוי</button><button class="btn" data-act="close">ביטול</button></div>`)
      return
    case 'clear-yes': {
      state = { ...state, sample: false, tasks: [], people: state.people.map(withoutLessons) }
      dlg.close(); return save()
    }
  }
})

// ---------- keep running all day ----------
let lock
async function stayAwake() { try { if (navigator.wakeLock && (!lock || lock.released)) lock = await navigator.wakeLock.request('screen') } catch { /* unsupported, or battery saver */ } }
function refresh() { loadWeather(); loadBuses(); loadCalendar() }
document.addEventListener('visibilitychange', () => { if (!document.hidden) { stayAwake(); refresh() } })
window.addEventListener('online', refresh)
render(); refresh(); stayAwake()
if (!saved) welcomeDialog()
setInterval(render, 5000)
setInterval(refresh, 10 * 60000)
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js')
