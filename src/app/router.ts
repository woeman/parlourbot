import { createStore } from '@/core/store';

export type Route =
  | { name: 'home' }
  | { name: 'room'; room: string }
  | { name: 'play'; game: string; tutorial?: boolean; daily?: boolean }
  | { name: 'profiles' }
  | { name: 'stats' }
  | { name: 'ratings' }
  | { name: 'settings' }
  | { name: 'trophies' }
  | { name: 'leaderboard' }
  | { name: 'almanac'; game?: string }
  | { name: 'tournament' }
  | { name: 'wardrobe' }
  | { name: 'changelog' }
  | { name: 'credits' };

export function parse(hash: string): Route {
  const [path, query = ''] = hash.replace(/^#\/?/, '').split('?');
  const parts = path.split('/').filter(Boolean);
  const q = new URLSearchParams(query);
  switch (parts[0]) {
    case 'room': return { name: 'room', room: parts[1] ?? 'puzzle' };
    case 'play': {
      const daily = q.get('daily') === '1' || q.get('daily') === 'true';
      return { name: 'play', game: parts[1] ?? '', tutorial: parts[2] === 'tutorial', ...(daily ? { daily } : {}) };
    }
    case 'profiles': return { name: 'profiles' };
    case 'stats': return { name: 'stats' };
    case 'ratings': return { name: 'ratings' };
    case 'settings': return { name: 'settings' };
    case 'trophies': return { name: 'trophies' };
    case 'leaderboard': return { name: 'leaderboard' };
    case 'almanac': return parts[1] ? { name: 'almanac', game: parts[1] } : { name: 'almanac' };
    case 'tournament': return { name: 'tournament' };
    case 'wardrobe': return { name: 'wardrobe' };
    case 'changelog': return { name: 'changelog' };
    case 'credits': return { name: 'credits' };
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
