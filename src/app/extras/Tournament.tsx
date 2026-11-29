import { useState } from 'preact/hooks';
import { useStore } from '@/core/store';
import { allGames, getGame } from '@/core/registry';
import { profilesStore } from '@/core/profiles';
import {
  HOUSE_BOTS, createTournament, saveTournament, simulate, standings, tournamentHistoryStore, tournamentStore, winnerOf,
  type Entrant, type Format, type Tournament as T, type TMatch,
} from '@/core/tournament';
import { TopBar } from '@/ui/TopBar';
import { Segmented } from '@/ui/Segmented';
import { Avatar } from '@/ui/Avatar';
import { Modal } from '@/ui/Modal';
import { Podrick } from '@/podrick/Podrick';
import { andList, applyResult, commentary, entrant, launchMatch } from './tournamentRun';

export function Tournament() {
  const t = useStore(tournamentStore);
  return (
    <div class="screen" data-room="board">
      <TopBar title="Tournament night" backTo="" />
      <main class="content content--narrow">
        {t ? (t.finished ? <Results t={t} /> : <Running t={t} />) : <Setup />}
      </main>
    </div>
  );
}

// ---------------- setup ----------------
function Setup() {
  const profiles = useStore(profilesStore);
  const history = useStore(tournamentHistoryStore);
  const games = allGames().filter((g) => g.status === 'ready');
  const [name, setName] = useState('');
  const [players, setPlayers] = useState<string[]>(profiles.map((p) => p.id));
  const [bots, setBots] = useState<number[]>([]);
  const [chosen, setChosen] = useState<string[]>(() => {
    const pref = ['chess', 'checkers', 'four-row', 'backgammon', 'rummy', 'dice-cup'].filter((id) => games.some((g) => g.id === id));
    return pref.slice(0, 2);
  });
  const [format, setFormat] = useState<Format>('round-robin');
  const toggle = <V,>(list: V[], v: V) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const n = players.length + bots.length;
  const matches = format === 'round-robin' ? (n * (n - 1)) / 2 : Math.max(0, n - 1);
  const ok = n >= 2 && chosen.length > 0;
  const start = () => {
    const entrants: Entrant[] = [
      ...players.map((id) => { const p = profiles.find((x) => x.id === id)!; return { key: id, kind: 'profile' as const, profileId: id, name: p.name }; }),
      ...bots.map((i) => ({ key: `bot:${i}`, kind: 'bot' as const, name: HOUSE_BOTS[i].name, rating: HOUSE_BOTS[i].rating })),
    ];
    saveTournament(createTournament({ name: name.trim() || defaultName(), format, entrants, games: chosen }));
  };
  return (
    <>
      <div class="podrick-says">
        <Podrick pose="point" size={88} />
        <div class="bubble">Choose players, games and a format. I shall draw the bracket and keep score. Grudges are your own affair.</div>
      </div>
      <section class="panel stack tn-setup">
        <label class="tn-field">
          <strong>Name of the night</strong>
          <input class="input" value={name} maxLength={40} placeholder={defaultName()} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
        </label>
        <fieldset class="tn-field">
          <legend><strong>Players</strong> <span class="muted small">({n} chosen)</span></legend>
          <div class="tn-chips">
            {profiles.map((p) => (
              <button type="button" class="pick-chip" aria-pressed={players.includes(p.id)} onClick={() => setPlayers(toggle(players, p.id))}>
                <Avatar profile={p} size={26} /><span>{p.name}</span>
              </button>
            ))}
          </div>
          <span class="muted small">House bots, to make up numbers:</span>
          <div class="tn-chips">
            {HOUSE_BOTS.map((b, i) => (
              <button type="button" class="pick-chip pick-chip--bot" aria-pressed={bots.includes(i)} onClick={() => setBots(toggle(bots, i))} title={b.blurb}>
                <span class="tn-botface" aria-hidden="true">{b.name.replace(/^The /, '')[0]}</span><span>{b.name} <span class="muted">~{b.rating}</span></span>
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset class="tn-field">
          <legend><strong>Games</strong> <span class="muted small">(matches rotate through them)</span></legend>
          <div class="tn-chips">
            {games.map((g) => (
              <button type="button" class="pick-chip" aria-pressed={chosen.includes(g.id)} onClick={() => setChosen(toggle(chosen, g.id))}>
                <span class="tn-gicon" aria-hidden="true" dangerouslySetInnerHTML={{ __html: `<svg viewBox="0 0 64 64">${g.icon}</svg>` }} /><span>{g.name}</span>
              </button>
            ))}
          </div>
        </fieldset>
        <div class="tn-field">
          <strong>Format</strong>
          <Segmented<Format> label="Format" value={format} onChange={setFormat}
            options={[{ id: 'round-robin', label: 'Round robin' }, { id: 'knockout', label: 'Knockout' }]} />
          <span class="muted small">{format === 'round-robin' ? 'Everyone plays everyone. 2 points a win, 1 a draw.' : 'Lose once and you are out. Byes for odd numbers. No draws: replay them.'}</span>
        </div>
        <div class="tn-start">
          <span class="muted small">{ok ? `${matches} match${matches === 1 ? '' : 'es'}. Allow an evening. Possibly two.` : 'Pick at least two players and one game.'}</span>
          <button class="btn btn--primary" disabled={!ok} onClick={start}>Draw the bracket</button>
        </div>
      </section>
      {history.length > 0 && (
        <section class="panel tn-history">
          <h2>Past nights</h2>
          <ul>
            {history.slice().reverse().slice(0, 8).map((h) => (
              <li>
                <strong>{h.name}</strong>
                <span class="muted small">{new Date(h.created).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })} · champion: {(h.champions ?? []).map((k) => entrant(h, k)?.name).join(' and ') || '—'}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function defaultName() {
  return `${new Date().toLocaleDateString('en-GB', { weekday: 'long' })} night at the parlour`;
}

// ---------------- running ----------------
function Running({ t }: { t: T }) {
  const [confirmQuit, setConfirmQuit] = useState(false);
  const rounds = [...new Set(t.matches.map((m) => m.round))].sort((a, b) => a - b);
  const done = t.matches.filter((m) => m.result && m.via !== 'bye').length;
  const total = t.matches.filter((m) => m.via !== 'bye').length;
  return (
    <>
      <header class="tn-head">
        <div>
          <h2>{t.name}</h2>
          <span class="muted-on-bg small">{t.format === 'round-robin' ? 'Round robin' : 'Knockout'} · {done} of {total}{t.format === 'knockout' ? ' so far' : ''} played</span>
        </div>
        <button class="btn btn--small btn--ghost tn-quit" onClick={() => setConfirmQuit(true)}>Abandon</button>
      </header>
      {t.format === 'round-robin' && <Standings t={t} />}
      {t.format === 'knockout' && <Bracket t={t} />}
      {rounds.map((r) => (
        <section class="tn-round" aria-labelledby={`tnr-${r}`}>
          <h3 id={`tnr-${r}`}>{roundName(t, r)}</h3>
          <ul class="tn-matches">
            {t.matches.filter((m) => m.round === r && m.via !== 'bye').map((m) => <MatchCard t={t} m={m} />)}
          </ul>
        </section>
      ))}
      {confirmQuit && (
        <Modal onClose={() => setConfirmQuit(false)} label="Abandon tournament">
          <div class="modal__podrick"><Podrick pose="oops" size={90} /></div>
          <h2>Abandon the tournament?</h2>
          <p class="center">The bracket and results so far will be thrown on the fire. Game records stay.</p>
          <div class="modal__actions">
            <button class="btn" onClick={() => setConfirmQuit(false)}>Keep playing</button>
            <button class="btn btn--danger" onClick={() => { saveTournament(null); setConfirmQuit(false); }}>Abandon it</button>
          </div>
        </Modal>
      )}
    </>
  );
}

function roundName(t: T, r: number) {
  if (t.format === 'round-robin') return `Round ${r}`;
  const last = Math.max(...t.matches.map((m) => m.round));
  let size = 1;
  while (size < t.entrants.length) size *= 2;
  const totalRounds = Math.log2(size);
  if (r === totalRounds) return 'Final';
  if (r === totalRounds - 1) return 'Semi-finals';
  if (r === totalRounds - 2) return 'Quarter-finals';
  void last;
  return `Round ${r}`;
}

function Who({ t, k, win }: { t: T; k: string | null; win?: boolean }) {
  const e = entrant(t, k);
  const p = useStore(profilesStore).find((x) => x.id === e?.profileId) ?? null;
  return (
    <span class={`tn-who ${win ? 'is-win' : ''}`}>
      {e?.kind === 'bot' ? <span class="tn-botface" aria-hidden="true">{e.name.replace(/^The /, '')[0]}</span> : <Avatar profile={p} size={26} />}
      <span>{e?.name ?? 'Bye'}</span>
    </span>
  );
}

function MatchCard({ t, m }: { t: T; m: TMatch }) {
  const g = getGame(m.gameId);
  const a = entrant(t, m.a), b = entrant(t, m.b);
  const bothBots = a?.kind === 'bot' && b?.kind === 'bot';
  const w = winnerOf(m);
  const ready = !!(m.a && m.b);
  return (
    <li class={`tn-match ${m.result ? 'is-done' : ''}`}>
      <div class="tn-match__top">
        <span class="tn-match__game">
          <span class="tn-gicon" aria-hidden="true" dangerouslySetInnerHTML={{ __html: `<svg viewBox="0 0 64 64">${g?.icon ?? ''}</svg>` }} />
          {g?.name ?? m.gameId}
        </span>
        {m.result && <span class="muted small">{m.result === 'draw' ? 'Drawn' : `${entrant(t, w)?.name} won`}{m.via === 'auto' ? ' · from the game' : m.via === 'sim' ? ' · Podrick rolled' : ''}</span>}
      </div>
      <div class="tn-match__players">
        <Who t={t} k={m.a} win={m.result === 'a'} />
        <span class="tn-vs" aria-hidden="true">v</span>
        <Who t={t} k={m.b} win={m.result === 'b'} />
      </div>
      {ready && (
        <div class="tn-match__actions">
          {!m.result && !bothBots && g?.status === 'ready' && <button class="btn btn--small btn--primary" onClick={() => launchMatch(t, m)}>Play</button>}
          {!m.result && bothBots && <button class="btn btn--small btn--primary" onClick={() => applyResult(m.id, simulate(a!, b!), 'sim')}>Let Podrick roll</button>}
          <div class="tn-winner" role="group" aria-label="Winner">
            <span class="tn-winner__label">{m.result ? 'Result' : 'Or enter winner'}</span>
            <button class="btn btn--small" aria-pressed={m.result === 'a'} aria-label={`${a?.name} won`} onClick={() => applyResult(m.id, m.result === 'a' ? undefined : 'a')}>{a?.name}</button>
            {t.format === 'round-robin' && <button class="btn btn--small" aria-pressed={m.result === 'draw'} onClick={() => applyResult(m.id, m.result === 'draw' ? undefined : 'draw')}>Draw</button>}
            <button class="btn btn--small" aria-pressed={m.result === 'b'} aria-label={`${b?.name} won`} onClick={() => applyResult(m.id, m.result === 'b' ? undefined : 'b')}>{b?.name}</button>
          </div>
        </div>
      )}
      {!ready && <span class="muted small">Waiting for the earlier round.</span>}
    </li>
  );
}

function Standings({ t }: { t: T }) {
  const s = standings(t);
  return (
    <section class="panel tn-standings" aria-label="Standings">
      <table class="stat-table">
        <thead><tr><th scope="col">#</th><th scope="col">Player</th><th scope="col">P</th><th scope="col">W</th><th scope="col">D</th><th scope="col">L</th><th scope="col">Pts</th></tr></thead>
        <tbody>
          {s.map((r, i) => (
            <tr class={i === 0 && r.points > 0 ? 'is-leader' : ''}>
              <td>{i + 1}</td><th scope="row"><Who t={t} k={r.key} /></th>
              <td>{r.played}</td><td>{r.won}</td><td>{r.drawn}</td><td>{r.lost}</td><td><strong>{r.points}</strong></td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Bracket({ t }: { t: T }) {
  let size = 1;
  while (size < t.entrants.length) size *= 2;
  const total = Math.log2(size);
  const cols = Array.from({ length: total }, (_, i) => i + 1);
  return (
    <section class="panel tn-bracket" aria-label="Bracket">
      <div class="tn-bracket__scroll">
        {cols.map((r) => {
          const ms = t.matches.filter((m) => m.round === r);
          const slots = size / 2 ** r;
          return (
            <div class="tn-bracket__col">
              <span class="tn-bracket__h">{roundName(t, r)}</span>
              {Array.from({ length: slots }, (_, i) => {
                const m = ms[i];
                return (
                  <div class="tn-bracket__m">
                    <span class={m?.result === 'a' ? 'is-win' : ''}>{m ? entrant(t, m.a)?.name ?? 'bye' : '…'}</span>
                    <span class={m?.result === 'b' ? 'is-win' : ''}>{m ? entrant(t, m.b)?.name ?? 'bye' : '…'}</span>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </section>
  );
}

// ---------------- results card ----------------
function Results({ t }: { t: T }) {
  const s = standings(t);
  const champs = (t.champions ?? []).map((k) => entrant(t, k)?.name).filter(Boolean);
  const lines = commentary(t);
  return (
    <>
      <article class="tn-card" aria-label="Results card">
        <div class="tn-card__frame">
          <p class="tn-card__kicker">The Parlour · Tournament Night</p>
          <h2 class="tn-card__title">{t.name}</h2>
          <p class="tn-card__date">{new Date(t.created).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
          <div class="tn-card__rule" aria-hidden="true" />
          <p class="tn-card__champ-label">Champion{champs.length > 1 ? 's' : ''}</p>
          <p class="tn-card__champ">{andList(champs as string[]) || '—'}</p>
          <div class="tn-card__rule" aria-hidden="true" />
          <table class="tn-card__table">
            <thead><tr><th scope="col">Place</th><th scope="col">Player</th><th scope="col">W</th><th scope="col">D</th><th scope="col">L</th>{t.format === 'round-robin' && <th scope="col">Pts</th>}</tr></thead>
            <tbody>
              {s.map((r, i) => (
                <tr><td>{ordinal(i + 1)}</td><td>{entrant(t, r.key)?.name}</td><td>{r.won}</td><td>{r.drawn}</td><td>{r.lost}</td>{t.format === 'round-robin' && <td>{r.points}</td>}</tr>
              ))}
            </tbody>
          </table>
          <h3 class="tn-card__h">The results</h3>
          <ul class="tn-card__results">
            {t.matches.filter((m) => m.via !== 'bye').map((m) => {
              const a = entrant(t, m.a)?.name, b = entrant(t, m.b)?.name;
              return <li><span>{m.result === 'draw' ? `${a} drew with ${b}` : m.result === 'a' ? `${a} beat ${b}` : `${b} beat ${a}`}</span><em>{getGame(m.gameId)?.name}</em></li>;
            })}
          </ul>
          <div class="tn-card__podrick">
            <Podrick pose="bow" size={64} animate={false} />
            <div>
              <p class="tn-card__h">Podrick remarks</p>
              {lines.map((l) => <p class="tn-card__remark">{l}</p>)}
            </div>
          </div>
        </div>
      </article>
      <div class="tn-card__actions">
        <button class="btn" onClick={() => window.print()}>Print the card</button>
        <button class="btn btn--primary" onClick={() => saveTournament(null)}>New tournament</button>
      </div>
    </>
  );
}

function ordinal(n: number) {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
