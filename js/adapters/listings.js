import { validDay } from '../dates.js';
import { fold } from '../geo.js';
import { at, attr, cards, html, numericDate, text, time, writtenDate } from './markup.js';

export const muha = body => cards(html(body), 'article.program-box', card => ({
  title: text(card, 'h3'), start_datetime: at(numericDate(text(card, '.description p span'))?.day, time(text(card, '.time'))),
  category: text(card, '.category'), description: text(card, '.description p:nth-of-type(2)'),
  source_url: attr(card, 'a[href^="/program/"]'), image_url: attr(card, 'img.main-img', 'src')
}));

export const mnsz = body => cards(html(body), 'article[data-mh="playCard"]', card => {
  const [date, clock, venue] = (text(card, '.col-12 > span') ?? '').split(/\s+-\s+/);
  const title = text(card, 'a[href*="/hu/eloadasok/"]');
  return {
    title, start_datetime: at(writtenDate(date), time(clock)), venue, category: 'Színház',
    source_url: attr(card, 'a[href*="/hu/eloadasok/"]'), ticket_url: attr(card, 'a[href][aria-label^="Jegyvásárlás:"]')
  };
});

export const tisza = body => cards(html(body), '.eb-event-item-grid-default-layout', card => {
  const date = numericDate(text(card, '.eb-event-date-time'));
  const category = text(card, '.eb-event-main-category');
  return {
    title: text(card, '.eb-event-title'), start_datetime: at(date?.day, time(text(card, '.eb-time'))),
    category, family_friendly: fold(category) === 'gyerekeknek' ? true : null,
    venue: text(card, '.eb-event-location'), description: text(card, '.eb-event-short-description'),
    source_url: attr(card, 'a.eb-event-title'), image_url: attr(card, 'img.eb-event-thumb', 'src')
  };
});

export const kolor = (body, geo) => cards(html(body), '.list .program', card => {
  const location = text(card, '.program-title > span')?.replace(/^\|\s*/, '');
  const date = numericDate(text(card.closest('.list'), 'h2'));
  return {
    title: text(card, 'h3'), start_datetime: at(date?.day, time(text(card, 'label.title'))),
    municipality: geo.exact(location), venue: text(card, '.program-title p.title'),
    description: text(card, '.program-bottom > p'), category: text(card, '.category-label'),
    source_url: attr(card, '.program-bottom > a')
  };
});

export const matyo = body => cards(html(body), 'article.event-box', card => {
  const date = numericDate(text(card, 'time'));
  const last = /^[-–]\s*(\d{2})\.?$/.exec(date?.rest);
  const end = last && `${date.day.slice(0, 8)}${last[1]}`;
  if (date?.rest && (!end || !validDay(end))) return null;
  return { title: text(card, 'h3'), start_datetime: date?.day, end_datetime: end, venue: text(card, 'p i') };
});

export const tokaj = body => cards(html(body), '.jet-listing-grid__item:has(a[href*="/musorok/"])', card => {
  const headings = [...card.querySelectorAll('h2, h3')].map(node => text(node)).filter(Boolean);
  const date = headings.map(writtenDate).find(Boolean);
  const title = text(card, '.musor-card-title a[href*="/musorok/"]');
  const links = [...card.querySelectorAll('a[href]')];
  return {
    id: card.dataset.postId, title, start_datetime: date, image_url: attr(card, 'img', 'src'),
    source_url: attr(card, '.musor-card-title a[href*="/musorok/"]'),
    ticket_url: links.find(link => fold(text(link)) === 'jegyvasarlas')?.getAttribute('href')
  };
});

export const bukk = (body, geo) => cards(html(body), 'article.post-list-item:has(a[href*="/program-reszletek/"])', card => {
  const date = numericDate(text(card, '.timestamp:has(.fa-clock-o)'));
  const venue = text(card, '.timestamp:has(.fa-map-marker)');
  const known = { 'bukki csillagda': 'Répáshuta', 'szent istvan barlang': 'Miskolc' };
  const details = card.querySelector('.details');
  const description = details && [...details.childNodes]
    .filter(node => node.nodeType === 3 || ['P', 'STRONG'].includes(node.nodeName))
    .map(node => node.textContent.trim()).join(' ');
  return {
    title: text(card, 'h2'), start_datetime: at(date?.day, time(date?.rest)),
    category: 'Természet', description, venue, municipality: known[fold(venue)] ?? geo.locate(venue),
    source_url: attr(card, '.item-link'), image_url: attr(card, '.image img', 'src'),
    status: /^elmarad\b/i.test(description?.trim()) ? 'cancelled' : null
  };
});

export const aggtelek = (body, geo) => {
  const root = html(body);
  const title = text(root, 'h1');
  const headings = [...root.querySelectorAll('h4')];
  const index = headings.findIndex(node => writtenDate(text(node)));
  if (!title || index < 0) throw new Error('Az aggteleki esemény adatai nem olvashatók');
  const price = text(root, 'main')?.match(/Jegyár:\s*([\d\s]+ Ft)(?!\w)/)?.[1]?.trim();
  return [{
    title, start_datetime: writtenDate(text(headings[index])),
    municipality: geo.exact(text(headings[index + 1])), venue: text(headings[index + 2]),
    price, is_free: price ? false : null
  }];
};

export const zemplen = (body, geo) => cards(html(body), '.eventon_desc_in tr:has(a[href*="zemplenifesztival.hu"])', row => {
  const [place, title, date, category, price] = row.cells;
  const venue = text(place);
  const cost = text(price);
  return {
    title: text(title), start_datetime: writtenDate(text(date)), category: text(category), venue,
    municipality: geo.locate(venue), source_url: attr(row, 'td:nth-child(2) a'),
    price: cost, is_free: cost ? (/\bFt\b/.test(cost) ? false : fold(cost) === 'ingyenes' ? true : null) : null
  };
});

export const county = (body, geo) => cards(html(body), '.d-desktop section[class*="ContentItemCard_contentItemCardContainer"]', card => {
  const details = card.querySelector('[class*="ContentItemCard_descriptionWrapper"]');
  const date = numericDate(text(details, 'p[class*="Text_menu-button"]'));
  const location = details?.querySelector('a[href^="/telepules-"]');
  const title = text(details, 'h2');
  if (!details || !date || !title) return null;
  const range = /[-–]\s*(\d{4})[.-]/.test(date.rest);
  // A listing range on this site can represent opening hours or a compilation.
  return {
    title, start_datetime: range ? null : at(date.day, time(date.rest)), municipality: geo.exact(text(location)),
    description: text(details, '[class*="ContentItemCard_descriptionText"]'), source_url: attr(details, 'a[href^="ajanlat-"]'),
    ticket_url: [...card.querySelectorAll('a[href]')]
      .find(link => text(link) === 'Megvásárolom a jegyeket')?.getAttribute('href'),
    image_url: attr(card, 'img', 'src')
  };
});
