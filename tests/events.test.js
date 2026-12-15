import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { addDays, overlaps, stamp, today, validDay, weekend } from '../js/dates.js';
import { normalize, deduplicate } from '../js/events.js';
import { filterEvents } from '../js/filters.js';
import { geography, haversine } from '../js/geo.js';
import { eachLimited, jobsFor } from '../js/sources.js';
import { cityPage } from '../js/adapters/feeds.js';
import { countyEvents, miskolcSources } from '../js/miskolc.js';
import { normalizeEvent } from '../site/lib/events.js';

const rows = JSON.parse(readFileSync(new URL('../data/municipalities.json', import.meta.url), 'utf8'));
const geo = geography(rows);
const source = { id: 'a', name: 'Test source', url: 'https://example.test/events' };
const verification = '2026-03-27T09:00:00Z';
const fixture = raw => normalize({
  title: 'Árvíztűrő koncert', start_datetime: '2026-03-28T17:00', municipality: 'Miskolc',
  venue: 'Teszt terem', ...raw
}, source, geo, verification);

test('Budapest calendar days and times cross UTC midnight and DST correctly', () => {
  assert.equal(today(new Date('2026-03-28T23:15:00Z')), '2026-03-29');
  assert.equal(stamp('2026-03-29T01:15:00Z'), '2026-03-29T03:15:00');
  assert.equal(stamp('2026-10-25T01:15:00Z'), '2026-10-25T02:15:00');
  assert.equal(addDays('2026-03-29', 1), '2026-03-30');
  assert.deepEqual(weekend('2026-03-29'), ['2026-03-28', '2026-03-29']);
  assert.deepEqual(weekend('2026-03-30'), ['2026-04-04', '2026-04-05']);
  assert.equal(validDay('2026-02-29'), false);
  assert.equal(stamp('2026-11-31T12:00+01:00'), null);
});

test('multi-day date ranges are inclusive; timed midnight ends are exclusive', () => {
  const dateOnly = fixture({ start_datetime: '2026-03-28', end_datetime: '2026-03-30' });
  assert.equal(overlaps(dateOnly, '2026-03-30'), true);
  assert.equal(overlaps(dateOnly, '2026-03-31'), false);
  const overnight = fixture({ end_datetime: '2026-03-29T00:00:00' });
  assert.equal(overlaps(overnight, '2026-03-28'), true);
  assert.equal(overlaps(overnight, '2026-03-29'), false);
});

test('missing fields stay null and unsafe source URLs are never rendered', () => {
  const event = fixture({ start_datetime: '2026-03-28', venue: undefined, ticket_url: 'javascript:alert(1)' });
  for (const field of ['venue', 'end_datetime', 'description', 'is_free', 'latitude', 'longitude', 'family_friendly', 'ticket_url', 'price']) {
    assert.equal(event[field], null, field);
  }
  assert.equal(event.start_datetime, '2026-03-28');
  assert.equal(fixture({ start_datetime: 'bad' }), null);
  assert.equal(fixture({ municipality: 'Budapest' }), null);
});

test('deduplication keeps publisher links, separate showtimes, and uncertain date-only matches', () => {
  const first = fixture({ source_url: '/listing' });
  const second = normalize({
    ...first, id: 'second', title: '  ÁRVÍZTŰRŐ koncert! ', status: 'cancelled', source_url: '/details'
  }, { ...source, id: 'b' }, geo, verification);
  const later = fixture({ start_datetime: '2026-03-28T19:00' });
  const unknownTime = fixture({ start_datetime: '2026-03-28' });
  const result = deduplicate([first, second, later, unknownTime]);
  assert.equal(result.length, 3);
  assert.equal(result[0].status, 'cancelled');
  assert.deepEqual(result[0].sources.map(x => x.url), ['https://example.test/listing', 'https://example.test/details']);
});

test('county dataset has 358 distinct points; radius and multiple-place filters intersect', () => {
  assert.equal(geo.points.size, 358);
  assert.ok(rows.every(([, lat, lon]) => lat >= 47.6 && lat <= 48.7 && lon >= 20 && lon <= 22.2));
  assert.equal(geo.exact('Lillafüred'), 'Miskolc');
  assert.equal(geo.exact('Széphalom'), 'Sátoraljaújhely');
  const dist = haversine(geo.points.get('Miskolc'), geo.points.get('Tokaj'));
  assert.ok(dist > 46 && dist < 48);
  assert.ok(Math.abs(haversine({ latitude: 0, longitude: 0 }, { latitude: 0, longitude: 1 }) - 111.195) < 0.001);
  const events = [fixture({}), fixture({ municipality: 'Felsőzsolca' }), fixture({ municipality: 'Tokaj' })];
  const base = { places: new Set(['Felsőzsolca', 'Tokaj']), categories: new Set(), reference: 'Miskolc', free: '', family: '' };
  assert.deepEqual(filterEvents(events, { ...base, radius: 10 }, geo.points, ['2026-03-28']).map(e => e.municipality), ['Felsőzsolca']);
  assert.equal(filterEvents(events, { ...base, free: 'yes' }, geo.points, ['2026-03-28']).length, 0);
});

test('date selection plans recent city queries and retains regional sources', () => {
  const planned = jobsFor(['2026-08-15'], new Set(['Tarcal']), '2026-12-15').map(x => x.source.id);
  assert.ok(planned.includes('zemplen') && planned.includes('county'));
  assert.ok(!planned.includes('miskolc') && !planned.includes('ozd'));
  assert.ok(!jobsFor(['2000-01-01'], new Set(), '2026-12-15').some(x => x.source.id === 'miskolc'));
  assert.ok(!planned.includes('cinema'));
  const [cinema] = jobsFor(['2026-12-19', '2026-12-20'], new Set(['Miskolc']), '2026-12-15')
    .filter(job => job.source.id === 'cinema');
  assert.deepEqual(cinema.dates, ['2026-12-19', '2026-12-20']);
});

test('Miskolc schedule restrictions are applied before combining with county results', () => {
  const report = (id, fields) => normalizeEvent({
    title: 'Téli kiállítás', start: '2026-12-18T18:00', end: '2026-12-21', venue: 'MÜHA',
    sourceUrl: `https://example.test/${id}`, ...fields
  }, miskolcSources.find(source => source.id === id), verification);
  const events = [
    report('mkk', { occurrenceDates: ['2026-12-18', '2026-12-20'], excludedDates: ['2026-12-19'] }),
    report('visit', {})
  ];
  assert.deepEqual(countyEvents(events, ['2026-12-19'], geo), []);
  const [event] = countyEvents(events, ['2026-12-19', '2026-12-20'], geo);
  assert.equal(event.start_datetime, '2026-12-20');
  assert.equal(event.municipality, 'Miskolc');
  assert.deepEqual(event.sources.map(item => item.id), ['mkk', 'visit']);
});

test('JSON feed keeps all-day time unknown and retains separate performances', () => {
  const make = (id, value) => ({ id, title: 'Teszt', date: '2026-03-28', all_day: value === '00:00:00', start_time: value });
  const body = JSON.stringify({ events: { current_page: 1, last_page: 2, data: [make(1, '00:00:00'), make(2, '18:00:00'), make(3, '20:00:00')] } });
  const page = cityPage(body, 1);
  assert.equal(page.lastPage, 2);
  assert.deepEqual(page.records.map(row => row.start_datetime), ['2026-03-28', '2026-03-28T18:00:00', '2026-03-28T20:00:00']);
  assert.throws(() => cityPage(body, 2), /JSON/);
});

test('queue yields early results, isolates failures, and respects the concurrency bound', async () => {
  let release;
  const slow = new Promise(resolve => { release = resolve; });
  const seen = [];
  let active = 0, peak = 0;
  const all = eachLimited(['slow', 'error', 'fast'], 2, async name => {
    active++;
    peak = Math.max(peak, active);
    try {
      if (name === 'slow') await slow;
      if (name === 'error') throw new Error('offline');
      return name;
    } finally { active--; }
  }, (name, outcome) => seen.push([name, outcome.value ?? outcome.error.message]));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(seen, [['error', 'offline'], ['fast', 'fast']]);
  release();
  await all;
  assert.deepEqual(seen.at(-1), ['slow', 'slow']);
  assert.equal(peak, 2);
});
