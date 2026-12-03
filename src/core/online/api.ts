// The only network code for the online boards: calls to the pb_* functions in supabase/setup.sql
// through Supabase's REST endpoint. No SDK, so nothing heavy ships with the app.
import { ONLINE_KEY, ONLINE_URL } from './config';
import type { Board } from './snapshot';

export class OnlineError extends Error {
  constructor(message: string, readonly offline = false) { super(message); }
}

async function rpc<T>(fn: string, args: Record<string, unknown>, timeoutMs = 12000): Promise<T> {
  if (!ONLINE_URL || !ONLINE_KEY) throw new OnlineError('Online boards are not set up in this copy of the app.');
  const headers: Record<string, string> = { 'Content-Type': 'application/json', apikey: ONLINE_KEY };
  // legacy anon keys are JWTs and go in Authorization too; the newer publishable keys must not
  if (ONLINE_KEY.startsWith('eyJ')) headers.Authorization = `Bearer ${ONLINE_KEY}`;
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : null;
  let res: Response;
  try {
    res = await fetch(`${ONLINE_URL.replace(/\/+$/, '')}/rest/v1/rpc/${fn}`, { method: 'POST', headers, body: JSON.stringify(args), signal: ctl?.signal });
  } catch {
    throw new OnlineError('Could not reach the online boards. The wires are down, or you are.', true);
  } finally {
    if (timer) clearTimeout(timer);
  }
  const text = await res.text();
  const body = text ? (() => { try { return JSON.parse(text); } catch { return text; } })() : null;
  if (!res.ok) {
    const msg = (body && typeof body === 'object' && 'message' in body ? String((body as { message: unknown }).message) : '') || `HTTP ${res.status}`;
    throw new OnlineError(friendly(msg));
  }
  return body as T;
}

function friendly(msg: string): string {
  if (/no such group/.test(msg)) return 'No group has that code. Check it, or ask whoever gave it to you.';
  if (/group is full/.test(msg)) return 'That group is full (60 players). An achievement of sorts.';
  if (/not your player|another group/.test(msg)) return 'This player is linked to a different group or device. Leave and join again.';
  if (/bad group name/.test(msg)) return 'Give the group a name of 1 to 40 characters.';
  if (/Could not find the function|schema cache/.test(msg)) return 'The online boards are not fully set up yet (the database setup has not been run).';
  return msg;
}

export const api = {
  createGroup: (name: string) => rpc<string>('pb_create_group', { p_name: name }),
  groupInfo: (code: string) => rpc<{ code: string; name: string; players: number } | null>('pb_group_info', { p_code: code }),
  board: (code: string) => rpc<Board | null>('pb_board', { p_code: code }),
  push: (a: { code: string; player: string; secret: string; name: string; colour: string; avatar: number; overall: object; games: object }) =>
    rpc<{ ok: boolean; at: string }>('pb_push', {
      p_code: a.code, p_player: a.player, p_secret: a.secret, p_name: a.name, p_colour: a.colour, p_avatar: a.avatar, p_overall: a.overall, p_games: a.games,
    }),
  leave: (player: string, secret: string) => rpc<boolean>('pb_leave', { p_player: player, p_secret: secret }),
};
