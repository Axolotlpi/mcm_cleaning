import { test, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { inspect } from 'node:util';
import { mergeBlockedDates, parseBlockedDates } from '../netlify/lib/blockedDates.mjs';
import handler, { syncBlockedDates } from '../netlify/functions/sync-blocked-dates.mjs';
import { findBlockedRange, toDateString } from '../src/lib/dates.js';

const TODAY = '2026-12-23';
const NOW = new Date('2026-12-23T18:00:00Z');
const event = (...lines) => ['BEGIN:VEVENT', ...lines, 'END:VEVENT'].join('\r\n');
const feed = (...events) => ['BEGIN:VCALENDAR', 'VERSION:2.0', ...events, 'END:VCALENDAR', ''].join('\r\n');
const holiday = event('UID:holiday', 'DTSTART;VALUE=DATE:20261225', 'DTEND;VALUE=DATE:20261226', 'SUMMARY:Holiday');
const manual = { _key: 'm1', startDate: '2025-12-25', endDate: '2025-12-31', reason: 'Holiday' };
const ranges = (entries) => entries.map((e) => [e.startDate, e.endDate]);

function fakeClient(page) {
  const writes = [];
  return {
    writes,
    getDocument: async () => page,
    patch: (id) => ({ ifRevisionId: (rev) => ({ set: (value) => ({ commit: async () => {
      writes.push({ id, rev, value });
    } }) }) }),
  };
}
const respond = (body, status = 200) => async () => new Response(body, { status });

let logs, savedEnv;
beforeEach(() => {
  logs = []; savedEnv = { ...process.env };
  for (const m of ['log', 'error', 'warn']) mock.method(console, m, (...args) => logs.push(inspect(args)));
});
afterEach(() => {
  mock.restoreAll();
  for (const key of Object.keys(process.env)) if (!(key in savedEnv)) delete process.env[key];
  Object.assign(process.env, savedEnv);
});

test('converts exclusive all-day end dates to the last blocked day', () => {
  const vacation = event('UID:v', 'DTSTART;VALUE=DATE:20270102', 'DTEND;VALUE=DATE:20270106', 'SUMMARY:Vacation');
  const entries = parseBlockedDates(feed(vacation, holiday), TODAY);
  assert.deepEqual(ranges(entries), [['2026-12-25', '2026-12-25'], ['2027-01-02', '2027-01-05']]);
  assert.equal(entries[0].reason, 'Holiday');
  assert.equal(entries[0].source, 'google');
  assert.equal(entries[0].googleEventId, 'holiday');
});

test('ignores timed, cancelled and finished events; keeps one in progress', () => {
  assert.deepEqual(ranges(parseBlockedDates(feed(
    event('UID:t', 'DTSTART:20261228T150000Z', 'DTEND:20261228T160000Z', 'SUMMARY:Dentist'),
    event('UID:c', 'DTSTART;VALUE=DATE:20261228', 'DTEND;VALUE=DATE:20261229', 'STATUS:CANCELLED'),
    event('UID:p', 'DTSTART;VALUE=DATE:20261220', 'DTEND;VALUE=DATE:20261223'),
    event('UID:now', 'DTSTART;VALUE=DATE:20261220', 'DTEND;VALUE=DATE:20261225'),
  ), TODAY)), [['2026-12-20', '2026-12-24']]);
});

test('expands recurring events with exclusions and moved occurrences', () => {
  const entries = parseBlockedDates(feed(
    event('UID:r', 'DTSTART;VALUE=DATE:20261227', 'DTEND;VALUE=DATE:20261228',
      'RRULE:FREQ=WEEKLY;COUNT=4', 'EXDATE;VALUE=DATE:20270103', 'SUMMARY:Closed'),
    event('UID:r', 'RECURRENCE-ID;VALUE=DATE:20270110', 'DTSTART;VALUE=DATE:20270111',
      'DTEND;VALUE=DATE:20270112', 'SUMMARY:Closed Monday'),
  ), TODAY);
  assert.deepEqual(ranges(entries), [
    ['2026-12-27', '2026-12-27'], ['2027-01-11', '2027-01-11'], ['2027-01-17', '2027-01-17'],
  ]);
  assert.equal(entries[1].reason, 'Closed Monday');
  assert.equal(new Set(entries.map((e) => e._key)).size, 3);
});

test('endless recurring events stop at the horizon', () => {
  const entries = parseBlockedDates(feed(
    event('UID:e', 'DTSTART;VALUE=DATE:20200105', 'DTEND;VALUE=DATE:20200106', 'RRULE:FREQ=WEEKLY'),
  ), TODAY);
  assert.ok(entries.length >= 52 && entries.length <= 53);
});

test('merge replaces google entries and keeps manual and untagged ones', () => {
  const tagged = { ...manual, _key: 'm2', source: 'manual' };
  const stale = { _key: 'old', source: 'google', googleEventId: 'gone' };
  const fresh = { _key: 'new', source: 'google', googleEventId: 'new' };
  assert.deepEqual(mergeBlockedDates([manual, stale, tagged], [fresh]), [manual, tagged, fresh]);
});

test('writes against the revision it read, then a repeat run writes nothing', async () => {
  const page = { _id: 'contactPage', _rev: 'r1', blockedDates: [manual] };
  const client = fakeClient(page);
  const run = () => syncBlockedDates({ client, icsUrl: 'https://x.test', fetchImpl: respond(feed(holiday)), now: NOW });
  assert.equal((await run()).changed, true);
  assert.equal(client.writes[0].id, 'contactPage');
  assert.equal(client.writes[0].rev, 'r1');
  assert.deepEqual(client.writes[0].value.blockedDates[0], manual);
  // Sanity does not preserve our key order.
  page.blockedDates = client.writes[0].value.blockedDates.map((e) => Object.fromEntries(Object.entries(e).reverse()));
  assert.equal((await run()).changed, false);
  assert.equal(client.writes.length, 1);
});

test('an emptied calendar removes google entries only', async () => {
  const client = fakeClient({ _rev: 'r', blockedDates: [manual, { _key: 'g', source: 'google' }] });
  await syncBlockedDates({ client, icsUrl: 'https://x.test', fetchImpl: respond(feed()), now: NOW });
  assert.deepEqual(client.writes[0].value.blockedDates, [manual]);
});

for (const [label, fetchImpl] of [
  ['HTTP error', respond('nope', 404)],
  ['HTML page', respond('<html>Sign in</html>')],
  ['truncated feed', respond(feed(holiday).slice(0, 80))],
  ['network failure', async () => { throw new Error('secret-url'); }],
]) {
  test(`${label} never changes existing dates`, async () => {
    const client = fakeClient({ _rev: 'r', blockedDates: [{ _key: 'g', source: 'google' }] });
    await assert.rejects(
      syncBlockedDates({ client, icsUrl: 'https://x.test', fetchImpl, now: NOW }),
      (error) => !error.message.includes('secret-url'),
    );
    assert.equal(client.writes.length, 0);
  });
}

test('handler fails without configuration and never logs secrets', async () => {
  delete process.env.BLOCKED_DATES_ICS_URL;
  process.env.SANITY_AUTH_TOKEN = 'token-sentinel';
  assert.equal((await handler()).status, 500);
  process.env.BLOCKED_DATES_ICS_URL = 'https://x.test/url-sentinel';
  mock.method(globalThis, 'fetch', async () => { throw new Error('token-sentinel url-sentinel'); });
  assert.equal((await handler()).status, 500);
  assert.equal(/sentinel/.test(logs.join('')), false);
});

test('calendar matches CMS dates on the exact day', () => {
  const range = { startDate: '2026-12-25', endDate: '2026-12-26' };
  const blocked = [24, 25, 26, 27].filter((d) => findBlockedRange([range], toDateString(2026, 11, d)));
  assert.deepEqual(blocked, [25, 26]);
});
