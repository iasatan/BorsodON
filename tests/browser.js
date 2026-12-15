import { aggtelek, bukk, county, kolor, matyo, mnsz, muha, tisza, tokaj, zemplen } from '../js/adapters/listings.js';
import { ozd, szerencs } from '../js/adapters/feeds.js';
import { geography } from '../js/geo.js';
import { deduplicate, normalize } from '../js/events.js';
import { sourceList } from '../js/source-list.js';

const report = document.getElementById('report');
function assert(value, message) {
  if (!value) throw new Error(message);
}
async function until(check, message) {
  for (let turn = 0; turn < 400; turn++) {
    if (await check()) return;
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  throw new Error(message);
}

async function smoke() {
  localStorage.clear();
  const iframe = document.createElement('iframe');
  iframe.width = '320';
  iframe.height = '850';
  iframe.title = 'BorsodON test viewport';
  iframe.src = '/';
  const loaded = new Promise(resolve => iframe.addEventListener('load', resolve, { once: true }));
  document.body.append(iframe);
  await loaded;
  const doc = iframe.contentDocument;
  const $ = id => doc.getElementById(id);
  await until(() => $('cards').textContent.includes('Tesztesemény'), 'Successful source did not render');
  assert($('status').textContent.includes('Részleges találatok'), 'Results did not appear before the slow source finished');
  await until(() => $('status').textContent.includes('befejeződött'), 'Sources did not finish');
  await until(() => $('cards').textContent.includes('Tesztvetítés'), 'Cinema did not render via the dedicated Miskolc Worker');
  assert($('count').textContent.includes('2/'), 'Successful source count is wrong');
  const screenings = () => [...$('cards').children].filter(card => card.textContent.includes('Tesztvetítés'));
  assert(screenings().length === 2, 'Cinema showtimes were lost, merged or assigned an incorrect city');
  assert(screenings()[0].textContent.includes('18:30') && screenings()[1].textContent.includes('20:30'),
    'Cinema start times did not survive the Worker and browser pipeline');
  assert($('source-status').textContent.includes('nem érhető el'), 'Failed sources were hidden');
  assert($('municipalities').options.length === 358, 'County dataset did not load');
  $('more-filters').open = true;
  for (const width of [320, 390, 768]) {
    iframe.width = String(width);
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    assert(doc.documentElement.scrollWidth <= width, `Horizontal overflow at ${width}px`);
    for (const id of ['previous', 'next', 'add-place', 'weekend', 'radius', 'sort']) {
      assert($(id).getBoundingClientRect().height >= 44, `${id} has a small hit target at ${width}px`);
    }
    const columns = iframe.contentWindow.getComputedStyle($('cards')).gridTemplateColumns.split(' ').length;
    assert(columns === (width < 640 ? 1 : 2), `Unexpected grid columns at ${width}px`);
  }
  $('place').value = 'Tokaj';
  $('add-place').click();
  await until(() => $('count').textContent.startsWith('0 találat'), 'Municipality filter did not remove the out-of-town result');
  assert($('chosen').textContent.includes('Tokaj'), 'Municipality selection did not persist');
  assert(!$('source-status').textContent.includes('Programradar'), 'Miskolc-only sources were not skipped');
  $('clear').click();
  await until(() => $('cards').textContent.includes('Tesztesemény'), 'Clearing filters did not restore the result');
  $('weekend').click();
  assert($('weekend').getAttribute('aria-pressed') === 'true', 'Weekend selector did not activate');
  await until(() => screenings().length === 4, 'Cinema did not request both weekend days');

  await until(async () => Boolean((await navigator.serviceWorker.getRegistration('/'))?.active),
    'Service worker failed to install');
  const page = await caches.match('/index.html');
  assert(page?.ok && (await caches.match('/data/municipalities.json'))?.ok, 'Offline app shell is incomplete');
  const shellCache = (await caches.keys()).find(key => key.startsWith(`borsodon-shell:${location.origin}/:`));
  assert(shellCache && (await (await caches.open(shellCache)).keys()).every(request => new URL(request.url).origin === location.origin),
    'External source API responses should not be cached by the service worker');
}

function adapters() {
  const geo = geography([['Miskolc', 48.1, 20.78], ['Tarcal', 48.13, 21.34], ['Aggtelek', 48.47, 20.50]]);
  const tests = [
    [mnsz, '<article data-mh="playCard"><div class="col-12"><span>2026. március 28. szombat - 19:00 - KAMARASZÍNHÁZ</span><a href="/hu/eloadasok/teszt">Teszt</a></div><a href="https://example.test/ticket" aria-label="Jegyvásárlás: Teszt">Jegy</a></article>', '2026-03-28T19:00', { venue: 'KAMARASZÍNHÁZ', ticket_url: 'https://example.test/ticket' }],
    [muha, '<article class="program-box"><div class="description"><a href="/program/test"><p><span>2026-03-28</span><span class="time">19:00</span></p><h3>Teszt</h3></a></div></article>', '2026-03-28T19:00'],
    [tisza, '<div class="eb-event-item-grid-default-layout"><a class="eb-event-title" href="/teszt">Teszt</a><div class="eb-event-date-time">2026.03.28 <span class="eb-time">16:30</span></div></div>', '2026-03-28T16:30'],
    [kolor, '<div class="list"><h2>2026. 03. 28. - szombat</h2><div class="program"><div class="program-title"><label class="title">11:00</label><span>| Miskolc</span></div><div class="program-bottom"><a href="/test"><h3>Teszt</h3></a></div></div></div>', '2026-03-28T11:00'],
    [matyo, '<article class="event-box"><time>2026.03.28-30.</time><h3>Teszt</h3></article>', '2026-03-28', { end_datetime: '2026-03-30' }],
    [bukk, '<article class="post-list-item"><a class="item-link" href="/hu/program-reszletek/teszt"><h2>Teszt</h2><div class="details"><div class="timestamp"><i class="fa-clock-o"></i> 2026.03.28. 10:00</div><div class="timestamp"><i class="fa-map-marker"></i> Szent István-barlang</div></div></a></article>', '2026-03-28T10:00', { municipality: 'Miskolc' }],
    [aggtelek, '<main><h1>Teszt</h1><h4>2026. március 28. 10:00</h4><h4>AGGTELEK</h4><h4>Teszt terem</h4><p>Jegyár: 700 Ft</p></main>', '2026-03-28T10:00', { price: '700 Ft' }],
    [zemplen, '<div class="eventon_desc_in"><table><tr><td>Tarcal - Teszt terem</td><td><a href="https://www.zemplenifesztival.hu/teszt/">Teszt</a></td><td>2026. március 28. szombat 20:00</td><td>Koncert</td><td>500 Ft</td></tr></table></div>', '2026-03-28T20:00', { municipality: 'Tarcal' }],
    [county, '<div class="d-desktop"><section class="ContentItemCard_contentItemCardContainer__x"><div class="ContentItemCard_descriptionWrapper__x"><a href="ajanlat-teszt.html"><h2>Teszt</h2></a><p class="Text_menu-button__x">2026.03.28. (szombat)</p><a href="/telepules-tarcal.html">Tarcal</a></div></section></div>', '2026-03-28', { municipality: 'Tarcal' }],
    [tokaj, '<div class="jet-listing-grid__item" data-post-id="1"><h2>2026. március. 28 (szombat), 20.00</h2><div class="musor-card-title"><h2><a href="/musorok/teszt/">Teszt</a></h2></div><a href="https://example.test/ticket">Jegyvásárlás</a></div>', '2026-03-28T20:00', { ticket_url: 'https://example.test/ticket' }],
    [ozd, '<rss xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel><item><title>Március 28. 19:00 – Teszt</title><link>https://example.test/2026/03/27/teszt</link><content:encoded><![CDATA[<p>2026. március 28. (szombat) 18.00</p><p>Helyszín: Teszt terem</p>]]></content:encoded></item></channel></rss>', '2026-03-28T18:00', { venue: 'Teszt terem' }]
  ];
  for (const [parse, body, date, fields] of tests) {
    const [event] = parse(body, geo);
    assert(event?.title === 'Teszt' && event.start_datetime === date, `${parse.name}: incorrect title or date`);
    for (const [field, value] of Object.entries(fields ?? {})) {
      assert(event[field] === value, `${parse.name}: wrong ${field}`);
    }
    const { records, lastPage } = szerencs(JSON.stringify({
      total_pages: 2, events: [
        { title: 'Teszt &amp; műsor', start_date: '2026-03-28 18:00:00', utc_start_date: '2026-03-28 16:00:00', all_day: false },
        { title: 'Többnapos', start_date: '2026-03-28 00:00:00', end_date: '2026-03-29 23:59:59', all_day: true }
      ]
    }));
    assert(lastPage === 2 && records[0].title === 'Teszt & műsor' && records[0].start_datetime === '2026-03-28T18:00:00',
      'Szerencs: published local time or JSON pagination lost');
    assert(records[1].start_datetime === '2026-03-28' && records[1].end_datetime === '2026-03-29',
      'Szerencs: all-day range acquired an artificial time');
    const sample = (title, ticket = '') =>
      `<div class="jet-listing-grid__item" data-post-id="1"><h2>2026. március. 28 (szombat), 20.00</h2>` +
      `<h2>Kiemelt</h2><div class="musor-card-title"><h2><a href="/musorok/teszt/">${title}</a></h2></div>${ticket}</div>`;
    const copies = tokaj(sample('Teszt') + sample('Teszt', '<a href="https://example.test/ticket">Jegyvásárlás</a>'));
    const merged = deduplicate(copies.map(event => normalize(event, { ...sourceList.tokaj, id: 'tokaj' }, geo)));
    assert(merged.length === 1 && merged[0].title === 'Teszt' && merged[0].ticket_url === 'https://example.test/ticket',
      'Tokaj: duplicate card, title, or ticket regression');
    assert(tokaj(sample('Generációs különbségek<br>Szülők két tűz között'))[0].title === 'Generációs különbségek Szülők két tűz között',
      'Line breaks inside titles were collapsed without a space');
  }
}

try {
  adapters();
  await smoke();
  report.textContent = 'PASS: adapters, progressive results, source failure, municipality selection, weekend screenings, responsive layout and offline shell.';
  report.dataset.result = 'pass';
} catch (error) {
  report.textContent = `FAIL: ${error.message}`;
  report.dataset.result = 'fail';
  throw error;
}
