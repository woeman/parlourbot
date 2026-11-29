import { useState } from 'preact/hooks';
import { TopBar } from '@/ui/TopBar';
import { Segmented } from '@/ui/Segmented';
import { Avatar } from '@/ui/Avatar';
import { Podrick } from '@/podrick/Podrick';
import { Scene, GameVignette } from '@/ui/art/Art';
import { useStore } from '@/core/store';
import { ROOMS, allGames, type GameDef } from '@/core/registry';
import {
  profilesStore, activeIdStore, dataStore, readData, emptyStats,
  type GameStats, type ProfileData, type Profile, type RatingPoint,
} from '@/core/profiles';
import { displayRating, type Glicko } from '@/core/ratings';
import { fmtTime } from '@/ui/format';
import { go } from './router';
import { houseTier, tierOf, tierAt, allTiers } from '@/core/tiers';
import { TierBadge, TierChip, TierProgress } from '@/ui/TierBadge';

type View = 'player' | 'family';

function statsOf(d: ProfileData, id: string): GameStats {
  return { ...emptyStats(), ...d.games[id] };
}
function pct(n: number, d: number): string {
  return d ? `${Math.round((100 * n) / d)}%` : '–';
}
function diffLabel(def: GameDef | undefined, key: string): string {
  if (key === 'default') return 'Best';
  return def?.difficulties?.find((x) => x.id === key)?.label ?? def?.bots?.find((b) => b.id === key)?.name ?? key.replace(/[-_]/g, ' ');
}
function diffOrder(def: GameDef | undefined, keys: string[]): string[] {
  const order = def?.difficulties?.map((d) => d.id) ?? [];
  return keys.slice().sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
}
const humanise = (k: string) => k.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]/g, ' ').toLowerCase();

export function Stats() {
  const profiles = useStore(profilesStore);
  const active = useStore(activeIdStore);
  useStore(dataStore); // re-render when the active profile records something
  const [view, setView] = useState<View>('player');
  const [who, setWho] = useState<string | null>(active);
  const shown = profiles.find((p) => p.id === who) ?? profiles.find((p) => p.id === active) ?? profiles[0];

  return (
    <div class="screen">
      <TopBar title="Records" backTo="" />
      <main class="content content--narrow">
        <div class="stats-head">
          <Segmented<View>
            label="Records view"
            value={view}
            onChange={setView}
            options={[{ id: 'player', label: 'Player' }, { id: 'family', label: 'Family table' }]}
          />
        </div>
        {view === 'player' && shown && (
          <>
            {profiles.length > 1 && (
              <div class="who-row" role="group" aria-label="Choose player">
                {profiles.map((p) => (
                  <button class="who-chip" aria-pressed={p.id === shown.id} onClick={() => setWho(p.id)}>
                    <Avatar profile={p} size={30} />
                    <span>{p.name}</span>
                  </button>
                ))}
              </div>
            )}
            <PlayerStats profile={shown} data={readData(shown.id)} />
          </>
        )}
        {view === 'family' && <FamilyTable profiles={profiles} />}
        {view === 'family' && profiles.length > 1 && (
          <p class="center"><a class="btn" href="#/leaderboard">Full leaderboard and head-to-head</a></p>
        )}
        <p class="center" style={{ marginTop: '20px' }}>
          <a class="link-on-bg" href="#/ratings">What do the ratings mean?</a>
        </p>
      </main>
    </div>
  );
}

function PlayerStats({ profile, data }: { profile: Profile; data: ProfileData }) {
  const ids = Object.keys(data.games).filter((g) => data.games[g]?.played);
  if (!ids.length) {
    return (
      <Scene id="empty-stats" class="empty-scene">
        <div class="podrick-says">
          <Podrick pose="peek" size={96} />
          <div class="bubble">
            {profile.name}'s ledger is blank. Restful. Finish a game and I shall record it, win or otherwise.
            <div class="bubble__actions"><button class="btn btn--small btn--primary" onClick={() => go('')}>Choose a game</button></div>
          </div>
        </div>
      </Scene>
    );
  }
  let played = 0, won = 0, bestStreak = 0;
  for (const g of ids) {
    const s = statsOf(data, g);
    played += s.played; won += s.won; bestStreak = Math.max(bestStreak, s.bestStreak);
  }
  const dailyBest = Math.max(0, ...Object.values(data.daily ?? {}).map((d) => d.bestStreak ?? 0));
  return (
    <>
      <div class="tiles">
        <Tile label="Games played" value={played} />
        <Tile label="Won" value={won} />
        <Tile label="Win rate" value={pct(won, played)} />
        <Tile label={dailyBest ? 'Best daily streak' : 'Best streak'} value={dailyBest || bestStreak} />
      </div>
      <HouseTier data={data} />
      {ROOMS.map((room) => {
        const games = allGames().filter((g) => g.room === room.id && ids.includes(g.id));
        return (
          <section class="stats-room" data-room={room.id} aria-labelledby={`room-${room.id}`}>
            <h2 id={`room-${room.id}`}>{room.name}</h2>
            {games.length ? (
              <div class="stat-cards">
                {games.map((g) => <GameCard def={g} data={data} />)}
              </div>
            ) : (
              <p class="stats-empty">Nothing played here yet. The room is used to it.</p>
            )}
          </section>
        );
      })}
    </>
  );
}

function Tile({ label, value }: { label: string; value: string | number }) {
  return (
    <div class="tile">
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}

function GameCard({ def, data }: { def: GameDef; data: ProfileData }) {
  const s = statsOf(data, def.id);
  const rating: Glicko | undefined = data.ratings?.[def.id];
  const hist = data.ratingHistory?.[def.id] ?? [];
  const daily = data.daily?.[def.id];
  const times = diffOrder(def, Object.keys(s.bestTimes));
  const scores = diffOrder(def, Object.keys(s.bestScores));
  const c = s.counters ?? {};
  const special: [string, string][] = [];
  if (def.id === 'backgammon' && c.movesChecked) {
    special.push(['Error rate', `${((100 * (c.errors ?? 0)) / c.movesChecked).toFixed(1)}%`]);
    special.push(['Blunder rate', `${((100 * (c.blunders ?? 0)) / c.movesChecked).toFixed(1)}%`]);
    special.push(['Avg equity lost per decision', ((c.equityLost ?? 0) / c.movesChecked / 1000).toFixed(3)]);
    special.push(['Moves checked', String(c.movesChecked)]);
  }
  if (def.id === 'holdem' && c.handsPlayed) {
    special.push(['Hands won', `${c.handsWon ?? 0} of ${c.handsPlayed} (${pct(c.handsWon ?? 0, c.handsPlayed)})`]);
    const per100 = ((c.chipsWon ?? 0) / c.handsPlayed) * 100;
    special.push(['Chips per 100 hands', `${per100 >= 0 ? '+' : '−'}${Math.abs(Math.round(per100))}`]);
  }
  const shownKeys = def.id === 'backgammon' ? ['errors', 'movesChecked', 'blunders', 'equityLost'] : def.id === 'holdem' ? ['handsWon', 'handsPlayed', 'chipsWon'] : [];
  for (const [k, v] of Object.entries(c)) if (!shownKeys.includes(k) && typeof v === 'number') special.push([humanise(k), String(Math.round(v * 100) / 100)]);

  return (
    <article class="stat-card">
      <header>
        <span class="stat-card__icon" aria-hidden="true"><GameVignette game={def} /></span>
        <h3>{def.name}</h3>
      </header>
      <dl class="kv">
        <div><dt>Played</dt><dd>{s.played}</dd></div>
        <div><dt>Won</dt><dd>{s.won}{s.drawn ? ` (+${s.drawn} drawn)` : ''}</dd></div>
        <div><dt>Win rate</dt><dd>{pct(s.won, s.played)}</dd></div>
        <div><dt>Streak</dt><dd>{s.currentStreak} <span class="muted">(best {s.bestStreak})</span></dd></div>
        {daily && (daily.bestStreak > 0 || Object.keys(daily.history).length > 0) && (
          <div><dt>Daily streak</dt><dd>{daily.streak} <span class="muted">(best {daily.bestStreak})</span></dd></div>
        )}
      </dl>
      <TierLine def={def} data={data} />
      {rating && <RatingLine g={rating} hist={hist} />}
      {times.length > 0 && (
        <div class="stat-sub">
          <h4>Best times</h4>
          <ul class="chips">{times.map((k) => <li><span>{diffLabel(def, k)}</span> <strong>{fmtTime(s.bestTimes[k])}</strong></li>)}</ul>
        </div>
      )}
      {scores.length > 0 && (
        <div class="stat-sub">
          <h4>Best scores</h4>
          <ul class="chips">{scores.map((k) => <li><span>{diffLabel(def, k)}</span> <strong>{s.bestScores[k].toLocaleString()}</strong></li>)}</ul>
        </div>
      )}
      {special.length > 0 && (
        <dl class="kv kv--special">
          {special.map(([k, v]) => <div><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
      )}
    </article>
  );
}

function TierLine({ def, data }: { def: GameDef; data: ProfileData }) {
  const t = tierOf(def, data);
  return (
    <div class="tier-line">
      <TierBadge tier={t.tier} size={40} label={false} />
      <div class="tier-line__text">
        <span class="tier-line__kicker">Rank{t.method === 'points' ? ` · ${t.value.toLocaleString()} service points` : ''}</span>
        <strong class="tier-line__name">{tierAt(t.tier).name}</strong>
        <TierProgress info={t} compact />
      </div>
    </div>
  );
}

/** The house tier: one rank from the spread of every game's rank. */
export function HouseTier({ data }: { data: ProfileData }) {
  const games = allGames();
  const h = houseTier(games, data);
  const spread = allTiers(games, data).sort((a, b) => b.tier - a.tier);
  return (
    <section class="panel house-tier" aria-label="House tier">
      <TierBadge tier={h.tier} size={56} label={false} />
      <div class="house-tier__text">
        <span class="tier-line__kicker">House tier</span>
        <strong class="house-tier__name">{tierAt(h.tier).name}</strong>
        {h.next != null
          ? <span class="tier-prog__note">Next: <strong>{tierAt(h.next).name}</strong>, with {h.need} game{h.need === 1 ? '' : 's'} at {tierAt(h.next).name} or above ({h.have} so far).</span>
          : <span class="tier-prog__note">Nothing above this but the roof, and it leaks.</span>}
        {spread.length > 0 && (
          <span class="house-tier__spread" aria-label="Rank in each game">
            {spread.map((t) => <TierBadge tier={t.tier} size={18} label={`${games.find((g) => g.id === t.gameId)?.name}: ${tierAt(t.tier).name}`} />)}
          </span>
        )}
      </div>
    </section>
  );
}

function RatingLine({ g, hist }: { g: Glicko; hist: RatingPoint[] }) {
  const r = displayRating(g);
  return (
    <div class="rating-line">
      <div>
        <span class="muted">Rating</span>{' '}
        <strong class="rating-line__value">{r.value}</strong>
        <span class="muted"> ± {Math.round(g.rd)}</span>
        {r.provisional && <span class="badge" title="Not enough games to be sure yet. It may lurch about.">provisional</span>}
      </div>
      {hist.length > 1 && <Sparkline points={hist.map((h) => h.rating)} />}
    </div>
  );
}

export function Sparkline({ points, width = 96, height = 28 }: { points: number[]; width?: number; height?: number }) {
  const pts = points.slice(-40);
  const lo = Math.min(...pts), hi = Math.max(...pts);
  const span = hi - lo || 1;
  const xy = pts.map((v, i) => [2 + (i * (width - 4)) / Math.max(1, pts.length - 1), height - 3 - ((v - lo) / span) * (height - 6)]);
  const d = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const last = xy[xy.length - 1];
  const up = pts[pts.length - 1] >= pts[0];
  return (
    <svg class="sparkline" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img"
      aria-label={`Rating trend over the last ${pts.length} games: from ${Math.round(pts[0])} to ${Math.round(pts[pts.length - 1])}`}>
      <path d={d} fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" />
      <circle cx={last[0]} cy={last[1]} r="2.8" fill={up ? 'var(--ok)' : 'var(--bad)'} />
    </svg>
  );
}

function FamilyTable({ profiles }: { profiles: Profile[] }) {
  const all = profiles.map((p) => ({ p, d: readData(p.id) }));
  const playedIds = new Set<string>();
  all.forEach(({ d }) => Object.keys(d.games).forEach((g) => d.games[g]?.played && playedIds.add(g)));
  const games = allGames().filter((g) => playedIds.has(g.id));
  const [gid, setGid] = useState<string>('');
  const sel = games.find((g) => g.id === gid) ?? games[0];

  if (profiles.length < 2) {
    return (
      <div class="podrick-says">
        <Podrick pose="point" size={96} />
        <div class="bubble">
          A family table for one is just a table. Add a player and I shall compare you, tactlessly.
          <div class="bubble__actions"><button class="btn btn--small btn--primary" onClick={() => go('profiles')}>Add a player</button></div>
        </div>
      </div>
    );
  }
  if (!sel) {
    return (
      <Scene id="empty-stats" class="empty-scene">
        <div class="podrick-says">
          <Podrick pose="peek" size={96} />
          <div class="bubble">No one has finished a game yet. The candles are burning down. No pressure.</div>
        </div>
      </Scene>
    );
  }
  const rows = all.map(({ p, d }) => ({ p, s: statsOf(d, sel.id), r: d.ratings?.[sel.id], t: tierOf(sel, d).tier }));
  const rated = rows.some((x) => x.r);
  const timeKeys = diffOrder(sel, [...new Set(rows.flatMap((x) => Object.keys(x.s.bestTimes)))]);
  const scoreKeys = diffOrder(sel, [...new Set(rows.flatMap((x) => Object.keys(x.s.bestScores)))]);
  const winRate = (s: GameStats) => (s.played ? s.won / s.played : -1);
  rows.sort((a, b) =>
    rated ? (b.r?.rating ?? -1) - (a.r?.rating ?? -1)
      : b.s.won - a.s.won || winRate(b.s) - winRate(a.s));
  const leader = rows[0]?.s.played ? rows[0].p.id : null;

  return (
    <section class="panel family" aria-label={`Family table for ${sel.name}`}>
      <label class="family__pick">
        <span>Game</span>
        <select class="input" value={sel.id} onChange={(e) => setGid((e.target as HTMLSelectElement).value)}>
          {games.map((g) => <option value={g.id}>{g.name}</option>)}
        </select>
      </label>
      <div class="table-scroll" tabIndex={0} role="region" aria-label="Family table">
        <table class="stat-table">
          <thead>
            <tr>
              <th scope="col">Player</th>
              <th scope="col">Played</th>
              <th scope="col">Won</th>
              <th scope="col">Win rate</th>
              <th scope="col">Rank</th>
              {rated && <th scope="col">Rating</th>}
              {timeKeys.map((k) => <th scope="col">{diffLabel(sel, k)}{k === 'default' ? ' time' : ''}</th>)}
              {scoreKeys.map((k) => <th scope="col">{k === 'default' ? 'Best score' : `${diffLabel(sel, k)} score`}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ p, s, r, t }) => {
              const dr = r ? displayRating(r) : null;
              return (
                <tr class={p.id === leader ? 'is-leader' : ''}>
                  <th scope="row">
                    <span class="family__name"><Avatar profile={p} size={26} />{p.name}{p.id === leader && <span class="crown" aria-label="leading" title="Leading">★</span>}</span>
                  </th>
                  <td>{s.played}</td>
                  <td>{s.won}</td>
                  <td>{pct(s.won, s.played)}</td>
                  <td>{s.played ? <TierChip tier={t} size={18} /> : '–'}</td>
                  {rated && <td>{dr ? <>{dr.value}{dr.provisional && <span class="muted">?</span>}</> : '–'}</td>}
                  {timeKeys.map((k) => <td>{s.bestTimes[k] != null ? fmtTime(s.bestTimes[k]) : '–'}</td>)}
                  {scoreKeys.map((k) => <td>{s.bestScores[k] != null ? s.bestScores[k].toLocaleString() : '–'}</td>)}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {rated && <p class="muted small">A question mark means provisional: not settled yet. Like the weather.</p>}
    </section>
  );
}

