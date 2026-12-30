import { dayKey, hm, tasksFor, lessonsFor, lessonState, toRides, upcoming, hebrewDate, hebrewNow, weekOf, schoolStatus } from './logic.js'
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
let state = load('dashboard', null) || initial(true)
let busCache = load('buses', {})
let wx = load('weather', null)
let selected = null, weekOffset = 0, lastTouch = Date.now()   // overview display: whose week is open
let busFailed = {}, wxFailed = false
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
  try {
    const j = await getJSON('https://api.open-meteo.com/v1/forecast?latitude=32.09&longitude=34.89&current=temperature_2m,weather_code&hourly=temperature_2m,weather_code,precipitation_probability&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code,sunset&timezone=Asia%2FJerusalem&forecast_days=7')
    wx = { ...j, fetched: Date.now() }; wxFailed = false; store('weather', wx)
  } catch { wxFailed = true }
  render()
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
const nowView = now => `<div><div class="clock">${hm(now)}</div><div class="date">יום ${DAYS[now.getDay()]}, ${now.toLocaleDateString('he-IL', { day: 'numeric', month: 'long' })}</div><div class="hdate">${hebrewNow(now, sunsetOn(now))}</div></div>
  <div class="bar"><button class="btn" data-act="view" aria-label="החלפת תצוגה">תצוגה</button><button class="btn" data-act="settings">הגדרות</button>${state.sample ? '<button class="btn" data-act="clear">ניקוי הדוגמה</button>' : ''}</div>`

function weatherView(now, big) {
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
function agendaView(kid, now) {
  const { lessons, note } = lessonsFor(kid, now), t = hm(now)
  return `<button class="agenda" data-act="day" data-id="${kid.id}" aria-label="שינוי מערכת ליום מסוים, ${esc(kid.name)}">
    ${lessons.map(l => `<span class="les ${lessonState(l, t)}"><time>${esc(l.start)}</time><span>${esc(l.name)}</span></span>`).join('') || '<span class="muted">אין לימודים היום</span>'}
    ${note ? `<span class="note">${esc(note)}</span>` : ''}</button>`
}
const taskItems = tasks => tasks.map(t => `<li class="${t.isDone ? 'done' : ''}"><input type="checkbox" data-act="tick" data-id="${esc(t.id)}" aria-label="${esc(t.text)}" ${t.isDone ? 'checked' : ''}><button data-act="edit" data-id="${esc(t.id)}">${esc(t.text)}</button></li>`).join('')
function card(p, now) {
  const tasks = tasksFor(state.tasks, p.id, now)
  return `<section class="card" style="--c:${esc(p.color)}"><header><h2>${esc(p.name)}</h2><button data-act="add" data-id="${p.id}" aria-label="הוספת משימה, ${esc(p.name)}">+</button></header>
  <div class="body">${p.kid ? agendaView(p, now) : ''}<ul class="tasks">${taskItems(tasks) || (p.kid ? '' : '<li class="muted">אין משימות להיום</li>')}</ul></div></section>`
}
// ---------- overview display ----------
const everyone = () => [...state.people, { ...FAMILY, name: 'משפחה' }]
function tile(p, now) {
  const open = tasksFor(state.tasks, p.id, now).filter(t => !t.isDone).length
  let school = ''
  if (p.kid) {
    const s = schoolStatus(p, now), note = lessonsFor(p, now).note
    const text = { cur: () => `עכשיו: ${s.lesson.name}`, next: () => `${s.lesson.start} ${s.lesson.name}`, over: () => 'סיום לימודים', none: () => 'אין לימודים היום' }[s.state]()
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
      const { lessons, note } = lessonsFor(p, date)
      school = `<button class="agenda" data-act="day" data-id="${p.id}" data-key="${key}" aria-label="שינוי ליום ${DAYS[i]}">${note ? `<span class="note">${esc(note)}</span>` : ''}${lessons.map(l => `<span class="les ${isToday ? lessonState(l, t) : ''}"><time>${esc(l.start)}</time><span>${esc(l.name)}</span></span>`).join('') || '<span class="muted">אין לימודים</span>'}</button>`
    }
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
  put('#now', nowView(now))
  const overview = state.view === 'overview'
  if (selected && !dlg.open && Date.now() - lastTouch > 3 * 60000) selected = null   // left open: go back to the overview
  const person = overview && everyone().find(p => p.id === selected)
  const big = overview && !person
  $('#board').className = overview ? (person ? 'overview open' : 'overview') : ''
  put('#weather', weatherView(now, big))
  put('#buses', state.stops.map(s => busView(s, now, big ? 5 : 4)).join(''))
  $('#week').style.setProperty('--c', person ? person.color : '')
  put('#week', person ? weekView(person, now) : '')
  put('#tiles', overview ? everyone().map(p => tile(p, now)).join('') : '')
  put('#kids', overview ? '' : state.people.filter(p => p.kid).map(p => card(p, now)).join(''))
  put('#adults', overview ? '' : [FAMILY, ...state.people.filter(p => !p.kid)].map(p => card(p, now)).join(''))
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
  <p>שיעורים ביום ${DAYS[date.getDay()]}</p>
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

function settingsDialog(kidId = state.people.find(p => p.kid).id) {
  const kids = state.people.filter(p => p.kid), kid = kids.find(k => k.id === kidId)
  open(`<h2>הגדרות</h2>
  <h3>בני המשפחה</h3><div class="row people">${state.people.map(p => `<label><input type="color" aria-label="צבע, ${esc(p.name)}" data-set="color" data-id="${p.id}" value="${esc(p.color)}"><input aria-label="שם" data-set="name" data-id="${p.id}" value="${esc(p.name)}"></label>`).join('')}</div>
  <h3>תחנות אוטובוס</h3>${state.stops.map((s, i) => `<div class="row stops">
    <label>שם על הלוח<input data-stop="${i}" data-k="label" value="${esc(s.label)}"></label>
    <label>מספר תחנה<input inputmode="numeric" data-stop="${i}" data-k="code" value="${esc(s.code)}"></label>
    <label>רק הקווים (ריק: כולם)<input data-stop="${i}" data-k="lines" placeholder="1, 25" value="${esc(s.lines)}"></label>
    <label>דקות הליכה<input type="number" min="0" max="60" data-stop="${i}" data-k="walk" value="${s.walk}"></label></div>`).join('')}
  <h3>מערכת שעות שבועית</h3><div class="days">${kids.map(k => `<button class="btn ${k === kid ? 'main' : ''}" data-act="kid" data-id="${k.id}">${esc(k.name)}</button>`).join('')}</div>
  <div class="scroll"><table><thead><tr><th>התחלה</th><th>סיום</th>${DAYS.slice(0, 6).map(d => `<th>${d}</th>`).join('')}</tr></thead><tbody>
  ${kid.bells.map((b, r) => `<tr>${[0, 1].map(e => `<td><input type="time" aria-label="${e ? 'סיום' : 'התחלה'} שיעור ${r + 1}" data-bell="${r}" data-e="${e}" value="${esc(b[e])}"></td>`).join('')}${DAYS.slice(0, 6).map((d, i) => `<td><input aria-label="יום ${d} שיעור ${r + 1}" data-day="${i}" data-r="${r}" value="${esc(kid.week[i][r])}"></td>`).join('')}</tr>`).join('')}</tbody></table></div>
  <h3>גיבוי</h3><p class="muted">הכול נשמר רק במכשיר הזה. אפשר להקליד את המערכת במחשב, לשמור קובץ ולטעון אותו בטאבלט.</p>
  <div class="bar"><button class="btn" data-act="export">שמירת קובץ גיבוי</button><button class="btn" data-act="import">טעינת קובץ גיבוי</button><button class="btn main" data-act="close">סיום</button></div><p id="msg" role="status"></p>`, true)
  dlg.dataset.kid = kidId
}
dlg.addEventListener('change', e => {
  const el = e.target, d = el.dataset, v = el.value.trim()
  if (d.set) { const p = state.people.find(p => p.id === d.id); p[d.set] = v || p[d.set] }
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
function validBackup(s) {
  return s && s.version === 1 && Array.isArray(s.tasks) && Array.isArray(s.stops) && Array.isArray(s.people)
    && s.people.some(p => p.kid)
    && s.people.every(p => /^\w+$/.test(p.id) && (!p.kid || (Array.isArray(p.bells) && p.week && p.week.length === 7 && p.special)))
    && s.tasks.every(t => Array.isArray(t.days)) && s.stops.every(x => typeof x.lines === 'string' && Number.isFinite(x.walk))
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
      state = { ...s, view: s.view || state.view }; save(); loadBuses(); settingsDialog(); $('#msg').textContent = 'הגיבוי נטען.'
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
    case 'clear':
      open(`<h2>לנקות את נתוני הדוגמה?</h2><p>השיעורים והמשימות יימחקו. השמות, הצבעים והתחנות יישארו.</p><div class="bar"><button class="btn main" data-act="clear-yes">ניקוי</button><button class="btn" data-act="close">ביטול</button></div>`)
      return
    case 'clear-yes': {
      const blank = initial(false)
      state = { ...blank, view: state.view, stops: state.stops, people: blank.people.map(p => { const o = state.people.find(x => x.id === p.id); return { ...p, name: o.name, color: o.color, ...(p.kid && { bells: o.bells }) } }) }
      dlg.close(); return save()
    }
  }
})

// ---------- keep running all day ----------
let lock
async function stayAwake() { try { if (navigator.wakeLock && (!lock || lock.released)) lock = await navigator.wakeLock.request('screen') } catch { /* unsupported, or battery saver */ } }
function refresh() { loadWeather(); loadBuses() }
document.addEventListener('visibilitychange', () => { if (!document.hidden) { stayAwake(); refresh() } })
window.addEventListener('online', refresh)
render(); refresh(); stayAwake()
setInterval(render, 5000)
setInterval(refresh, 10 * 60000)
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js')
