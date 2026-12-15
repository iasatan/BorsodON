import { loadVisit } from '../site/adapters/visit.js';
import { loadMkk } from '../site/adapters/mkk.js';
import { loadRadar, loadCinema } from '../site/adapters/radar.js';
import { loadLibrary, loadOrchestra, loadSports } from '../site/adapters/official.js';
import { createRequester, discoverSource } from '../site/lib/discovery.js';
import { deduplicate, eventsOnDays } from '../site/lib/events.js';
import { normalize } from './events.js';
import { addDays } from './dates.js';

export const miskolcSources = [
  ['library', 'II. Rákóczi Ferenc Könyvtár', 'https://www.rfmlib.hu', loadLibrary],
  ['mkk', 'Miskolci Kulturális Központ', 'https://miskolcikultkozpont.hu', loadMkk],
  ['visit', 'VisitMiskolc', 'https://www.visitmiskolc.hu', loadVisit],
  ['radar', 'Programradar', 'https://programradar.hu', loadRadar],
  ['cinema', 'Programradar · moziműsor', 'https://programradar.hu', loadCinema],
  ['mso', 'Miskolci Szimfonikus Zenekar', 'https://mso.hu', loadOrchestra],
  ['dvtk', 'DVTK', 'https://dvtk.eu', loadSports]
].map(([id, name, url, load]) => ({ id, name, url, load, municipality: 'Miskolc' }));

export const isMiskolcDay = day => day >= '2000-01-01' && day <= '2100-12-31';

export function collectMiskolc(source, { worker, days, signal, onProgress }) {
  return discoverSource(source, {
    days, signal, onProgress, maxDetails: 12, request: createRequester(worker, 1, signal)
  });
}

export function countyEvents(events, days, geo) {
  const dateTime = (day, time) => day && (time ? `${day}T${time}` : day);
  return eventsOnDays(deduplicate(events), days).map(event => {
    const source = miskolcSources.find(item => item.id === event.sourceId);
    const endDate = event.endDate && ((event.endExclusive && !event.endTime) || event.endTime === '00:00')
      ? addDays(event.endDate, -1) : event.endDate;
    const endTime = endDate === event.endDate ? event.endTime : null;
    const converted = normalize({
      id: event.id, title: event.title, description: event.description,
      start_datetime: dateTime(event.startDate, event.startTime), end_datetime: dateTime(endDate, endTime),
      venue: event.venue, address: event.address, category: event.category, price: event.price,
      is_free: event.isFree, indoor_outdoor: event.environment, family_friendly: event.familyFriendly,
      image_url: event.imageUrl, ticket_url: event.ticketUrl, source_url: event.sourceUrl, status: event.status
    }, source, geo, event.verifiedAt);
    return {
      ...converted, status: event.status === 'postponed' ? 'postponed' : converted.status,
      sources: event.sources.map(link => ({
        id: miskolcSources.find(item => item.name === link.name).id,
        name: link.name, url: link.url, last_verified: link.verifiedAt
      }))
    };
  });
}
