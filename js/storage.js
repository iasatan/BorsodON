const prefix = 'borsodon:v1:';
const memory = new Map();
const maxEntries = 48;
const staleLimit = 24 * 60 * 60_000;
let warned = false;

function storageWarning(error) {
  if (!warned) console.warn('A helyi gyorsítótár nem érhető el:', error);
  warned = true;
}

export function readCache(key) {
  let value = memory.get(key);
  if (!value) {
    try {
      value = JSON.parse(localStorage.getItem(prefix + key) ?? 'null');
    } catch (error) {
      storageWarning(error);
    }
  }
  return value && Array.isArray(value.events) && Date.now() - value.savedAt < staleLimit ? value : null;
}

export function writeCache(key, events) {
  const cached = { savedAt: Date.now(), events };
  memory.delete(key);
  memory.set(key, cached);
  if (memory.size > maxEntries) memory.delete(memory.keys().next().value);
  try {
    const keys = Object.keys(localStorage).filter(name => name.startsWith(prefix) && name !== prefix + key);
    const oldestFirst = keys.map(name => [name, JSON.parse(localStorage.getItem(name))?.savedAt ?? 0])
      .sort((a, b) => a[1] - b[1]);
    while (oldestFirst.length >= maxEntries || (oldestFirst.length && Date.now() - oldestFirst[0][1] >= staleLimit)) {
      localStorage.removeItem(oldestFirst.shift()[0]);
    }
    localStorage.setItem(prefix + key, JSON.stringify(cached));
  } catch (error) {
    storageWarning(error);
  }
  return cached;
}
