import { addDays, today, validDay, weekend } from './dates.js';
import { categories, deduplicate } from './events.js';
import { displayDay, filterEvents } from './filters.js';
import { geography } from './geo.js';
import { countyEvents } from './miskolc.js';
import { collect, eachLimited, jobsFor } from './sources.js';

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(new URL('../sw.js', import.meta.url)).catch(error => {
      console.warn('Az offline mód nem telepíthető:', error);
    });
  }, { once: true });
}

const $ = id => document.getElementById(id);
const make = (tag, content, className) => {
  const node = document.createElement(tag);
  if (content != null) node.textContent = content;
  if (className) node.className = className;
  return node;
};
const external = (label, url, className) => {
  const anchor = make('a', label, className);
  anchor.href = url;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  return anchor;
};
const dayLabel = new Intl.DateTimeFormat('hu-HU', { dateStyle: 'full', timeZone: 'UTC' });
const verifiedLabel = new Intl.DateTimeFormat('hu-HU', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Budapest' });
const km = new Intl.NumberFormat('hu-HU', { maximumFractionDigits: 1 });
const formatDay = day => dayLabel.format(new Date(`${day}T12:00:00Z`));
const text = (id, value) => { if ($(id).textContent !== value) $(id).textContent = value; };
const stateLabels = {
  pending: 'Sorban áll', refreshing: 'Frissítés folyamatban', ok: 'Ellenőrizve',
  partial: 'Részben feldolgozva', stale: 'Régebbi másolat; a forrás nem érhető el',
  failed: 'A forrás nem érhető el'
};

let geo, worker, miskolcWorker, controller;
let days = [today()];
let jobs = [];
let outcomes = new Map();
let queued = false;
let renderedEvents = new Map();
const places = new Set();
const selectedCategories = new Set();

function card(event) {
  const item = make('li');
  const article = make('article', null, 'card');
  if (event.image_url) {
    const img = make('img');
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    img.addEventListener('error', () => img.remove(), { once: true });
    img.src = event.image_url;
    article.append(img);
  }
  const body = make('div', null, 'card-main');
  const day = displayDay(event, days);
  const start = event.start_datetime;
  let time = start.slice(0, 10) !== day ? 'Többnapos program' : start.slice(11, 16) || 'Pontos idő nincs megadva';
  if (days.length > 1) time = `${formatDay(day)} · ${time}`;
  if (event.end_datetime?.slice(0, 10) > start.slice(0, 10)) {
    time += ` · eddig: ${formatDay(event.end_datetime.slice(0, 10))}`;
  }
  body.append(make('p', time, 'stamp'), make('h3', event.title),
    make('p', [event.municipality, event.venue, event.address].filter(Boolean).join(' · ')));
  if (event.status === 'cancelled') body.append(make('p', 'Elmarad', 'cancelled'));
  if (event.status === 'postponed') body.append(make('p', 'Elhalasztva', 'cancelled'));
  body.append(make('span', event.category ?? 'Egyéb', 'tag'));
  if (event.description) body.append(make('p', event.description));
  const facts = [event.price ?? (event.is_free === true ? 'Ingyenes' : null),
    event.distance == null ? null : `${km.format(event.distance)} km légvonalban`].filter(Boolean);
  if (facts.length) body.append(make('p', facts.join(' · ')));
  const sources = make('p', 'Forrás: ', 'source-links');
  event.sources.forEach((source, index) => {
    if (index) sources.append(' · ');
    sources.append(external(source.name, source.url));
  });
  body.append(sources);
  if (event.last_verified) body.append(make('p', `Utolsó ellenőrzés: ${verifiedLabel.format(new Date(event.last_verified))}`, 'hint'));
  const actions = make('div', null, 'actions');
  actions.append(external('Részletek', event.source_url, 'action primary'));
  if (event.ticket_url && !['cancelled', 'postponed'].includes(event.status)) actions.append(external('Jegyvásárlás', event.ticket_url, 'action'));
  body.append(actions);
  article.append(body);
  item.append(article);
  return item;
}

function render() {
  if (!geo || !worker) return;
  const events = deduplicate([
    ...jobs.flatMap(job => outcomes.get(job.key)?.events ?? []),
    ...countyEvents(jobs.flatMap(job => outcomes.get(job.key)?.miskolcEvents ?? []), days, geo)
  ]);
  const results = filterEvents(events, {
    places, categories: selectedCategories, radius: Number($('radius').value),
    reference: $('reference').value, query: $('query').value, sort: $('sort').value,
    free: $('free').value, family: $('family').value, setting: $('setting').value
  }, geo.points, days);
  const states = jobs.map(job => outcomes.get(job.key)?.state ?? 'pending');
  const checked = states.filter(state => state === 'ok').length;
  const running = states.some(state => state === 'pending' || state === 'refreshing');
  const incomplete = states.some(state => ['partial', 'stale', 'failed'].includes(state));
  text('count', `${results.length} találat · ${checked}/${jobs.length} sikeresen ellenőrzött forrás`);
  const empty = events.length ? 'A szűrőknek nincs megfelelő találat.' : 'A lekérdezett forrásokban nincs találat erre a dátumra.';
  let status;
  if (!navigator.onLine) status = 'Nincs internetkapcsolat.' +
    (events.length ? ' Korábbi ellenőrzésből származó adatok láthatók.' : ' Erre a dátumra nincs mentett adat.');
  else if (running) status = results.length ? 'Részleges találatok · a keresés még folyik.' : 'Források betöltése…';
  else if (states.every(state => state === 'failed' || state === 'stale')) status = 'Az élő adatgyűjtés sikertelen.' +
    (events.length ? ' Korábbi ellenőrzésből származó adatok láthatók.' : '');
  else if (incomplete) status = `A feldolgozás befejeződött, de egyes források nem vagy csak részben érhetők el.${results.length ? '' : ` ${empty}`}`;
  else status = `A források feldolgozása befejeződött.${results.length ? '' : ` ${empty}`}`;
  text('status', status);
  $('source-panel').hidden = false;
  $('retry').disabled = running;

  const next = new Map();
  for (const event of results) {
    const signature = JSON.stringify([event, days]);
    const previous = renderedEvents.get(event.id);
    next.set(event.id, previous?.signature === signature ? previous : { signature, node: card(event) });
  }
  const list = $('cards');
  for (const [id, entry] of renderedEvents) if (next.get(id) !== entry) entry.node.remove();
  let position = list.firstChild;
  for (const { node } of next.values()) {
    if (node !== position) list.insertBefore(node, position);
    position = node.nextSibling;
  }
  renderedEvents = next;
  $('source-status').replaceChildren(...jobs.map((job, index) => {
    const problem = outcomes.get(job.key)?.problem;
    return make('li', `${job.source.name}: ${stateLabels[states[index]]}${problem ? ` (${problem})` : ''}`);
  }));
}

function scheduleRender() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; render(); });
}

function discover(force = false) {
  if (!geo || !worker) return;
  controller?.abort();
  controller = new AbortController();
  const { signal } = controller;
  const selectedDays = [...days];
  jobs = jobsFor(selectedDays, places);
  outcomes = new Map();
  scheduleRender();
  const publish = (job, result) => {
    if (signal.aborted) return;
    outcomes.set(job.key, result);
    scheduleRender();
  };
  void eachLimited(jobs, 4,
    job => collect(job, {
      worker: job.source.load && miskolcWorker ? workerOrigin(miskolcWorker) : worker,
      days: selectedDays, geo, signal, force, publish: result => publish(job, result)
    }),
    (job, { error }) => {
      if (!error) return;
      console.error(job.source.name, error);
      publish(job, { events: [], state: 'failed', problem: error.message });
    }, signal);
}

function setDays(next) {
  if (!next.every(validDay)) return;
  days = next;
  $('date').value = days[0];
  $('previous').disabled = days[0] === '1000-01-01';
  $('next').disabled = days[0] === '9999-12-31';
  $('weekend').setAttribute('aria-pressed', String(days.length === 2));
  text('selected-date', `${days.map(formatDay).join(' – ')} · Europe/Budapest`);
  discover();
}

function renderPlaces() {
  $('chosen').replaceChildren(...[...places].map(place => {
    const remove = make('button', `${place} ×`);
    remove.type = 'button';
    remove.setAttribute('aria-label', `${place} eltávolítása`);
    remove.addEventListener('click', () => {
      places.delete(place);
      renderPlaces();
      $('place').focus();
      discover();
    });
    return remove;
  }));
  $('place').placeholder = places.size ? 'Újabb település' : 'Teljes vármegye';
}

function initializeControls() {
  window.addEventListener('offline', () => discover());
  window.addEventListener('online', () => discover(true));
  for (const name of geo.points.keys()) {
    $('municipalities').append(new Option(name));
    $('reference').append(new Option(name, name));
  }
  $('reference').value = 'Miskolc';
  const addPlace = () => {
    const name = geo.exact($('place').value);
    if (!name) {
      text('place-message', 'Válassz egy vármegyebeli települést a listából.');
      return;
    }
    const changed = !places.has(name);
    places.add(name);
    $('place').value = '';
    text('place-message', '');
    renderPlaces();
    if (changed) discover();
  };
  $('add-place').addEventListener('click', addPlace);
  $('place').addEventListener('keydown', event => { if (event.key === 'Enter') addPlace(); });
  $('place').addEventListener('input', () => text('place-message', ''));
  for (const category of categories) {
    const label = make('label', null, 'check');
    const input = make('input');
    input.type = 'checkbox';
    input.addEventListener('change', () => {
      if (input.checked) selectedCategories.add(category);
      else selectedCategories.delete(category);
      scheduleRender();
    });
    label.append(input, category);
    $('categories').append(label);
  }
  for (const id of ['query', 'radius', 'reference', 'free', 'family', 'setting', 'sort']) {
    $(id).addEventListener(id === 'query' ? 'input' : 'change', scheduleRender);
  }
  $('clear').addEventListener('click', () => {
    const reload = places.size > 0;
    places.clear();
    selectedCategories.clear();
    renderPlaces();
    for (const input of $('categories').querySelectorAll('input')) input.checked = false;
    for (const id of ['place', 'query', 'radius', 'free', 'family', 'setting']) $(id).value = '';
    text('place-message', '');
    $('reference').value = 'Miskolc';
    $('sort').value = 'time';
    if (reload) discover();
    else scheduleRender();
  });
}

function workerOrigin(value) {
  const url = new URL(value);
  const local = ['127.0.0.1', 'localhost'].includes(url.hostname);
  if (!(url.protocol === 'https:' || (local && url.protocol === 'http:')) ||
      url.pathname !== '/' || url.search || url.hash || url.username || url.password) {
    throw new Error('A Worker címe HTTPS-origin legyen, útvonal nélkül.');
  }
  return url.origin;
}

async function start() {
  $('previous').addEventListener('click', () => setDays([addDays(days[0], -1)]));
  $('next').addEventListener('click', () => setDays([addDays(days[0], 1)]));
  $('today').addEventListener('click', () => setDays([today()]));
  $('tomorrow').addEventListener('click', () => setDays([addDays(today(), 1)]));
  $('weekend').addEventListener('click', () => setDays(weekend(today())));
  $('date').addEventListener('change', () => {
    if ($('date').reportValidity() && validDay($('date').value)) setDays([$('date').value]);
  });
  $('retry').addEventListener('click', () => discover(true));
  setDays(days);
  const response = await fetch(new URL('../data/municipalities.json', import.meta.url), { signal: AbortSignal.timeout(8_000) });
  if (!response.ok) throw new Error(`Településadatok: HTTP ${response.status}`);
  const rows = await response.json();
  if (!Array.isArray(rows) || rows.length !== 358) throw new Error('A településadatok hiányosak.');
  geo = geography(rows);
  initializeControls();
  const configured = document.querySelector('meta[name="borsodon-worker"]').content.trim();
  if (!configured) {
    text('status', 'Az élő programkereséshez be kell állítani a BorsodON Worker címét.');
    return;
  }
  worker = workerOrigin(configured);
  miskolcWorker = document.querySelector('meta[name="borsodon-miskolc-worker"]')?.content.trim();
  discover();
}

start().catch(error => {
  console.error(error);
  text('status', `Az alkalmazás nem indítható: ${error.message}`);
});
