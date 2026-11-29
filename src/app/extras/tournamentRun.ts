/** Glue between the pure tournament logic and the house: launching matches, catching results, commentary. */
import { load, save, remove } from '@/core/storage';
import { onResult, switchProfile, activeIdStore } from '@/core/profiles';
import { onHeadToHead } from '@/core/h2h';
import { getGame } from '@/core/registry';
import {
  archiveTournament, saveTournament, setResult, standings, tournamentStore,
  type Entrant, type MatchResult, type Tournament, type TMatch,
} from '@/core/tournament';
import { say } from '@/podrick/speech';
import { go } from '@/app/router';

interface Pending { tid: string; matchId: string; gameId: string }

export function entrant(t: Tournament, key: string | null): Entrant | undefined {
  return t.entrants.find((e) => e.key === key);
}

/** Record a result, archive the tournament when it completes. */
export function applyResult(matchId: string, r: MatchResult | undefined, via: TMatch['via'] = 'manual') {
  const t = tournamentStore.get();
  if (!t) return;
  const next = setResult(t, matchId, r, via);
  saveTournament(next);
  if (next.finished) archiveTournament(next);
}

/** Start a match: sit the first human down as the active player and open the game. */
export function launchMatch(t: Tournament, m: TMatch) {
  const a = entrant(t, m.a), b = entrant(t, m.b);
  const human = [a, b].find((e) => e?.kind === 'profile');
  if (human?.profileId && human.profileId !== activeIdStore.get()) switchProfile(human.profileId);
  save('tournamentPending', { tid: t.id, matchId: m.id, gameId: m.gameId } satisfies Pending);
  const vsBot = [a, b].find((e) => e?.kind === 'bot');
  const g = getGame(m.gameId);
  go(`play/${m.gameId}`);
  setTimeout(() => say(vsBot
    ? `${human?.name} against ${vsBot.name}, at ${g?.name}. Choose a club opponent of about ${vsBot.rating}. I shall note the result.`
    : `${a?.name} against ${b?.name}, at ${g?.name}. Play pass-and-play. I shall be watching. Wearily.`, 'point', { timeoutMs: 9000 }), 400);
}

let started = false;
/** Catch finished games for a launched tournament match. */
export function startTournamentWatch() {
  if (started) return;
  started = true;
  const pending = () => load<Pending | null>('tournamentPending', null);
  const finish = (m: TMatch, r: MatchResult) => {
    remove('tournamentPending');
    applyResult(m.id, r, 'auto');
    const t = tournamentStore.get()!;
    const w = r === 'draw' ? null : entrant(t, r === 'a' ? m.a : m.b);
    setTimeout(() => say(w ? `Tournament result noted: ${w.name} wins. Back to the bracket when ready.` : 'A draw, noted for the tournament. Nobody is pleased.', 'bow', {
      actions: [{ label: 'Back to the bracket', primary: true, onClick: () => go('tournament') }],
    }), 1200);
  };
  const current = () => {
    const p = pending(), t = tournamentStore.get();
    if (!p || !t || t.id !== p.tid) return null;
    const m = t.matches.find((x) => x.id === p.matchId);
    return m && !m.result ? { p, t, m } : null;
  };
  onHeadToHead((rec) => {
    const c = current();
    if (!c || rec.gameId !== c.p.gameId) return;
    const a = entrant(c.t, c.m.a), b = entrant(c.t, c.m.b);
    if (!a?.profileId || !b?.profileId || !rec.players.includes(a.profileId) || !rec.players.includes(b.profileId)) return;
    finish(c.m, rec.winner === 'draw' ? 'draw' : rec.winner === a.profileId ? 'a' : 'b');
  });
  onResult((e) => {
    const c = current();
    if (!c || e.gameId !== c.p.gameId) return;
    const a = entrant(c.t, c.m.a), b = entrant(c.t, c.m.b);
    const side = a?.profileId === e.profileId ? 'a' : b?.profileId === e.profileId ? 'b' : null;
    if (!side) return;
    // two humans: wait a moment in case the game also records the head-to-head (more exact)
    const o = e.input.outcome;
    const r: MatchResult = o === 'draw' ? 'draw' : (o === 'win') === (side === 'a') ? 'a' : 'b';
    if (a?.kind === 'profile' && b?.kind === 'profile') setTimeout(() => { if (current()) finish(c.m, r); }, 50);
    else finish(c.m, r);
  });
}

/** Podrick's remarks for the results card. */
export function commentary(t: Tournament): string[] {
  const s = standings(t);
  const name = (k: string) => entrant(t, k)?.name ?? '?';
  const champs = t.champions ?? [];
  const lines: string[] = [];
  if (champs.length > 1) lines.push(`A shared title for ${andList(champs.map(name))}. Nobody satisfied. Very fitting.`);
  else if (champs[0]) {
    const c = entrant(t, champs[0])!;
    lines.push(c.kind === 'bot' ? `${c.name} wins. The family may wish to reflect.` : `${c.name} is champion. Try to be gracious. Nobody else will.`);
  }
  const winless = s.filter((r) => r.played > 0 && r.won === 0 && r.drawn === 0);
  if (winless.length) lines.push(`${andList(winless.map((r) => name(r.key)))} won nothing, with tremendous dignity.`);
  const draws = t.matches.filter((m) => m.result === 'draw').length;
  if (draws) lines.push(draws === 1 ? 'One draw. Honour satisfied, nobody happy.' : `${draws} draws. A night of polite stalemate.`);
  const unbeaten = s.find((r) => r.lost === 0 && r.played >= 2 && !champs.includes(r.key));
  if (unbeaten) lines.push(`${name(unbeaten.key)} went unbeaten and still did not win. Life, in brief.`);
  lines.push('The cup is papier-mache. Return it by Tuesday.');
  return lines.slice(0, 4);
}

export function andList(xs: string[]): string {
  return xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
}
