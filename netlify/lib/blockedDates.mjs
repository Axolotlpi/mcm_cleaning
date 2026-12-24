import { createHash } from 'node:crypto';
import ICAL from 'ical.js';

const HORIZON_DAYS = 365;
const MAX_ITERATIONS = 20000;

const toIsoDate = (time) =>
  [String(time.year).padStart(4, '0'), String(time.month).padStart(2, '0'), String(time.day).padStart(2, '0')].join('-');

const addDays = (isoDate, days) => {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

const isCancelled = (event) =>
  String(event.component.getFirstPropertyValue('status') || '').toUpperCase() === 'CANCELLED';

function toEntry(event, start, end, occurrenceId) {
  const startDate = toIsoDate(start);
  // iCalendar all-day DTEND is exclusive; Sanity's endDate is the last blocked day.
  const lastDay = addDays(toIsoDate(end), -1);
  const entry = {
    _key: createHash('sha256').update(`${event.uid}|${occurrenceId}`).digest('hex').slice(0, 16),
    startDate,
    endDate: lastDay < startDate ? startDate : lastDay,
    source: 'google',
    googleEventId: event.uid,
  };
  const reason = event.summary?.trim();
  if (reason) entry.reason = reason;
  return entry;
}

/**
 * Convert an iCalendar feed into blockedDates entries.
 * Only all-day events count; timed appointments are ignored. Recurring events
 * are expanded. Events ending before `today` or starting after the horizon are dropped.
 */
export function parseBlockedDates(icsText, today) {
  if (!/^\uFEFF?BEGIN:VCALENDAR/.test(icsText) || !/END:VCALENDAR\s*$/.test(icsText)) {
    throw new Error('Calendar feed is not a complete iCalendar document');
  }
  const calendar = new ICAL.Component(ICAL.parse(icsText));
  const horizon = addDays(today, HORIZON_DAYS);
  const entries = [];
  const add = (event, start, end, occurrenceId) => {
    if (!start?.isDate || isCancelled(event)) return;
    const entry = toEntry(event, start, end, occurrenceId);
    if (entry.endDate >= today && entry.startDate <= horizon) entries.push(entry);
  };

  const events = calendar.getAllSubcomponents('vevent').map((component) => new ICAL.Event(component));
  const masterIds = new Set(events.filter((e) => !e.isRecurrenceException()).map((e) => e.uid));

  for (const event of events) {
    if (event.isRecurrenceException()) {
      // Overrides are applied through their master event, when the feed has one.
      if (!masterIds.has(event.uid)) add(event, event.startDate, event.endDate, event.recurrenceId.toString());
      continue;
    }
    if (!event.startDate?.isDate || isCancelled(event)) continue;
    if (!event.isRecurring()) {
      add(event, event.startDate, event.endDate, 'single');
      continue;
    }
    const iterator = event.iterator();
    for (let i = 0; ; i++) {
      if (i >= MAX_ITERATIONS) throw new Error('Recurring calendar event has too many occurrences');
      const next = iterator.next();
      if (!next || toIsoDate(next) > horizon) break;
      const { item, startDate, endDate } = event.getOccurrenceDetails(next);
      add(item, startDate, endDate, toIsoDate(next));
    }
  }

  return entries.sort((a, b) => a.startDate.localeCompare(b.startDate) || a._key.localeCompare(b._key));
}

/** Replace google-sourced entries; everything else (manual or untagged) is kept as is. */
export function mergeBlockedDates(current, googleEntries) {
  return [...(current || []).filter((entry) => entry.source !== 'google'), ...googleEntries];
}
