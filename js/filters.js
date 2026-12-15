import { fold, haversine } from './geo.js';
import { overlaps } from './dates.js';

export function displayDay(event, days) {
  return days.find(day => overlaps(event, day));
}

export function filterEvents(events, criteria, places, days) {
  const query = fold(criteria.query).split(' ').filter(Boolean);
  const textOrder = new Intl.Collator('hu');
  const timeOrder = (a, b) => {
    const key = event => {
      const date = displayDay(event, days);
      return `${date}T${event.start_datetime.startsWith(date) ? event.start_datetime.slice(11) || '99' : '00:00'}`;
    };
    return key(a).localeCompare(key(b));
  };
  return events.map(event => ({
    ...event,
    distance: haversine(places.get(criteria.reference),
      event.latitude != null && event.longitude != null ? event : places.get(event.municipality))
  })).filter(event =>
    (!criteria.places.size || criteria.places.has(event.municipality)) &&
    (!criteria.radius || (event.distance != null && event.distance <= criteria.radius)) &&
    (!criteria.categories.size || criteria.categories.has(event.category ?? 'Egyéb')) &&
    (criteria.free === '' || event.is_free === (criteria.free === 'yes')) &&
    (criteria.family === '' || event.family_friendly === (criteria.family === 'yes')) &&
    (!criteria.setting || event.indoor_outdoor === criteria.setting) &&
    query.every(word => fold([event.title, event.description, event.municipality, event.venue].join(' ')).includes(word))
  ).sort((a, b) => {
    const order = criteria.sort === 'distance' ? (a.distance ?? Infinity) - (b.distance ?? Infinity)
      : criteria.sort === 'place' ? textOrder.compare(a.municipality, b.municipality)
      : criteria.sort === 'category' ? textOrder.compare(a.category ?? 'Egyéb', b.category ?? 'Egyéb') : 0;
    return order || timeOrder(a, b) || textOrder.compare(a.title, b.title) || a.id.localeCompare(b.id);
  });
}
