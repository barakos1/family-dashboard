import test from 'node:test'
import assert from 'node:assert/strict'
import { tasksFor, lessonsFor, lessonState, destination, toRides, upcoming } from './docs/logic.js'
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
  assert.equal(destination("ת. רכבת קרית אריה-פתח תקווה<->תחנה מרכזית כפ''ס/הורדה-כפר סבא-2#"), 'כפר סבא')
  assert.equal(destination("בן ציון גליס-פתח תקווה<->ת. רק''ל בלינסון/קניון אבנת-פתח תקווה-20"), 'ת. רק״ל בלינסון')
})
test('rides: dedupe, line filter, walking time', () => {
  const row = (id, line, m) => ({ gtfs_ride_id: id, gtfs_route__route_short_name: line, gtfs_route__route_long_name: '', arrival_time: new Date(+tue + m * 6e4).toISOString() })
  const rides = toRides([row(2, '561', 9), row(1, '5', 3), row(1, '5', 3)])
  assert.deepEqual(rides.map(r => r.line), ['5', '561'])
  assert.deepEqual(upcoming(rides, { lines: '', walk: 5 }, +tue).map(r => r.line), ['561'])
  assert.deepEqual(upcoming(rides, { lines: '5, 62', walk: 0 }, +tue).map(r => r.line), ['5'])
})
