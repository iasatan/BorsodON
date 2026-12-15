import { addDays, today } from '../js/dates.js';
import { deduplicate, onDays } from '../js/events.js';
import { geography } from '../js/geo.js';
import { countyEvents } from '../js/miskolc.js';
import { collect, eachLimited, registry } from '../js/sources.js';

const report = document.getElementById('report');
const workerUrl = new URL(location.origin);
workerUrl.port = String(Number(workerUrl.port) + 1);
const worker = workerUrl.origin;
const now = today();
const week = Array.from({ length: 7 }, (_, index) => addDays(now, index));
const horizon = Array.from({ length: 400 }, (_, index) => addDays(now, index - 1));

function jobFor(source) {
  if (source.load) return { source, dates: week, key: `live:${source.id}:${week.join(',')}` };
  if (source.period === 'day') return { source, dates: week, key: `live:${source.id}` };
  if (source.period === 'month') {
    const months = [...new Set(week.concat(addDays(now, 31)).map(day => `${day.slice(0, 7)}-01`))];
    return { source, dates: months, key: `live:${source.id}` };
  }
  return { source, dates: [], key: `live:${source.id}` };
}

async function run() {
  localStorage.clear();
  const rows = await (await fetch('../data/municipalities.json')).json();
  const geo = geography(rows);
  const signal = new AbortController().signal;
  const results = new Map();
  await eachLimited(registry, 4, source => collect(jobFor(source), {
    worker, days: horizon, geo, signal, force: true,
    publish: outcome => results.set(source.id, outcome)
  }), (source, { error }) => {
    if (error) results.set(source.id, { events: [], state: 'failed', problem: error.message });
  }, signal);

  const summary = registry.map(source => {
    const outcome = results.get(source.id) ?? { events: [], state: 'missing' };
    const events = [...(outcome.events ?? countyEvents(outcome.miskolcEvents ?? [], week, geo))].sort((a, b) => a.start_datetime.localeCompare(b.start_datetime));
    return {
      id: source.id, name: source.name, state: outcome.state, problem: outcome.problem ?? null,
      events: events.length, thisWeek: onDays(events, week).length,
      municipalities: [...new Set(events.map(event => event.municipality))],
      verified: events[0]?.last_verified ?? null,
      samples: events.slice(0, 3).map(event => [event.start_datetime, event.title, event.municipality, event.venue, event.source_url])
    };
  });
  const all = deduplicate([
    ...summary.flatMap(item => results.get(item.id)?.events ?? []),
    ...countyEvents(summary.flatMap(item => results.get(item.id)?.miskolcEvents ?? []), week, geo)
  ]);
  const working = summary.filter(item => item.state === 'ok' || item.state === 'partial');
  const output = {
    checkedAt: new Date().toISOString(), today: now,
    sourcesWithResponse: `${working.length}/${registry.length}`,
    sourcesWithEvents: summary.filter(item => item.events).length,
    uniqueEvents: all.length, uniqueEventsThisWeek: onDays(all, week).length,
    municipalities: [...new Set(all.map(event => event.municipality))].sort(),
    sources: summary
  };
  report.textContent = JSON.stringify(output, null, 2);
  document.body.dataset.result = output.sourcesWithEvents > 0 ? 'pass' : 'fail';
}

run().catch(error => {
  report.textContent = `FAIL: ${error.stack}`;
  document.body.dataset.result = 'fail';
});
