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

/** Every pb:* key and its raw JSON value (for backups). */
export function exportAll(): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const add = (k: string, raw: string | null) => {
    if (raw == null || !k.startsWith('pb:') || k === 'pb:__probe') return;
    try {
      out[k] = JSON.parse(raw);
    } catch {
      out[k] = raw;
    }
  };
  if (backend) for (let i = 0; i < backend.length; i++) { const k = backend.key(i); if (k) add(k, backend.getItem(k)); }
  for (const [k, v] of mem) if (!(k in out)) add(k, v);
  return out;
}

/** Replace all pb:* keys with those in `data` (keys must start with "pb:"). Returns how many were written. */
export function importAll(data: Record<string, unknown>, { clear = true } = {}): number {
  const keys = Object.keys(data).filter((k) => k.startsWith('pb:'));
  if (!keys.length) throw new Error('No Parlour Bot data found in that file.');
  if (clear) {
    const old = Object.keys(exportAll());
    old.forEach((k) => remove(k.slice(3)));
  }
  keys.forEach((k) => save(k.slice(3), data[k]));
  return keys.length;
}
