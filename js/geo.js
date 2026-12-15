export function fold(value = '') {
  return String(value ?? '').toLocaleLowerCase('hu').normalize('NFD')
    .replace(/\p{M}/gu, '').replace(/[^\p{L}\d]+/gu, ' ').trim();
}

const aliases = [
  ['Lillafüred', 'Miskolc'], ['Diósgyőr', 'Miskolc'], ['Miskolctapolca', 'Miskolc'],
  ['Széphalom', 'Sátoraljaújhely'], ['Újhuta', 'Háromhuta'],
  ['Tiszaszederkény', 'Tiszaújváros']
];

export function geography(rows) {
  const points = new Map(rows.map(([name, latitude, longitude]) => [name, { latitude, longitude }]));
  const names = new Map([...rows.map(([name]) => [fold(name), name]),
    ...aliases.map(([name, place]) => [fold(name), place])]);
  return {
    points,
    exact: value => names.get(fold(value)) ?? null,
    locate(value) {
      const location = ` ${fold(value)} `;
      const matches = new Set([...names].filter(([key]) => location.includes(` ${key} `)).map(([, name]) => name));
      return matches.size === 1 ? [...matches][0] : null;
    }
  };
}

export function haversine(a, b) {
  if (!a || !b || ![a.latitude, a.longitude, b.latitude, b.longitude].every(Number.isFinite)) return null;
  const rad = degree => degree * Math.PI / 180;
  const dLat = rad(b.latitude - a.latitude), dLon = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, h)));
}
