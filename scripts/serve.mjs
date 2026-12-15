import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createWorker } from '../worker/index.js';

const host = '127.0.0.1';
const port = Number(process.env.BORSODON_PORT ?? 4173);
const origin = `http://${host}:${port}`;
const workerOrigin = `http://${host}:${port + 1}`;
const fixtures = process.argv.includes('--fixtures');
// --live runs the real Worker handler locally against the real public sources (no fixtures).
const live = !fixtures && process.argv.includes('--live');
const localWorker = fixtures || live;
const mime = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json',
  webmanifest: 'application/manifest+json', svg: 'image/svg+xml', png: 'image/png' };

createServer(async (request, response) => {
  const { pathname } = new URL(request.url, origin);
  const path = pathname === '/' ? '/index.html' : pathname;
  if (!/^\/(?:index\.html|sw\.js|manifest\.webmanifest|icons\/(?:mark\.svg|icon-(?:192|512)\.png)|css\/[\w-]+\.css|js\/(?:adapters\/)?[\w-]+\.js|site\/(?:adapters|lib)\/[\w-]+\.js|data\/municipalities\.json)$/.test(path) &&
      !(fixtures && /^\/tests\/browser\.(html|js)$/.test(path)) &&
      !(live && /^\/tests\/live\.(html|js)$/.test(path))) {
    response.writeHead(404).end('Not found');
    return;
  }
  try {
    let body = await readFile(new URL(`..${path}`, import.meta.url), path.endsWith('.png') ? undefined : 'utf8');
    if (path === '/index.html' && (localWorker || process.env.BORSODON_WORKER_URL)) {
      const url = new URL(localWorker ? workerOrigin : process.env.BORSODON_WORKER_URL);
      if (url.pathname !== '/' || !['https:', 'http:'].includes(url.protocol)) throw new Error('Use a Worker origin');
      body = body.replace(/<meta name="borsodon-worker" content="[^"]*">/, `<meta name="borsodon-worker" content="${url.origin.replaceAll('"', '&quot;')}">`);
    }
    response.writeHead(200, {
      'Content-Type': mime[path.split('.').at(-1)] + (path.endsWith('.png') ? '' : '; charset=utf-8'),
      'Cache-Control': 'no-store'
    }).end(body);
  } catch (error) {
    console.error(error);
    response.writeHead(error.code === 'ENOENT' ? 404 : 500).end('Preview file unavailable');
  }
}).listen(port, host, () => console.log(`BorsodON preview: ${origin}`));

if (localWorker) {
  const allow = { limit: async () => ({ success: true }) };
  const stored = new Map();
  const cache = live
    ? { match: async key => stored.get(key.url)?.clone() ?? null, put: async (key, value) => { stored.set(key.url, value); } }
    : { match: async () => null, put: async () => {} };
  const worker = createWorker(live ? { getCache: () => cache } : {
    getCache: () => cache,
    network: async target => {
      if (target.pathname === '/robots.txt') return new Response('User-agent: *\nAllow: /');
      if (target.pathname === '/api/mozi') {
        const day = target.searchParams.get('tol');
        return Response.json({
          tol: day, ig: day, mozik: [{ id: 1, nev: 'Teszt mozi', telepules: 'Miskolc' },
            { id: 2, nev: 'Másik mozi', telepules: 'Eger' }],
          filmek: [{ id: 1, cim: 'Tesztvetítés' }],
          vetitesek: [{ m: 1, f: 1, t: `${day}T18:30` }, { m: 1, f: 1, t: `${day}T20:30` },
            { m: 2, f: 1, t: `${day}T21:30` }]
        });
      }
      if (target.hostname === 'programajanlo.miskolc.hu') {
        return Response.json({ events: { current_page: 1, last_page: 1, data: [{
          id: 1, date: target.searchParams.get('date'), title: 'Tesztesemény', start_time: '17:00:00',
          location: [{ name: 'Teszt terem' }], url: 'https://example.test/event'
        }] } });
      }
      if (target.hostname === 'muhamiskolc.hu') await new Promise(resolve => setTimeout(resolve, 750));
      return new Response(null, { status: 503 });
    }
  });
  createServer(async (incoming, outgoing) => {
    const request = new Request(new URL(incoming.url, workerOrigin), {
      method: incoming.method, headers: { ...incoming.headers, 'CF-Connecting-IP': host }
    });
    const response = await worker.fetch(request, { FRONTEND_ORIGIN: origin, CLIENT_LIMIT: allow, UPSTREAM_LIMIT: allow });
    outgoing.writeHead(response.status, Object.fromEntries(response.headers)).end(Buffer.from(await response.arrayBuffer()));
  }).listen(port + 1, host, () => console.log(live
    ? `Live Worker: ${workerOrigin}; app: ${origin}/; source check: ${origin}/tests/live.html`
    : `Fixture Worker: ${workerOrigin}; tests: ${origin}/tests/browser.html`));
}
