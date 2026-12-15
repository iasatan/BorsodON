const budapest = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Budapest', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
});

export function validDay(day) {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(`${day}T00:00:00Z`);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === day;
}

export function localStamp(date) {
  return budapest.format(date).replace(' ', 'T');
}

export const today = (now = new Date()) => localStamp(now).slice(0, 10);

export function addDays(day, offset) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export function weekend(day) {
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
  const saturday = addDays(day, weekday === 0 ? -1 : 6 - weekday);
  return [saturday, addDays(saturday, 1)];
}

export function stamp(value) {
  const match = typeof value === 'string' &&
    /^(\d{4}-\d{2}-\d{2})(?:T((?:[01]\d|2[0-3]):[0-5]\d)(:[0-5]\d)?(?:\.\d+)?(Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)?)?$/.exec(value);
  if (!match || !validDay(match[1])) return null;
  if (match[4]) return localStamp(new Date(value));
  return match[2] ? `${match[1]}T${match[2]}${match[3] || ':00'}` : match[1];
}

export function overlaps(event, day) {
  const start = event.start_datetime;
  const end = event.end_datetime;
  return start.slice(0, 10) <= day && (!end
    ? start.slice(0, 10) === day
    : end.length === 10 ? end >= day : end > `${day}T00:00:00` || start.slice(0, 10) === day);
}
