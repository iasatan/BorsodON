import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorker } from '../worker/index.js';
import { validDay } from '../js/dates.js';
import { miskolcRoute } from '../worker/miskolc.ts';
import { createRequester } from '../site/lib/discovery.js';

const origin = 'https://test.github.io';
const allow = { limit: async () => ({ success: true }) };
const env = { FRONTEND_ORIGIN: origin, CLIENT_LIMIT: allow, UPSTREAM_LIMIT: allow };
const request = (path, options = {}) => new Request(`https://proxy.example.test${path}`, {
  method: options.method, headers: { Origin: options.origin ?? origin, 'CF-Connecting-IP': '192.0.2.1', ...options.headers }
});
const upstream = () => new Response('<p>Test response</p>', { headers: { 'Content-Type': 'text/html' } });

function setup(network = upstream) {
  const entries = new Map();
  const cache = {
    async match(key) { return entries.get(key.url)?.clone(); },
    async put(key, response) { entries.set(key.url, response); }
  };
  const worker = createWorker({ network, getCache: () => cache, currentDay: () => '2026-12-15' });
  return { entries, run: (path, options, vars = env) => worker.fetch(request(path, options), vars) };
}

test('CORS permits only exact frontend origin and safe preflight', async () => {
  const { run } = setup();
  const denied = await run('/source/muha', { origin: 'https://test.github.io.example.test' });
  assert.equal(denied.status, 403);
  assert.equal(denied.headers.get('Access-Control-Allow-Origin'), null);
  assert.equal((await run('/source/muha', { origin: 'null' })).status, 403);
  const expected = await run('/source/muha', { method: 'OPTIONS', headers: { 'Access-Control-Request-Method': 'GET' } });
  assert.equal(expected.status, 204);
  assert.equal(expected.headers.get('Vary'), 'Origin');
  assert.equal(expected.headers.get('Access-Control-Allow-Origin'), origin);
  assert.equal((await run('/source/muha', { method: 'OPTIONS', headers: {
    'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'authorization'
  } })).status, 403);
});

test('Worker only accepts fixed source routes and bounded types of parameters', async () => {
  const targets = [];
  const { run } = setup(async (url, options) => {
    targets.push([String(url), options.redirect, options.headers.Cookie]);
    return new Response('{}', { headers: { 'Content-Type': 'application/json' } });
  });
  for (const path of ['/source/muha?url=https://example.test', '/source/miskolc?date=2026-12-19&page=8',
    '/source/miskolc?date=2026-02-30&page=1', '/source/miskolc?date=2000-01-01&page=1',
    '/source/miskolc?date=2026-12-19&date=2026-12-20', '/source/miskolc?date=2026-12-19&page=1&x=3']) {
    assert.equal((await run(path)).status, 400, path);
  }
  assert.equal((await run('/source/unknown')).status, 404);
  assert.equal((await run('/source/muha', { method: 'POST' })).status, 405);
  const ok = await run('/source/miskolc?page=1&date=2026-12-19', { headers: { Cookie: 'sample=secret' } });
  assert.equal(ok.status, 200);
  assert.deepEqual(targets, [['https://programajanlo.miskolc.hu/public/event/filter?taxonomy=null&date=2026-12-19&organization=null&page=1', 'manual', undefined]]);
  assert.equal(ok.headers.get('Content-Type'), 'text/plain; charset=utf-8');
});

test('Worker rejects redirects and oversized streams and enforces the client quota', async () => {
  const redirect = setup(() => Response.redirect('https://example.test/other'));
  assert.equal((await redirect.run('/source/muha')).status, 502);
  const large = setup(() => new Response(new Uint8Array(2 * 1024 * 1024 + 1), { headers: { 'Content-Type': 'text/html' } }));
  assert.equal((await large.run('/source/muha')).status, 502);
  const limit = { limit: async () => ({ success: false }) };
  assert.equal((await setup().run('/source/muha', {}, { ...env, CLIENT_LIMIT: limit })).status, 429);
});

test('Szerencs route accepts only bounded month starts and creates a fixed upstream query', async () => {
  const targets = [];
  const { run } = setup(url => { targets.push(String(url)); return Response.json({ events: [], total_pages: 0 }); });
  assert.equal((await run('/source/szerencs?date=2026-12-02&page=1')).status, 400);
  assert.equal((await run('/source/szerencs?date=2025-11-01&page=1')).status, 400);
  assert.equal((await run('/source/szerencs?date=2026-12-01&page=1&end_date=2027-12-01')).status, 400);
  assert.equal((await run('/source/szerencs?date=2026-12-01&page=2')).status, 200);
  assert.deepEqual(targets, ['https://szerencs.hu/wp-json/tribe/events/v1/events?start_date=2026-12-01&end_date=2027-01-01&per_page=20&page=2']);
});

test('Worker caches fresh payloads and labels stale data on failed refresh', async () => {
  let calls = 0;
  const { entries, run } = setup(() => ++calls === 1 ? upstream() : new Response(null, { status: 503 }));
  const first = await run('/source/muha');
  assert.equal(first.headers.get('X-Source-Cache'), 'miss');
  assert.ok(first.headers.get('X-Verified-At'));
  assert.equal(await first.text(), '<p>Test response</p>');
  assert.equal((await run('/source/muha')).headers.get('X-Source-Cache'), 'hit');
  assert.equal(calls, 1);
  const [key, cached] = [...entries][0];
  const oldStamp = new Date(Date.now() - 3_600_000).toISOString();
  entries.set(key, new Response(cached.body, { headers: { 'X-Verified-At': oldStamp } }));
  const stale = await run('/source/muha');
  assert.equal(stale.headers.get('X-Source-Cache'), 'stale');
  assert.equal(stale.headers.get('X-Verified-At'), oldStamp);
  assert.equal(calls, 2);
});

test('Miskolc resources use fixed hosts, validate parameters and share the existing Worker contract', async () => {
  const targets = [];
  const { run } = setup(url => {
    targets.push(url.href);
    if (url.pathname === '/robots.txt') return new Response('User-agent: *\nDisallow: /api/events/');
    return Response.json({ vetitesek: [] });
  });
  const cinema = '/fetch?source=cinema&resource=calendar&date=2026-12-19';
  for (const path of [`${cinema}&date=2026-12-20`, `${cinema}&url=https://example.test`, `${cinema}&page=0`,
    '/fetch?source=visit&resource=detail&slug=%2e%2e', '/fetch?source=mkk&resource=calendar&date=2026-02-30']) {
    assert.equal((await run(path)).status, 400, path);
  }
  assert.equal((await run(cinema, { origin: 'https://other.example.test' })).status, 403);
  const ok = await run(cinema);
  assert.equal(ok.status, 200);
  assert.ok(ok.headers.get('X-Verified-At'));
  assert.equal((await run(cinema)).headers.get('X-Source-Cache'), 'hit');
  assert.equal((await run('/fetch?source=radar&resource=detail&slug=0123456789abcdef')).status, 502);
  assert.deepEqual(targets, ['https://programradar.hu/robots.txt', 'https://programradar.hu/api/mozi?tol=2026-12-19&ig=2026-12-19']);
});

test('all imported adapters preserve their published resource contract', () => {
  const resolve = query => miskolcRoute(new URLSearchParams(query), validDay);
  const fixed = [
    ['visit', 'feed', 'https://www.visitmiskolc.hu/hu/esemenyek/rss.xml', 'xml'],
    ['visit', 'detail&slug=tel', 'https://www.visitmiskolc.hu/hu/esemenyek/tel', 'html'],
    ['mkk', 'list', 'https://miskolcikultkozpont.hu/programok', 'html'],
    ['mkk', 'detail&slug=tel', 'https://miskolcikultkozpont.hu/program/tel', 'html'],
    ['radar', 'list', 'https://programradar.hu/programok/miskolc', 'html'],
    ['radar', 'detail&slug=0123456789abcdef', 'https://programradar.hu/api/events/0123456789abcdef', 'json'],
    ['library', 'feed', 'https://www.rfmlib.hu/events/?ical=1', 'calendar'],
    ['mso', 'list', 'https://mso.hu/koncertnaptar', 'html'],
    ['dvtk', 'list', 'https://dvtk.eu/merkozesek', 'html']
  ];
  for (const [source, resource, url, type] of fixed) {
    const route = resolve(`source=${source}&resource=${resource}`);
    assert.equal(route?.target.href, url);
    assert.equal(route.type, type);
  }
  const calendar = resolve('source=mkk&resource=calendar&date=2026-12-19&page=7');
  assert.equal(calendar.target.origin + calendar.target.pathname, 'https://miskolcikultkozpont.hu/get-programs-ajax');
  assert.deepEqual(Object.fromEntries(calendar.target.searchParams), {
    'filterParams[startDate]': '2026-12-19', 'filterParams[endDate]': '2026-12-19', offset: '7'
  });
  assert.equal(resolve('source=mkk&resource=calendar&date=2026-12-19&page=8'), null);
});

test('the Miskolc requester preserves the verification time and cache state from either Worker', async t => {
  const verifiedAt = '2026-12-15T07:30:00Z';
  const request = createRequester('https://proxy.example.test', 1, new AbortController().signal);
  const responses = [
    { 'X-Cache': 'stale' },
    { 'X-Source-Cache': 'stale' },
    { 'X-Cache': 'hit' }
  ];
  t.mock.method(globalThis, 'fetch', async () => new Response('body', {
    headers: { 'X-Verified-At': verifiedAt, ...responses.shift() }
  }));
  for (const [id, stale] of [['library', true], ['visit', true], ['dvtk', false]]) {
    assert.deepEqual(await request({ id }, { resource: 'list' }), { content: 'body', verifiedAt, stale });
  }
});
