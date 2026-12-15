import { maxCityPage, sourceList } from './source-list.js';
import { addDays, today } from './dates.js';
import { cityPage, ozd, szerencs } from './adapters/feeds.js';
import { aggtelek, bukk, county, kolor, matyo, mnsz, muha, tisza, tokaj, zemplen } from './adapters/listings.js';
import { normalize, onDays } from './events.js';
import { readCache, writeCache } from './storage.js';

const parsers = { muha, ozd, tisza, kolor, matyo, bukk, aggtelek, zemplen, county, tokaj, mnsz };
const pagedParsers = { miskolc: cityPage, szerencs };
export const registry = Object.entries(sourceList).map(([id, source]) => ({
  ...source, id, parse: parsers[id]
}));

export function jobsFor(days, places, now = today()) {
  return registry.flatMap(source => {
    if (source.municipality && places.size && !places.has(source.municipality)) return [];
    if (source.month && !days.some(day => Number(day.slice(5, 7)) === source.month)) return [];
    if (!source.period) return [{ source, dates: [], key: source.id }];
    const earliest = addDays(now, -366);
    const latest = addDays(now, 370);
    const dates = source.period === 'month'
      ? [...new Set(days.map(day => `${day.slice(0, 7)}-01`))]
        .filter(month => month >= `${earliest.slice(0, 7)}-01` && month <= latest)
      : days.filter(day => day >= earliest && day <= latest);
    return dates.length ? [{ source, dates, key: `${source.id}:${dates.join(',')}` }] : [];
  });
}

export async function eachLimited(items, limit, run, settle, signal) {
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (!signal?.aborted && cursor < items.length) {
      const item = items[cursor++];
      let outcome;
      try {
        outcome = { value: await run(item) };
      } catch (error) {
        outcome = { error };
      }
      if (!signal?.aborted) settle(item, outcome);
    }
  }));
}

function chunkUrl(worker, source, date, page) {
  const url = new URL(`/source/${source.id}`, worker);
  if (date) {
    url.searchParams.set('date', date);
    url.searchParams.set('page', page);
  }
  return url;
}

export async function collect(job, { worker, days, geo, signal, publish, force = false }) {
  const { source, key } = job;
  const cached = readCache(key);
  if (cached) {
    const fresh = !force && Date.now() - cached.savedAt < 5 * 60_000;
    publish({ events: onDays(cached.events, days), state: fresh ? 'ok' : 'refreshing' });
    if (fresh) return;
  }
  const events = [];
  let healthy = false;
  let partial = false;
  let stale = false;
  let problem = null;
  async function get(date, page) {
    const response = await fetch(chunkUrl(worker, source, date, page), {
      signal: AbortSignal.any([signal, AbortSignal.timeout(11_000)]), credentials: 'omit',
      redirect: 'error'
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const verified = response.headers.get('X-Verified-At');
    if (!verified || !Number.isFinite(Date.parse(verified))) throw new Error('Hiányzó forrás-időbélyeg');
    stale ||= response.headers.get('X-Source-Cache') === 'stale';
    const body = await response.text();
    const result = date ? pagedParsers[source.id](body, page) : { records: source.parse(body, geo) };
    const accepted = result.records.map(record => normalize(record, source, geo, verified)).filter(Boolean);
    if (source.municipality && result.records.length && !accepted.length) throw new Error('Nem ellenőrizhető eseményadatok');
    healthy = true;
    events.push(...accepted);
    return result.lastPage;
  }

  for (const date of job.dates.length ? job.dates : [null]) {
    try {
      const pages = await get(date, 1);
      partial ||= pages > maxCityPage;
      for (let page = 2; page <= Math.min(pages, maxCityPage); page++) {
        if (events.length) publish({ events: onDays(events, days), state: 'refreshing' });
        await get(date, page);
      }
    } catch (error) {
      if (signal.aborted) return;
      console.warn(`${source.id}:`, error);
      partial = true;
      problem = error.message;
    }
  }
  if (signal.aborted) return;
  if (!healthy) {
    publish({ events: onDays(cached?.events ?? [], days), state: cached ? 'stale' : 'failed', problem });
    return;
  }
  if (!partial && !stale) writeCache(key, events);
  const available = partial && cached ? [...events, ...cached.events] : events;
  publish({ events: onDays(available, days), state: partial ? 'partial' : stale ? 'stale' : 'ok', problem });
}
