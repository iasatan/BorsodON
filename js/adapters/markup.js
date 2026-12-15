import { validDay, stamp } from '../dates.js';
import { clean } from '../events.js';
import { fold } from '../geo.js';

export function html(value) {
  const template = document.createElement('template');
  // textContent ignores <br>, which would glue adjacent title lines together. Upstream inline styles are
  // never used and would only trigger CSP violation reports, so they are removed before parsing.
  template.innerHTML = value
    .replace(/<style\b[\s\S]*?<\/style\s*>/gi, '')
    .replace(/(<[a-z][^>]*?)\sstyle\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '$1')
    .replace(/<br\s*\/?>/gi, ' $&');
  return template.content;
}

export const text = (node, selector) => clean((selector ? node?.querySelector(selector) : node)?.textContent);
export const attr = (node, selector, name = 'href') => node.querySelector(selector)?.getAttribute(name);
export const pad = number => String(number).padStart(2, '0');
const months = 'januar februar marcius aprilis majus junius julius augusztus szeptember oktober november december'.split(' ');
export const monthNumber = value => months.indexOf(fold(value)) + 1;
const timePattern = /(?:^|\s)((?:[01]?\d|2[0-3]))[:.]([0-5]\d)(?![\d.])/;

export function time(value) {
  const match = timePattern.exec(value ?? '');
  return match ? `${pad(match[1])}:${match[2]}` : null;
}

export const at = (day, clock) => day && (clock ? `${day}T${clock}` : day);

export function numericDate(value) {
  const match = /^(\d{4})[.-]\s*(\d{1,2})[.-]\s*(\d{1,2})\.?(?!\d)/.exec(value ?? '');
  if (!match) return null;
  const day = `${match[1]}-${pad(match[2])}-${pad(match[3])}`;
  if (!validDay(day)) return null;
  return { day, rest: value.slice(match[0].length).trim() };
}

export function writtenDate(value) {
  const match = /^(\d{4})\.\s+(\p{L}+)\.?\s+(\d{1,2})(?:\.(?!\d)|(?=\s|\())/u.exec(value ?? '');
  if (!match) return null;
  const day = `${match[1]}-${pad(monthNumber(match[2]))}-${pad(match[3])}`;
  return validDay(day) ? at(day, time(value.slice(match[0].length))) : null;
}

export function cards(root, selector, parser, emptySelector) {
  const nodes = [...root.querySelectorAll(selector)];
  if (!nodes.length && (!emptySelector || !root.querySelector(emptySelector))) throw new Error('Ismeretlen forrásformátum');
  const records = nodes.map(parser);
  if (nodes.length && !records.some(record => record?.title && stamp(record.start_datetime))) {
    throw new Error('Nem olvasható eseményidőpont a forrásban');
  }
  return records.filter(Boolean);
}
