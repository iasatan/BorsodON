type SourceType = 'html' | 'json' | 'xml' | 'calendar';
type Route = { target: URL; type: SourceType };

const fixed = new Map<string, [string, SourceType]>([
  ['visit:list', ['https://www.visitmiskolc.hu/hu/esemenyek', 'html']],
  ['visit:feed', ['https://www.visitmiskolc.hu/hu/esemenyek/rss.xml', 'xml']],
  ['mkk:list', ['https://miskolcikultkozpont.hu/programok', 'html']],
  ['radar:list', ['https://programradar.hu/programok/miskolc', 'html']],
  ['library:feed', ['https://www.rfmlib.hu/events/?ical=1', 'calendar']],
  ['mso:list', ['https://mso.hu/koncertnaptar', 'html']],
  ['dvtk:list', ['https://dvtk.eu/merkozesek', 'html']]
]);

export function miskolcRoute(params: URLSearchParams, validDay: (day: string) => boolean): Route | null {
  const keys = [...params.keys()];
  if (new Set(keys).size !== keys.length) return null;
  const id = `${params.get('source')}:${params.get('resource')}`;
  const exactly = (...extra: string[]) =>
    keys.length === extra.length + 2 && extra.every(key => params.has(key));
  const direct = fixed.get(id);
  if (direct && exactly()) return { target: new URL(direct[0]), type: direct[1] };

  const slug = params.get('slug') ?? '';
  if (exactly('slug')) {
    if (id === 'radar:detail' && /^[a-f0-9]{16}$/.test(slug)) {
      return { target: new URL(`https://programradar.hu/api/events/${slug}`), type: 'json' };
    }
    if (/^[a-z0-9()_-]{1,180}$/.test(slug)) {
      if (id === 'visit:detail') return { target: new URL(`https://www.visitmiskolc.hu/hu/esemenyek/${slug}`), type: 'html' };
      if (id === 'mkk:detail') return { target: new URL(`https://miskolcikultkozpont.hu/program/${slug}`), type: 'html' };
    }
  }

  const date = params.get('date') ?? '';
  if (!validDay(date) || date < '2000-01-01' || date > '2100-12-31') return null;
  if (id === 'cinema:calendar' && exactly('date')) {
    return { target: new URL(`https://programradar.hu/api/mozi?tol=${date}&ig=${date}`), type: 'json' };
  }
  const page = params.get('page') ?? '0';
  if (id === 'mkk:calendar' && (exactly('date') || exactly('date', 'page')) && /^[0-7]$/.test(page)) {
    const target = new URL('https://miskolcikultkozpont.hu/get-programs-ajax');
    target.search = new URLSearchParams({ 'filterParams[startDate]': date, 'filterParams[endDate]': date, offset: page }).toString();
    return { target, type: 'html' };
  }
  return null;
}

export const miskolcAgent = 'MiskolcProgramok/1.0';

type Rule = { allow: boolean; pattern: string };
type Group = { agents: string[]; rules: Rule[]; delay: number };

export function robotsPolicy(text: string, url: URL) {
  const groups: Group[] = [];
  let group: Group = { agents: [], rules: [], delay: 0 };
  let hasDirectives = false;
  for (const raw of text.split(/\r?\n/)) {
    const match = /^([^:]+):\s*(.*)$/.exec(raw.replace(/#.*$/, '').trim());
    if (!match) continue;
    const key = match[1].trim().toLowerCase(), value = match[2].trim();
    if (key === 'user-agent') {
      if (hasDirectives) {
        groups.push(group);
        group = { agents: [], rules: [], delay: 0 };
        hasDirectives = false;
      }
      if (value) group.agents.push(value.toLowerCase());
    } else if (group.agents.length && ['allow', 'disallow', 'crawl-delay'].includes(key)) {
      hasDirectives = true;
      if (key === 'crawl-delay') {
        const delay = Number(value);
        if (Number.isFinite(delay) && delay >= 0) group.delay = Math.max(group.delay, delay);
      } else if (value) group.rules.push({ allow: key === 'allow', pattern: value });
    }
  }
  if (group.agents.length) groups.push(group);
  const agent = miskolcAgent.toLowerCase();
  const specificity = (entry: Group) => Math.max(-1, ...entry.agents.map(name =>
    name === '*' ? 0 : agent.startsWith(name) ? name.length : -1));
  const max = Math.max(-1, ...groups.map(specificity));
  const selected = max < 0 ? [] : groups.filter(entry => specificity(entry) === max);
  let winner: Rule & { length: number } | undefined;
  for (const rule of selected.flatMap(entry => entry.rules)) {
    const end = rule.pattern.endsWith('$');
    const parts = (end ? rule.pattern.slice(0, -1) : rule.pattern).split('*');
    const length = parts.join('').length;
    const pattern = parts.map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*');
    if (new RegExp(`^${pattern}${end ? '$' : ''}`).test(url.pathname + url.search) &&
        (!winner || length > winner.length || (length === winner.length && rule.allow))) {
      winner = { ...rule, length };
    }
  }
  return { allowed: winner?.allow ?? true, delay: Math.max(1, ...selected.map(entry => entry.delay)) };
}
