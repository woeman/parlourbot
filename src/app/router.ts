import { createStore } from '@/core/store';

export type Route =
  | { name: 'home' }
  | { name: 'room'; room: string }
  | { name: 'play'; game: string; tutorial?: boolean }
  | { name: 'profiles' }
  | { name: 'stats' }
  | { name: 'ratings' }
  | { name: 'settings' };

export function parse(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  switch (parts[0]) {
    case 'room': return { name: 'room', room: parts[1] ?? 'puzzle' };
    case 'play': return { name: 'play', game: parts[1] ?? '', tutorial: parts[2] === 'tutorial' };
    case 'profiles': return { name: 'profiles' };
    case 'stats': return { name: 'stats' };
    case 'ratings': return { name: 'ratings' };
    case 'settings': return { name: 'settings' };
    default: return { name: 'home' };
  }
}

export const routeStore = createStore<Route>(parse(location.hash));
window.addEventListener('hashchange', () => {
  routeStore.set(parse(location.hash));
  window.scrollTo(0, 0);
});

export function go(path: string) {
  location.hash = path.startsWith('#') ? path : '#/' + path.replace(/^\//, '');
}
export function back(fallback = '') {
  if (history.length > 1 && document.referrer !== '' ) history.back();
  else go(fallback);
}
