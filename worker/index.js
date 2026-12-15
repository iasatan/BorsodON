import { addDays, today, validDay } from '../js/dates.js';
import { maxCityPage, sourceList } from '../js/source-list.js';
import { miskolcAgent, miskolcRoute, robotsPolicy } from './miskolc.ts';

const freshFor = 15 * 60_000;
const maxBytes = 2 * 1024 * 1024;
const pending = new Map();
const types = {
  html: ['text/html', 'application/xhtml+xml'],
  json: ['application/json'],
  xml: ['application/rss+xml', 'application/xml', 'text/xml'],
  calendar: ['text/calendar', 'application/ics', 'application/octet-stream', 'text/plain']
};
const hosts = new Set([
  'programajanlo.miskolc.hu', 'muhamiskolc.hu', 'programodvan.tiszaujvaros.hu', 'kolorcity.hu',
  'mezokovesd.hu', 'www.ozd.hu', 'www.bnpi.hu', 'anp.hu', 'zempleninfo.eu', 'www.programturizmus.hu',
  'fesztivalkatlan.hu', 'mnsz.hu', 'szerencs.hu'
]);

function plain(message, status, headers = {}) {
  return new Response(message, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...headers } });
}

function resolve(requestUrl, now) {
  if (requestUrl.pathname === '/fetch') {
    const route = miskolcRoute(requestUrl.searchParams, validDay);
    return route ? { id: requestUrl.searchParams.get('source'), source: { type: route.type }, target: route.target, miskolc: true }
      : { failure: plain('Invalid source resource or parameters', 400) };
  }
  const id = /^\/source\/([a-z]+)$/.exec(requestUrl.pathname)?.[1];
  if (!id || !Object.hasOwn(sourceList, id)) return { failure: plain('Unknown source', 404) };
  const source = sourceList[id];
  const target = new URL(source.url);
  if (target.protocol !== 'https:' || !hosts.has(target.hostname) || target.username || target.password || target.port) {
    return { failure: plain('Invalid source configuration', 503) };
  }
  if (source.period) {
    const date = requestUrl.searchParams.get('date');
    const page = requestUrl.searchParams.get('page');
    const earliest = addDays(now, -366);
    if ([...requestUrl.searchParams].length !== 2 || !validDay(date) || !/^[1-9]$/.test(page) ||
        Number(page) > maxCityPage || date > addDays(now, 370) ||
        (source.period === 'month' ? date < `${earliest.slice(0, 7)}-01` || !date.endsWith('-01') : date < earliest)) {
      return { failure: plain('Invalid date or page', 400) };
    }
    target.search = source.period === 'month'
      ? new URLSearchParams({ start_date: date, end_date: `${addDays(date, 32).slice(0, 7)}-01`, per_page: '20', page })
      : new URLSearchParams({ taxonomy: 'null', date, organization: 'null', page });
  } else if (requestUrl.search) {
    return { failure: plain('Query parameters not supported', 400) };
  }
  return { id, source, target };
}

async function boundedBody(response, limit = maxBytes) {
  if (!response.body || Number(response.headers.get('Content-Length')) > limit) {
    await response.body?.cancel();
    throw new Error('Invalid upstream response length');
  }
  const chunks = [];
  let bytes = 0;
  const reader = response.body.getReader();
  try {
    for (let result = await reader.read(); !result.done; result = await reader.read()) {
      bytes += result.value.byteLength;
      if (bytes > limit) {
        await reader.cancel();
        throw new Error('Upstream response exceeds limit');
      }
      chunks.push(result.value);
    }
  } finally {
    reader.releaseLock();
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

async function sourceResponse(target, source, network, miskolc) {
  const signal = AbortSignal.timeout(8_000);
  const response = await network(target, {
    redirect: 'manual', signal,
    headers: { Accept: types[source.type].join(', '), 'User-Agent': miskolc ? miskolcAgent : 'BorsodON/1.0 (public event calendar)' }
  });
  const mime = response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
  if (response.status !== 200 || !types[source.type].includes(mime)) {
    await response.body?.cancel();
    throw new Error(`Rejected upstream status ${response.status} or content type`);
  }
  return new Response(await boundedBody(response), { headers: {
    'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=86400',
    'X-Verified-At': new Date().toISOString()
  } });
}

async function checkRobots(target, cache, network, nextRequest, robotsPending, limit) {
  const robots = new URL('/robots.txt', target);
  const key = new Request(robots);
  let policyText = robotsPending.get(robots.href);
  if (!policyText) {
    policyText = (async () => {
      const saved = await cache.match(key);
      if (saved) return saved.text();
      await limit();
      const response = await network(robots, {
        redirect: 'manual', signal: AbortSignal.timeout(8_000),
        headers: { 'User-Agent': miskolcAgent, Accept: 'text/plain' }
      });
      let text = '';
      if (response.status === 200 && /^text\/plain(?:;|$)/i.test(response.headers.get('Content-Type') ?? '')) {
        text = new TextDecoder().decode(await boundedBody(response, 64 * 1024));
      } else {
        await response.body?.cancel();
        if (response.status !== 404) throw new Error('Unusable robots.txt');
      }
      await cache.put(key, new Response(text, { headers: { 'Cache-Control': 'public, max-age=3600' } }));
      return text;
    })().finally(() => robotsPending.delete(robots.href));
    robotsPending.set(robots.href, policyText);
  }
  const { allowed, delay } = robotsPolicy(await policyText, target);
  if (!allowed || delay > 30) throw new Error('Resource not allowed by robots.txt');
  const now = Date.now();
  const scheduled = Math.max(now, nextRequest.get(target.hostname) ?? 0);
  if (scheduled - now > 8_000) throw new Error('Source queue full');
  nextRequest.set(target.hostname, scheduled + delay * 1_000);
  if (scheduled > now) await new Promise(resolve => setTimeout(resolve, scheduled - now));
}

export function createWorker({ network = fetch, getCache = () => caches.default, currentDay = today } = {}) {
  const nextRequest = new Map(), robotsPending = new Map();
  return {
    async fetch(request, env) {
      const origin = request.headers.get('Origin');
      if (!env.FRONTEND_ORIGIN || !origin || origin !== env.FRONTEND_ORIGIN) {
        return plain('Origin denied', 403, { Vary: 'Origin' });
      }
      const cors = (response, cacheState) => {
        const headers = new Headers(response.headers);
        headers.set('Access-Control-Allow-Origin', origin);
        headers.set('Access-Control-Expose-Headers', 'X-Verified-At, X-Source-Cache');
        headers.set('Vary', 'Origin');
        headers.set('Cache-Control', 'no-store');
        headers.set('X-Content-Type-Options', 'nosniff');
        headers.set('Content-Security-Policy', "default-src 'none'; sandbox");
        if (cacheState) headers.set('X-Source-Cache', cacheState);
        return new Response(response.body, { status: response.status, headers });
      };
      const url = new URL(request.url);
      const { id, source, target, failure, miskolc } = resolve(url, currentDay());
      if (failure) return cors(failure);
      if (request.method === 'OPTIONS') {
        if (request.headers.get('Access-Control-Request-Method') !== 'GET' ||
          request.headers.get('Access-Control-Request-Headers')) return cors(plain('Preflight denied', 403));
        return cors(new Response(null, { status: 204, headers: {
          'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Access-Control-Max-Age': '600'
        } }));
      }
      if (request.method !== 'GET') return cors(plain('Method not allowed', 405, { Allow: 'GET, OPTIONS' }));
      const ip = request.headers.get('CF-Connecting-IP');
      if (!env.CLIENT_LIMIT || !env.UPSTREAM_LIMIT || !ip) return cors(plain('Rate limiter unavailable', 503));
      try {
        if (!(await env.CLIENT_LIMIT.limit({ key: ip })).success) return cors(plain('Client rate limit', 429, { 'Retry-After': '60' }));
        const key = new Request(miskolc
          ? `${url.origin}/__borsodon_cache/v2/${target.hostname}${target.pathname}${target.search}`
          : `${url.origin}/__borsodon_cache/v1/${id}${target.search}`);
        const cache = getCache();
        const saved = await cache.match(key);
        if (saved && Date.now() - Date.parse(saved.headers.get('X-Verified-At')) < freshFor) return cors(saved, 'hit');
        const refreshKey = key.url;
        if (!pending.has(refreshKey)) {
          if (pending.size >= 24) return saved ? cors(saved, 'stale') : cors(plain('Source queue full', 503));
          const refresh = (async () => {
            const limit = async () => {
              if (!(await env.UPSTREAM_LIMIT.limit({ key: target.hostname })).success) throw new Error('Upstream rate limit');
            };
            if (miskolc) await checkRobots(target, cache, network, nextRequest, robotsPending, limit);
            await limit();
            const result = await sourceResponse(target, source, network, miskolc);
            try {
              await cache.put(key, result.clone());
            } catch (error) {
              console.warn('Worker cache write failed', id, error);
            }
            return result;
          })().finally(() => pending.delete(refreshKey));
          pending.set(refreshKey, refresh);
        }
        try {
          return cors((await pending.get(refreshKey)).clone(), 'miss');
        } catch (error) {
          console.warn('Source unavailable', id, error.message);
          if (saved) return cors(saved, 'stale');
          return cors(plain('Source unavailable', error.name === 'TimeoutError' ? 504 : 502));
        }
      } catch (error) {
        console.error('Worker infrastructure failure', id, error);
        return cors(plain('Worker temporarily unavailable', 503));
      }
    }
  };
}

export default createWorker();
