import { at, html, monthNumber, pad, text, writtenDate } from './markup.js';
import { clean } from '../events.js';

export function cityPage(body, page) {
  const { events } = JSON.parse(body);
  if (!Array.isArray(events?.data) || events.current_page !== page ||
      !Number.isInteger(events.last_page) || events.last_page < 1) throw new Error('Ismeretlen miskolci JSON-formátum');
  return {
    lastPage: events.last_page,
    records: events.data.map(item => {
      const timed = !item.all_day && !(item.start_time === '00:00:00' && item.end_time === '00:00:00');
      return {
        id: item.id, title: item.title, start_datetime: at(item.date, timed ? item.start_time : null),
        end_datetime: timed && item.end_time && item.end_time > item.start_time ? at(item.date, item.end_time) : null,
        venue: Array.isArray(item.location) ? item.location.map(x => x.name).filter(Boolean).join(' | ') : null,
        status: item.status === 'cancelled' || item.status === 'canceled' ? 'cancelled' : null,
        image_url: item.image_url, source_url: item.url
      };
    })
  };
}

export function szerencs(body) {
  const { events, total_pages: lastPage } = JSON.parse(body);
  if (!Array.isArray(events) || !Number.isInteger(lastPage) || lastPage < 0 ||
      (events.length && !lastPage)) throw new Error('Ismeretlen szerencsi JSON-formátum');
  return {
    lastPage,
    records: events.map(item => {
      const local = value => typeof value === 'string'
        ? item.all_day ? value.slice(0, 10) : value.replace(' ', 'T')
        : null;
      const price = item.cost && text(html(item.cost));
      const cost = item.cost_details?.values;
      return {
        id: item.id, title: text(html(item.title ?? '')),
        description: text(html(item.excerpt || item.description || '')),
        start_datetime: local(item.start_date), end_datetime: local(item.end_date),
        municipality: clean(item.venue?.city), venue: item.venue?.venue, address: item.venue?.address,
        price, is_free: /^\s*(?:ingyenes|free)\s*$/i.test(price ?? '') ? true
          : Array.isArray(cost) && cost.length && cost.every(value => Number(value) > 0) ? false : null,
        image_url: item.image?.url, source_url: item.url,
        status: item.event_status === 'cancelled' || item.event_status === 'canceled' ? 'cancelled' : null,
        category: Array.isArray(item.categories) ? item.categories.map(category => category.name).join(' ') : null
      };
    })
  };
}

export function ozd(body) {
  const xml = new DOMParser().parseFromString(body, 'application/xml');
  if (!xml.querySelector('rss > channel') || xml.querySelector('parsererror')) throw new Error('Érvénytelen RSS');
  const items = [...xml.querySelectorAll('channel > item')];
  const rows = items.flatMap(item => {
    const heading = text(item, 'title');
    const title = /^(\p{L}+)\s+(\d{1,2})\.\s+(\d{1,2}:\d{2})\s*[–-]\s*(.+)$/u.exec(heading);
    if (!title) return [];
    const month = monthNumber(title[1]);
    if (!month) return [];
    const content = item.getElementsByTagNameNS('http://purl.org/rss/1.0/modules/content/', 'encoded')[0]?.textContent;
    const paragraphs = [...html(content ?? '').querySelectorAll('p')].map(node => text(node)).filter(Boolean);
    const explicit = paragraphs.map(line => line.match(/\b\d{4}\.\s+\p{L}+\s+\d{1,2}\..*?(?:\d{1,2}[:.]\d{2})/u)?.[0])
      .map(value => value && writtenDate(value)).find(value => value?.slice(5, 10) === `${pad(month)}-${pad(title[2])}`);
    if (!explicit) return [];
    const venue = paragraphs.find(line => /^Helyszín:/i.test(line))?.replace(/^Helyszín:\s*/i, '');
    const price = paragraphs.find(line => /^Jegyek kaphatók|^Jegyár:/i.test(line))?.match(/\b\d[\d ]* Ft\b/)?.[0];
    return [{
      title: title[4], start_datetime: explicit, price, is_free: price ? false : null,
      venue, category: [...item.querySelectorAll('category')].map(node => text(node)).join(' '),
      description: clean(paragraphs.find(line => line.length > 65 && !line.startsWith('A bejegyzés'))),
      source_url: text(item, 'link')
    }];
  });
  return rows;
}
