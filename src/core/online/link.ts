// Which local players are on which online group, and keeping their scores there up to date.
import { load, save } from '@/core/storage';
import { createStore } from '@/core/store';
import { allGames } from '@/core/registry';
import { onResult, profilesStore, readData } from '@/core/profiles';
import { api, OnlineError } from './api';
import { buildSnapshot } from './snapshot';
import { onlineConfigured } from './config';

export interface Link {
  code: string;
  groupName: string;
  /** this player's id on the board (a UUID made on this device) */
  player: string;
  /** proves this device owns that player; never shown */
  secret: string;
  lastPush?: number;
  dirty?: boolean;
  lastError?: string;
}
const KEY = 'online:links';
export const linksStore = createStore<Record<string, Link>>(load(KEY, {}));
const put = (next: Record<string, Link>) => { save(KEY, next); linksStore.set(next); };
export const linkFor = (profileId: string | null | undefined): Link | null => (profileId ? linksStore.get()[profileId] ?? null : null);

function randomHex(bytes: number): string {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function uuid(): string {
  const h = randomHex(16).split('');
  h[12] = '4';
  h[16] = '89ab'[parseInt(h[16], 16) & 3];
  const s = h.join('');
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}

const version = (import.meta.env?.VITE_APP_VERSION as string | undefined) ?? undefined;

/** Upload one local player's scores. Throws OnlineError; also records it on the link. */
export async function pushProfile(profileId: string): Promise<void> {
  const link = linkFor(profileId);
  const prof = profilesStore.get().find((p) => p.id === profileId);
  if (!link || !prof) return;
  const snap = buildSnapshot(allGames(), readData(profileId), version);
  try {
    await api.push({ code: link.code, player: link.player, secret: link.secret, name: prof.name.slice(0, 24) || 'Anonymous', colour: /^#[0-9a-f]{6}$/i.test(prof.colour) ? prof.colour : '#777777', avatar: prof.avatar | 0, overall: snap.overall, games: snap.games });
    const cur = linksStore.get();
    if (cur[profileId]) put({ ...cur, [profileId]: { ...cur[profileId], lastPush: Date.now(), dirty: false, lastError: undefined } });
  } catch (e) {
    const cur = linksStore.get();
    if (cur[profileId]) put({ ...cur, [profileId]: { ...cur[profileId], dirty: true, lastError: e instanceof Error ? e.message : String(e) } });
    throw e;
  }
}

/** Put a local player on a group (by code), uploading their scores straight away. */
export async function joinGroup(profileId: string, code: string): Promise<Link> {
  const info = await api.groupInfo(code);
  if (!info) throw new OnlineError('No group has that code. Check it, or ask whoever gave it to you.');
  const link: Link = { code: info.code, groupName: info.name, player: uuid(), secret: randomHex(24) };
  put({ ...linksStore.get(), [profileId]: link });
  try {
    await pushProfile(profileId);
  } catch (e) {
    const { [profileId]: _gone, ...rest } = linksStore.get();
    put(rest);
    throw e;
  }
  return linksStore.get()[profileId];
}

/** Start a new group and put this local player on it. Returns the new code. */
export async function createGroup(profileId: string, name: string): Promise<Link> {
  const code = await api.createGroup(name.trim());
  return joinGroup(profileId, code);
}

/** Take a local player off their group's board. */
export async function leaveGroup(profileId: string): Promise<void> {
  const link = linkFor(profileId);
  if (!link) return;
  try { await api.leave(link.player, link.secret); } catch (e) {
    // unreachable: keep the link so they can try again; any other answer means the server no longer has them
    if (!(e instanceof OnlineError) || e.offline) throw e;
  }
  const { [profileId]: _gone, ...rest } = linksStore.get();
  put(rest);
}

const timers = new Map<string, ReturnType<typeof setTimeout>>();
/** Push soon (debounced); failures just leave the link marked for retry. */
export function schedulePush(profileId: string, delayMs = 3000) {
  if (!onlineConfigured() || !linkFor(profileId)) return;
  clearTimeout(timers.get(profileId));
  timers.set(profileId, setTimeout(() => { timers.delete(profileId); pushProfile(profileId).catch(() => {}); }, delayMs));
}

let started = false;
/** Call once at start-up: uploads after every finished game, when the connection returns, and on launch. */
export function startOnlineSync() {
  if (started || !onlineConfigured()) return;
  started = true;
  onResult((e) => { if (e.profileId) schedulePush(e.profileId); });
  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => { for (const id of Object.keys(linksStore.get())) schedulePush(id, 1000); });
    setTimeout(() => { for (const id of Object.keys(linksStore.get())) schedulePush(id, 0); }, 4000);
  }
}
