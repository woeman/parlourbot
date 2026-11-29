// Tiny versioned localStorage wrapper. Every key is namespaced with "pb:".
// Falls back to an in-memory map when storage is unavailable (private mode, tests).
const mem = new Map<string, string>();

function ls(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const k = 'pb:__probe';
    localStorage.setItem(k, '1');
    localStorage.removeItem(k);
    return localStorage;
  } catch {
    return null;
  }
}
const backend = ls();

export function load<T>(key: string, fallback: T): T {
  try {
    const raw = backend ? backend.getItem('pb:' + key) : mem.get('pb:' + key) ?? null;
    if (raw == null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function save<T>(key: string, value: T): void {
  const raw = JSON.stringify(value);
  try {
    if (backend) backend.setItem('pb:' + key, raw);
    else mem.set('pb:' + key, raw);
  } catch {
    mem.set('pb:' + key, raw);
  }
}

export function remove(key: string): void {
  try {
    backend?.removeItem('pb:' + key);
  } catch {
    /* ignore */
  }
  mem.delete('pb:' + key);
}
