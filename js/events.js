import { stamp, overlaps } from './dates.js';
import { fold } from './geo.js';

export const categories = ['Koncert', 'Színház', 'Mozi', 'Családi', 'Gasztronómia', 'Sport',
  'Kiállítás', 'Fesztivál', 'Közösségi', 'Természet', 'Kirándulás', 'Vásár', 'Egyéb'];

export const clean = value => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() || null : null;

export function safeUrl(value, base) {
  if (!clean(value)) return null;
  try {
    const url = new URL(value.trim(), base);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    return null;
  }
}

export function classify(value) {
  const text = fold(value);
  return categories.find(item => text === fold(item)) ??
    [
      ['Mozi', /mozi|filmvetites/], ['Színház', /szinhaz|vigjatek|musical/],
      ['Koncert', /koncert|hangverseny|elo zene/], ['Családi', /gyerek|gyermek|csaladi/],
      ['Gasztronómia', /gasztro|borkostolo/], ['Sport', /sport|bajnoki/],
      ['Kiállítás', /kiallitas|tarlat/], ['Fesztivál', /fesztival/],
      ['Közösségi', /kozosseg/], ['Kirándulás', /kirandulas|tura/],
      ['Természet', /termeszet/], ['Vásár', /vasar|borze/]
    ].find(([, pattern]) => pattern.test(text))?.[0] ?? null;
}

export function normalize(raw, source, geo, verified) {
  const title = clean(raw.title);
  const start = stamp(raw.start_datetime);
  const candidateEnd = stamp(raw.end_datetime);
  const end = candidateEnd && candidateEnd >= (candidateEnd.length === 10 ? start?.slice(0, 10) : start)
    ? candidateEnd : null;
  const municipality = geo.exact(raw.municipality) ?? (!raw.municipality
    ? source.municipality ?? geo.locate(raw.address) ?? geo.locate(raw.venue)
    : null);
  const sourceUrl = safeUrl(raw.source_url, source.url) ?? source.url;
  if (!title || !start || !municipality) return null;
  const venue = clean(raw.venue);
  const naturalId = [title, venue].map(fold).join(':');
  return {
    id: `${source.id}:${raw.id ?? naturalId}:${start}:${municipality}`,
    title, description: clean(raw.description)?.slice(0, 260) ?? null,
    start_datetime: start, end_datetime: end, municipality, venue, address: clean(raw.address),
    latitude: Number.isFinite(raw.latitude) && Math.abs(raw.latitude) <= 90 ? raw.latitude : null,
    longitude: Number.isFinite(raw.longitude) && Math.abs(raw.longitude) <= 180 ? raw.longitude : null,
    category: classify(raw.category) ?? classify(title), price: clean(raw.price),
    is_free: typeof raw.is_free === 'boolean' ? raw.is_free : null,
    indoor_outdoor: ['indoor', 'outdoor'].includes(raw.indoor_outdoor) ? raw.indoor_outdoor : null,
    family_friendly: typeof raw.family_friendly === 'boolean' ? raw.family_friendly : null,
    image_url: safeUrl(raw.image_url, source.url), source_name: source.name, source_url: sourceUrl,
    ticket_url: safeUrl(raw.ticket_url, source.url), last_verified: verified,
    status: raw.status === 'cancelled' || /\b(elmarad|elmaradt|torolve|canceled|cancelled)\b/.test(fold(title)) ? 'cancelled' : null,
    sources: [{ id: source.id, name: source.name, url: sourceUrl, last_verified: verified }]
  };
}

export function onDays(events, days) {
  return events.filter(event => days.some(day => overlaps(event, day)));
}

export function deduplicate(events) {
  const unique = new Map(), identities = new Map();
  for (const event of events) {
    const occurrence = [fold(event.title), event.start_datetime.slice(0, 16), event.municipality, fold(event.venue)].join('|');
    const precise = event.venue && event.start_datetime.length > 10;
    const key = unique.has(event.id) ? event.id : (precise ? identities.get(occurrence) : null) ?? event.id;
    const first = unique.get(key);
    if (!first) {
      unique.set(key, event);
      if (precise) identities.set(occurrence, key);
      continue;
    }
    const merged = { ...first };
    for (const field of Object.keys(first)) merged[field] ??= event[field];
    merged.last_verified = [first.last_verified, event.last_verified].filter(Boolean).sort().at(-1) ?? null;
    if (event.status === 'cancelled') merged.status = 'cancelled';
    else if (event.status === 'postponed' && merged.status !== 'cancelled') merged.status = 'postponed';
    const links = new Map([...first.sources, ...event.sources].map(link => [`${link.id}|${link.url}`, link]));
    merged.sources = [...links.values()];
    unique.set(key, merged);
  }
  return [...unique.values()];
}
