import { useState } from 'preact/hooks';
import { useStore } from '@/core/store';
import { allGames, getGame, type GameDef } from '@/core/registry';
import { activeIdStore, dataStore, emptyStats, profilesStore, readData, type Profile, type ProfileData } from '@/core/profiles';
import { h2hGames, h2hStore, h2hTotals, pairRecord } from '@/core/h2h';
import { displayRating } from '@/core/ratings';
import { personalDailyStreak } from '@/core/daily';
import { TopBar } from '@/ui/TopBar';
import { Segmented } from '@/ui/Segmented';
import { Avatar } from '@/ui/Avatar';
import { fmtTime } from '@/ui/format';
import { Podrick } from '@/podrick/Podrick';
import { Plate } from '@/ui/art/Art';
import { houseTier, tierOf, tierAt } from '@/core/tiers';
import { TierBadge, TierChip } from '@/ui/TierBadge';
import { OnlineBoard, joinCodeFromHash } from './OnlineBoard';

type View = 'game' | 'overall' | 'h2h' | 'online';

const pct = (n: number, d: number) => (d ? `${Math.round((100 * n) / d)}%` : '–');
const RANK_NAMES = ['First', 'Second', 'Third'];

function Rank({ i }: { i: number }) {
  return <span class={`lb-rank lb-rank--${Math.min(i, 3)}`} aria-label={RANK_NAMES[i] ?? `${i + 1}th`}>{i + 1}</span>;
}

export function Leaderboard() {
  const profiles = useStore(profilesStore);
  const active = useStore(activeIdStore);
  const activeData = useStore(dataStore);
  const h2h = useStore(h2hStore);
  const [view, setView] = useState<View>(joinCodeFromHash() ? 'online' : 'game');
  const all = profiles.map((p) => ({ p, d: p.id === active ? activeData : readData(p.id) }));

  return (
    <div class="screen">
      <TopBar title="Leaderboard" backTo="" />
      <main class="content content--narrow">
        <div class="stats-head">
          <Segmented<View> label="Leaderboard view" value={view} onChange={setView}
            options={[{ id: 'game', label: 'By game' }, { id: 'overall', label: 'Overall' }, { id: 'h2h', label: 'Head to head' }, { id: 'online', label: 'Online' }]} />
        </div>
        {profiles.length < 2 && view !== 'online' && (
          <div class="podrick-says">
            <Podrick pose="point" size={84} />
            <div class="bubble">A leaderboard of one. You are winning. And losing. Add a player to make it sting.
              <div class="bubble__actions"><a class="btn btn--small btn--primary" href="#/profiles">Add a player</a></div>
            </div>
          </div>
        )}
        <Plate id="ratings-ladder" alt="The family ladder, engraved" />
        {view === 'game' && <ByGame all={all} />}
        {view === 'overall' && <Overall all={all} h2h={h2hTotals(h2h)} />}
        {view === 'h2h' && <HeadToHead profiles={profiles} />}
        {view === 'online' && <OnlineBoard />}
        <p class="center" style={{ marginTop: '16px' }}><a class="link-on-bg" href="#/stats">Full records for each player</a></p>
      </main>
    </div>
  );
}

function ByGame({ all }: { all: { p: Profile; d: ProfileData }[] }) {
  const played = allGames().filter((g) => all.some(({ d }) => d.games[g.id]?.played));
  const [gid, setGid] = useState('');
  const [by, setBy] = useState('wins');
  const g = played.find((x) => x.id === gid) ?? played[0];
  if (!g) return <Empty />;
  const rows = all.map(({ p, d }) => ({ p, s: { ...emptyStats(), ...d.games[g.id] }, r: d.ratings?.[g.id], t: tierOf(g, d).tier }));
  const rated = rows.some((x) => x.r);
  const timeKeys = orderKeys(g, [...new Set(rows.flatMap((x) => Object.keys(x.s.bestTimes)))]);
  const scoreKeys = orderKeys(g, [...new Set(rows.flatMap((x) => Object.keys(x.s.bestScores)))]);
  const modes = [
    { id: 'wins', label: rated ? 'Rating' : 'Wins' },
    ...timeKeys.map((k) => ({ id: `t:${k}`, label: `Fastest${k === 'default' ? '' : ' ' + label(g, k)}` })),
    ...(timeKeys.length ? [] : scoreKeys.map((k) => ({ id: `s:${k}`, label: `Best score${k === 'default' ? '' : ' ' + label(g, k)}` }))),
  ];
  const mode = modes.find((m) => m.id === by) ?? modes[0];
  const val = (x: (typeof rows)[number]): [number, string] => {
    if (mode.id.startsWith('t:')) { const v = x.s.bestTimes[mode.id.slice(2)]; return [v == null ? Infinity : v, v == null ? '–' : fmtTime(v)]; }
    if (mode.id.startsWith('s:')) { const v = x.s.bestScores[mode.id.slice(2)]; return [v == null ? Infinity : -v, v == null ? '–' : v.toLocaleString()]; }
    if (rated) { if (!x.r) return [Infinity, '–']; const d = displayRating(x.r); return [-x.r.rating, `${d.value}${d.provisional ? '?' : ''}`]; }
    return [-(x.s.won * 1000 + (x.s.played ? x.s.won / x.s.played : 0)), String(x.s.won)];
  };
  const sorted = rows.filter((x) => x.s.played).sort((a, b) => val(a)[0] - val(b)[0]);
  const unplayed = rows.filter((x) => !x.s.played);
  return (
    <section class="panel lb" aria-label={`Leaderboard for ${g.name}`}>
      <div class="lb__controls">
        <label class="family__pick">
          <span>Game</span>
          <select class="input" value={g.id} onChange={(e) => { setGid((e.target as HTMLSelectElement).value); setBy('wins'); }}>
            {played.map((x) => <option value={x.id}>{x.name}</option>)}
          </select>
        </label>
        {modes.length > 1 && (
          <label class="family__pick">
            <span>Rank by</span>
            <select class="input" value={mode.id} onChange={(e) => setBy((e.target as HTMLSelectElement).value)}>
              {modes.map((m) => <option value={m.id}>{m.label}</option>)}
            </select>
          </label>
        )}
      </div>
      <ol class="lb__list">
        {sorted.map((x, i) => {
          const [, shown] = val(x);
          return (
            <li class={`lb__row ${i === 0 ? 'is-top' : ''}`}>
              <Rank i={i} />
              <Avatar profile={x.p} size={34} />
              <span class="lb__name">
                <strong class="lb__tier">{x.p.name} <TierBadge tier={x.t} size={18} label={tierAt(x.t).name} /></strong>
                <span class="muted small">{tierAt(x.t).name} · {x.s.played} played · {pct(x.s.won, x.s.played)} won{x.s.bestStreak > 1 ? ` · best run ${x.s.bestStreak}` : ''}</span>
              </span>
              <span class="lb__val"><strong>{shown}</strong><span class="muted small">{mode.label.toLowerCase()}</span></span>
            </li>
          );
        })}
      </ol>
      {unplayed.length > 0 && <p class="muted small">Not yet played: {unplayed.map((x) => x.p.name).join(', ')}. Wise, perhaps.</p>}
      {rated && mode.id === 'wins' && <p class="muted small">A question mark means provisional: not settled yet. Like the weather.</p>}
    </section>
  );
}

function Overall({ all, h2h }: { all: { p: Profile; d: ProfileData }[]; h2h: ReturnType<typeof h2hTotals> }) {
  const rows = all.map(({ p, d }) => {
    let played = 0, won = 0;
    for (const s of Object.values(d.games)) { played += s?.played ?? 0; won += s?.won ?? 0; }
    return { p, played, won, trophies: Object.keys(d.trophies ?? {}).length, daily: personalDailyStreak(d), fam: h2h[p.id]?.wins ?? 0, house: houseTier(allGames(), d).tier };
  }).sort((a, b) => b.house - a.house || b.trophies - a.trophies || b.won - a.won);
  if (!rows.some((r) => r.played)) return <Empty />;
  return (
    <section class="panel" aria-label="Overall leaderboard">
      <div class="table-scroll" tabIndex={0} role="region" aria-label="Overall table">
        <table class="stat-table lb-table">
          <thead><tr><th scope="col">#</th><th scope="col">Player</th><th scope="col">House tier</th><th scope="col">Trophies</th><th scope="col">Wins</th><th scope="col">Played</th><th scope="col">Family wins</th><th scope="col">Daily run</th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr class={i === 0 ? 'is-leader' : ''}>
                <td><Rank i={i} /></td>
                <th scope="row"><span class="family__name"><Avatar profile={r.p} size={26} />{r.p.name}</span></th>
                <td><TierChip tier={r.house} size={18} /></td>
                <td>{r.trophies}</td><td>{r.won}</td><td>{r.played}</td><td>{r.fam}</td><td>{r.daily}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p class="muted small">Ranked by house tier, then trophies, then wins. Family wins are pass-and-play games against each other.</p>
    </section>
  );
}

function HeadToHead({ profiles }: { profiles: Profile[] }) {
  const recs = useStore(h2hStore);
  const known = new Set(profiles.map((p) => p.id));
  const mine = recs.filter((r) => r.players.every((x) => known.has(x)));
  const gameIds = h2hGames(mine);
  const [gid, setGid] = useState('');
  const g = gameIds.includes(gid) ? gid : '';
  const name = (id: string) => profiles.find((p) => p.id === id)?.name ?? '?';
  if (!mine.length) {
    return (
      <div class="podrick-says">
        <Podrick pose="peek" size={84} />
        <div class="bubble">No family feuds recorded yet. Play a pass-and-play game, pick both players, and I shall keep the grudges.</div>
      </div>
    );
  }
  const list = g ? mine.filter((r) => r.gameId === g) : mine;
  const people = profiles.filter((p) => list.some((r) => r.players.includes(p.id)));
  return (
    <section class="panel" aria-label="Head to head">
      <label class="family__pick">
        <span>Game</span>
        <select class="input" value={g} onChange={(e) => setGid((e.target as HTMLSelectElement).value)}>
          <option value="">All games</option>
          {gameIds.map((id) => <option value={id}>{getGame(id)?.name ?? id}</option>)}
        </select>
      </label>
      <div class="table-scroll" tabIndex={0} role="region" aria-label="Head to head table">
        <table class="stat-table h2h-table">
          <thead><tr><th scope="col"><span class="sr-only">Player</span></th>{people.map((p) => <th scope="col" title={p.name}><span class="family__name h2h-col"><Avatar profile={p} size={22} /><span class="h2h-colname">{p.name}</span></span></th>)}</tr></thead>
          <tbody>
            {people.map((a) => (
              <tr>
                <th scope="row"><span class="family__name"><Avatar profile={a} size={22} />{a.name}</span></th>
                {people.map((b) => {
                  if (a.id === b.id) return <td class="h2h-self" aria-label="same player">—</td>;
                  const r = pairRecord(list, a.id, b.id);
                  if (!r.played) return <td class="muted">·</td>;
                  return <td class={r.wins > r.losses ? 'h2h-up' : r.wins < r.losses ? 'h2h-down' : ''} aria-label={`${a.name} against ${b.name}: ${r.wins} won, ${r.losses} lost, ${r.draws} drawn`}>{r.wins}–{r.losses}{r.draws ? `–${r.draws}` : ''}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p class="muted small" style={{ margin: '6px 0 0' }}>Each row’s wins–losses(–draws) against each column.</p>
      <h3 class="lb__recent-h">Most recent</h3>
      <ul class="lb__recent">
        {list.slice(-8).reverse().map((r) => (
          <li>
            <span>{r.winner === 'draw' ? `${name(r.players[0])} and ${name(r.players[1])} drew` : `${name(r.winner)} beat ${name(r.players.find((x) => x !== r.winner)!)}`}</span>
            <span class="muted small">{getGame(r.gameId)?.name ?? r.gameId} · {new Date(r.t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Empty() {
  return (
    <div class="podrick-says">
      <Podrick pose="peek" size={84} />
      <div class="bubble">Nobody has finished a game yet. The board is spotless. Unnervingly so.</div>
    </div>
  );
}

function label(def: GameDef, key: string): string {
  return def.difficulties?.find((x) => x.id === key)?.label ?? def.bots?.find((b) => b.id === key)?.name ?? key.replace(/[-_]/g, ' ');
}
function orderKeys(def: GameDef, keys: string[]): string[] {
  const order = def.difficulties?.map((d) => d.id) ?? [];
  return keys.slice().sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
}
