import test from 'node:test'
import assert from 'node:assert/strict'
import { tasksFor, lessonsFor, lessonState, destination, toRides, upcoming, gematria, hebrewDate, hebrewNow, weekOf, schoolStatus, dayKey,
  setKid, newPerson, withoutLessons, movePerson, removePerson, migrate, forecastIsFor, validBackup, spellings, toCities, cityFromStops, boardLayout } from './docs/logic.js'
import { initial } from './docs/sample.js'
const tue = new Date(2026, 11, 29, 8, 10), wed = new Date(2026, 11, 30, 8, 10)
const t = (days, done) => [{ id: 'a', owner: 'x', text: '', days, done }]
test('one-off task carries over until done, then disappears next day', () => {
  assert.equal(tasksFor(t([], ''), 'x', wed).length, 1)
  assert.equal(tasksFor(t([], '2026-12-29'), 'x', tue)[0].isDone, true)
  assert.equal(tasksFor(t([], '2026-12-29'), 'x', wed).length, 0)
})
test('repeating task shows on its days and resets', () => {
  assert.equal(tasksFor(t([2, 3], '2026-12-29'), 'x', wed)[0].isDone, false)
  assert.equal(tasksFor(t([2], ''), 'x', wed).length, 0)
})
const kid = { bells: [['08:00', '08:45'], ['08:50', '09:35']], week: [[], [], ['א', 'ב'], ['ג']], special: { '2026-12-29': { note: 'n' }, '2026-12-30': { note: '', lessons: ['', ''] } } }
test('special day: note keeps regular lessons, empty lessons mean no school', () => {
  assert.equal(lessonsFor(kid, tue).lessons.length, 2)
  assert.equal(lessonsFor(kid, wed).lessons.length, 0)
})
test('lesson state boundaries', () => {
  const l = { start: '08:00', end: '08:45' }
  assert.deepEqual(['07:59', '08:00', '08:44', '08:45'].map(x => lessonState(l, x)), ['', 'cur', 'cur', 'past'])
})
test('destinations', () => {
  assert.equal(destination("ת. רכבת קרית אריה-פתח תקווה<->תחנה מרכזית כפ''ס/הורדה-כפר סבא-2#", 'פתח תקווה'), 'כפר סבא')
  assert.equal(destination("בן ציון גליס-פתח תקווה<->ת. רק''ל בלינסון/קניון אבנת-פתח תקווה-20", 'פתח תקווה'), 'ת. רק״ל בלינסון')
  // the same rides seen from a stop in another town, or when the stop's town is unknown
  assert.equal(destination("ת. רכבת קרית אריה-פתח תקווה<->תחנה מרכזית כפ''ס/הורדה-כפר סבא-2#", 'כפר סבא'), 'תחנה מרכזית כפ״ס')
  assert.equal(destination("בן ציון גליס-פתח תקווה<->ת. רק''ל בלינסון/קניון אבנת-פתח תקווה-20", 'כפר סבא'), 'פתח תקווה')
  assert.equal(destination('א-חיפה<->ב/ג-חיפה-1#', null), 'חיפה')
  assert.equal(toRides([{ gtfs_ride_id: 1, gtfs_stop__city: 'חיפה', gtfs_route__route_long_name: 'א-עכו<->ב/ג-חיפה-1#', arrival_time: tue.toISOString() }])[0].to, 'ב')
})
test('rides: dedupe, line filter, walking time', () => {
  const row = (id, line, m) => ({ gtfs_ride_id: id, gtfs_route__route_short_name: line, gtfs_route__route_long_name: '', arrival_time: new Date(+tue + m * 6e4).toISOString() })
  const rides = toRides([row(2, '561', 9), row(1, '5', 3), row(1, '5', 3)])
  assert.deepEqual(rides.map(r => r.line), ['5', '561'])
  assert.deepEqual(upcoming(rides, { lines: '', walk: 5 }, +tue).map(r => r.line), ['561'])
  assert.deepEqual(upcoming(rides, { lines: '5, 62', walk: 0 }, +tue).map(r => r.line), ['5'])
})
test('gematria', () => {
  assert.deepEqual([1, 10, 15, 16, 20, 29, 30, 787, 800].map(gematria), ['א׳', 'י׳', 'ט״ו', 'ט״ז', 'כ׳', 'כ״ט', 'ל׳', 'תשפ״ז', 'ת״ת'])
})
test('hebrew dates against known holidays', () => {
  assert.equal(hebrewDate(new Date(2026, 8, 12, 12)).full, 'א׳ בתשרי תשפ״ז') // Rosh Hashana
  assert.equal(hebrewDate(new Date(2027, 3, 22, 12)).full, 'ט״ו בניסן תשפ״ז') // Passover
  assert.equal(hebrewDate(new Date(2027, 2, 23, 12)).short, 'י״ד אדר ב׳') // Purim, leap year
})
test('hebrew date moves on at sunset', () => {
  const eve = new Date(2026, 8, 11, 18, 0)
  assert.equal(hebrewNow(eve, '18:49'), 'כ״ט באלול תשפ״ו')
  assert.equal(hebrewNow(eve, '17:59'), 'אור לא׳ בתשרי תשפ״ז')
  assert.equal(hebrewNow(eve, undefined), 'כ״ט באלול תשפ״ו')
})
test('week runs Sunday to Saturday across a year end', () => {
  assert.deepEqual([weekOf(tue)[0], weekOf(tue)[6], weekOf(tue, 1)[0]].map(dayKey), ['2026-12-27', '2027-01-02', '2027-01-03'])
})
test('school status', () => {
  const at = (h, m) => schoolStatus(kid, new Date(2026, 11, 29, h, m))
  assert.equal(at(7, 0).lesson.name, 'א'); assert.equal(at(8, 10).state, 'cur')
  assert.equal(at(8, 47).lesson.name, 'ב'); assert.equal(at(9, 35).state, 'over')
  assert.equal(schoolStatus(kid, wed).state, 'none')
})

const oldState = () => { const { city, ...s } = initial(true); return s }
test('migration: a state saved without a city keeps Petah Tikva, new users have none', () => {
  const old = oldState(), now = migrate(old)
  assert.deepEqual([now.city.lat, now.city.lon, now.city.tz], [32.09, 34.89, 'Asia/Jerusalem'])
  const { city, ...rest } = now
  assert.deepEqual(rest, old)
  assert.equal(migrate(initial(false)).city, null)
  assert.equal(migrate({ ...old, city: { name: 'חיפה' } }).city.name, 'חיפה')
  assert.equal(migrate(JSON.parse(JSON.stringify(initial(false)))).city, null)
})
test('a cached forecast is used only for its own city', () => {
  const old = migrate(oldState()).city, haifa = { lat: 32.8, lon: 35 }
  assert.equal(forecastIsFor({}, old), true) // cached by the old version
  assert.equal(forecastIsFor({}, haifa), false)
  assert.equal(forecastIsFor({ place: '32.8,35' }, haifa), true)
  assert.equal(forecastIsFor({ place: '32.8,35' }, null), false)
  assert.equal(forecastIsFor(null, haifa), false)
})
test('backups: old, new and childless ones load, broken ones do not', () => {
  assert.equal(validBackup(oldState()), true)
  assert.equal(validBackup(initial(true)), true)
  assert.equal(validBackup(initial(false)), true)
  assert.equal(validBackup({ ...initial(false), people: [newPerson([], 'א', false)] }), true)
  assert.equal(validBackup({ ...initial(false), people: [{ id: 'a', kid: true }] }), false)
  assert.equal(validBackup({ ...initial(false), people: [{ id: '"><b>', kid: false }] }), false)
  assert.equal(validBackup({ ...initial(false), city: { name: 'א', lat: '1', lon: 2, tz: '' } }), false)
  assert.equal(validBackup({ ...initial(false), version: 2 }), false)
  assert.equal(validBackup(null), false)
})
test('people: ids stay unique, colors differ, timetable survives a change of role', () => {
  let people = initial(false).people
  for (let i = 0; i < 4; i++) people = [...people, newPerson(people, 'x', i % 2 === 0)]
  people = [...people.slice(1), newPerson(people.slice(1), 'y', true)]
  assert.equal(new Set(people.map(p => p.id)).size, people.length)
  assert.equal(new Set(people.map(p => p.color)).size, people.length)
  const child = initial(true).people[0]
  assert.equal(setKid(child, false).kid, false)
  assert.deepEqual(setKid(setKid(child, false), true), child)
  assert.deepEqual(withoutLessons(child).week.flat(), [])
  assert.deepEqual(withoutLessons(child).bells, child.bells)
})
test('people: reorder stops at the ends', () => {
  const people = [{ id: 'a' }, { id: 'b' }, { id: 'c' }], ids = (id, step) => movePerson(people, id, step).map(p => p.id).join('')
  assert.deepEqual([ids('a', 1), ids('c', -1), ids('a', -1), ids('c', 1), ids('z', 1)], ['bac', 'acb', 'abc', 'abc', 'abc'])
})
test('removing a person moves or deletes only their tasks', () => {
  const s = initial(true), n = s.tasks.length
  const moved = removePerson(s, 'k1', 'family'), gone = removePerson(s, 'k1')
  assert.equal(moved.people.some(p => p.id === 'k1'), false)
  assert.equal(moved.tasks.length, n); assert.equal(moved.tasks.find(t => t.id === 't3').owner, 'family')
  assert.equal(gone.tasks.length, n - 1); assert.equal(gone.tasks.some(t => t.owner === 'k1'), false)
  assert.equal(s.people.length, 5)
})
test('city search', () => {
  assert.deepEqual(spellings('  חיפה '), ['חיפה'])
  assert.ok(spellings('קריית אונו').includes('קרית אונו')); assert.ok(spellings('קרית שמונה').includes('קריית שמונה'))
  assert.ok(spellings('פתח תקוה').includes('פתח תקווה')); assert.ok(spellings('מודיעין-מכבים-רעות').includes('מודיעין מכבים רעות'))
  assert.deepEqual(spellings(' '), [])
  assert.deepEqual(toCities([{ name: 'חיפה', latitude: 1, longitude: 2, country: 'ישראל' }]), [{ name: 'חיפה', lat: 1, lon: 2, tz: 'Asia/Jerusalem', where: 'ישראל' }])
  assert.deepEqual(toCities(undefined), [])
  const [c] = cityFromStops([{ city: 'אריאל', lat: 9, lon: 9 }, { city: 'אריאל', lat: 1, lon: 1 }, { city: 'אריאל', lat: 2, lon: 2 }])
  assert.deepEqual([c.name, c.lat, c.lon], ['אריאל', 2, 2]); assert.deepEqual(cityFromStops([]), [])
})
test('layout: the original family is unchanged and every size fills the board', () => {
  const l = boardLayout(3, 3)
  assert.deepEqual([l.kidSpan, l.kidCols, l.adultSpan, l.adultCols, l.adultColsTall, l.tileCols, l.tileColsTall], [3, 3, 1, 1, 3, 6, 3])
  assert.deepEqual([boardLayout(0, 2).adultSpan, boardLayout(0, 2).adultCols], [4, 2])
  for (let k = 1; k < 10; k++) for (let a = 1; a < 8; a++) { const x = boardLayout(k, a); assert.equal(x.kidSpan + x.adultSpan, 4); assert.ok(x.adultCols <= x.adultSpan) }
})
