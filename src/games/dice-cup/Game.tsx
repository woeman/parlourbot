import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { GameContext } from '@/core/context';
import { mulberry32, randomSeed } from '@/core/rng';
import { prefersReducedMotion } from '@/core/settings';
import { activeProfile, profilesStore } from '@/core/profiles';
import { PickPlayers, defaultSeats } from '@/ui/PickPlayers';
import { Segmented } from '@/ui/Segmented';
import { playSound } from '@/ui/sound';
import {
  apply, allowedCats, cupBonusFor, init, isJoker, isLegal, roundNo, scoreFor, totals, finalScores,
  CAT_INFO, LOWER, MAX_ROLLS, UPPER, UPPER_TARGET,
  type Cat, type DCLevel, type DCMove, type DCState,
} from './engine';
import { chooseMove, expertAdvice } from './bot';
import { Cup, Die, DiceDefs } from './Dice';
import def from './def';
import './style.css';

type Mode = 'solo' | 'bots' | 'family';
/** seats: family profile id per family-mode player (null = guest), parallel to names */
interface Setup { mode: Mode; bots: number; level: DCLevel; names: string[]; seats?: (string | null)[] }
interface Saved { v: 1; setup: Setup; game?: DCState; tilts?: number[] }

const BOT_NAMES = ['Cousin Mortimer', 'Mrs Pettigrew', 'The Undertaker'];
const LEVELS: { id: DCLevel; label: string }[] = [
  { id: 'beginner', label: 'Beginner' }, { id: 'regular', label: 'Regular' }, { id: 'expert', label: 'Expert' },
];
const MODES: { id: Mode; label: string }[] = [
  { id: 'solo', label: 'Solo' }, { id: 'bots', label: 'Vs bots' }, { id: 'family', label: 'Family' },
];
const TUTORIAL_DICE = [5, 5, 2, 5, 3, 5, 1, 4, 3, 2, 5, 6];
const NO_HOLD = [false, false, false, false, false];

const myName = () => activeProfile()?.name ?? 'You';
const profileName = (id: string | null | undefined) => (id ? profilesStore.get().find((p) => p.id === id)?.name : undefined);
const defaultSetup = (): Setup => ({ mode: 'bots', bots: 1, level: 'regular', names: [myName(), 'Player 2'] });

function playersFor(setup: Setup): { name: string; kind: 'human' | 'bot'; level?: DCLevel }[] {
  if (setup.mode === 'solo') return [{ name: myName(), kind: 'human' }];
  if (setup.mode === 'bots') return [{ name: myName(), kind: 'human' }, ...BOT_NAMES.slice(0, setup.bots).map((n) => ({ name: n, kind: 'bot' as const, level: setup.level }))];
  return setup.names.map((n, i) => ({ name: n.trim() || `Player ${i + 1}`, kind: 'human' as const }));
}

const diceWords = (d: number[]) => {
  if (!d.length) return '';
  if (d.length === 1) return `the ${d[0]}`;
  if (d.every((x) => x === d[0])) return `the ${['', '', 'two', 'three', 'four', 'five'][d.length]} ${d[0]}s`;
  return `${d.slice(0, -1).join(', ')} and ${d[d.length - 1]}`;
};
const randTilts = () => Array.from({ length: 5 }, () => Math.round(Math.random() * 28 - 14));

export default function Game({ ctx }: { ctx: GameContext }) {
  const tut = ctx.inTutorial;
  const saved = useMemo(() => (tut ? undefined : ctx.restore<Saved>()), []);
  const [setup, setSetup] = useState<Setup>(saved?.setup ?? defaultSetup());
  const [game, setGame] = useState<DCState | null>(() => {
    if (tut) return init({ players: [{ name: 'You', kind: 'human' }], fixed: TUTORIAL_DICE }, 4242);
    return saved?.game && !saved.game.over ? saved.game : null;
  });
  const [showSetup, setShowSetup] = useState(!tut && !(saved?.game && !saved.game.over));
  const [tilts, setTilts] = useState<number[]>(saved?.tilts ?? [-6, 4, -2, 8, -9]);
  const [rolling, setRolling] = useState(false);
  const [shaking, setShaking] = useState(false);
  const [pending, setPending] = useState<Cat | null>(null);
  const [hint, setHintState] = useState<{ hold?: boolean[]; cat?: Cat } | null>(null);
  const [flash, setFlash] = useState<{ player: number; cat: Cat } | null>(null);
  const gameRef = useRef(game);
  gameRef.current = game;
  const busy = useRef(false);
  const recorded = useRef(false);
  const rng = useMemo(() => mulberry32(randomSeed()), []);
  const still = prefersReducedMotion();

  useEffect(() => {
    if (tut) return;
    ctx.save({ v: 1, setup, game: game && !game.over ? game : undefined, tilts } satisfies Saved);
  }, [game, setup]);

  const cur = game ? game.players[game.cur] : null;
  const humanTurn = !!game && !game.over && cur!.kind === 'human' && !rolling;

  // ---- moves ----
  const commit = (m: DCMove) => {
    const g = gameRef.current;
    if (!g || busy.current || !isLegal(g, m)) return;
    setHintState(null);
    setPending(null);
    if (m.t === 'roll') {
      busy.current = true;
      setShaking(true);
      playSound('dice-shake');
      const shakeMs = still ? 0 : 520;
      setTimeout(() => {
        const n = apply(gameRef.current!, m);
        setShaking(false);
        setRolling(true);
        setTilts((t) => t.map((x, i) => (m.hold[i] && g.rolls > 0 ? x : Math.round(Math.random() * 28 - 14))));
        setGame(n);
        playSound('dice-roll');
        setTimeout(() => {
          setRolling(false);
          busy.current = false;
          playSound('place');
          afterRoll(n);
        }, still ? 60 : 620);
      }, shakeMs);
      return;
    }
    const n = apply(g, m);
    const l = n.last!;
    setFlash({ player: l.player, cat: l.cat });
    setTimeout(() => setFlash(null), 1200);
    playSound(l.bonus ? 'win' : l.points > 0 ? 'chime' : 'oops');
    setGame(n);
    if (tut) ctx.emit('scored'), ctx.emit(`scored-${l.cat}`);
    const p = n.players[l.player];
    if (l.bonus) ctx.say(`${p.kind === 'human' && n.players.length === 1 ? 'Another' : p.name + ': another'} Full Cup. A hundred bonus points. I need to sit down.`, 'cheer');
    else if (l.cat === 'cup' && l.points === 50) ctx.say(`Full Cup! Five of a kind, fifty points. Statistically insulting.`, 'cheer');
    if (n.over) onOver(n);
  };

  const afterRoll = (n: DCState) => {
    if (tut) ctx.emit('rolled'), ctx.emit(`rolled-${n.rolls}`);
    const p = n.players[n.cur];
    if (p.kind !== 'human') return;
    if (n.dice.every((d) => d === n.dice[0]) && n.players[n.cur].card.cup === null) ctx.say('Five of a kind. Score it in Full Cup for 50, before the universe notices.', 'cheer');
    else if (isJoker(n.dice, p.card)) ctx.say('Five of a kind again: a joker. The pencilled boxes are the only ones allowed.', 'point');
  };

  const onOver = (n: DCState) => {
    if (tut || recorded.current) return;
    recorded.current = true;
    const sc = finalScores(n);
    const mine = sc[0];
    const best = Math.max(...sc);
    const winners = sc.map((x, i) => (x === best ? i : -1)).filter((i) => i >= 0);
    let summary;
    let title: string;
    let body: string;
    if (setup.mode === 'solo') {
      const prev = ctx.getStats().bestScores.solo;
      summary = ctx.record({ outcome: prev == null || mine > prev ? 'win' : 'loss', difficulty: 'solo', score: mine, counters: { gamesPlayed: 1, fullCups: countCups(n, 0) } });
      title = `${mine} points`;
      body = prev == null ? 'Your first score card. It goes in the drawer with the others. There are no others.'
        : mine > prev ? `A new best: ${mine}, beating ${prev}. I shall have it framed. Cheaply.`
        : `Your best is still ${prev}. The dice remember nothing. Lucky them.`;
    } else if (setup.mode === 'bots') {
      const rating = def.bots!.find((b) => b.id === setup.level)!.rating;
      const outcome = best === mine ? (winners.length > 1 ? 'draw' : 'win') : 'loss';
      summary = ctx.record({ outcome, difficulty: `bots-${setup.level}`, score: mine, opponent: { rating, rd: 60 }, counters: { gamesPlayed: 1, fullCups: countCups(n, 0) } });
      title = outcome === 'win' ? 'You win' : outcome === 'draw' ? 'A tie' : `${n.players[winners[0]].name} wins`;
      body = outcome === 'win' ? `${mine} points. The opposition blames the dice. They would.` : outcome === 'draw' ? `Level on ${mine}. Nobody is happy. Traditional.` : `You scored ${mine} to their ${best}. The cup giveth, mostly to others.`;
    } else {
      const outcome = best === mine ? (winners.length > 1 ? 'draw' : 'win') : 'loss';
      summary = ctx.record({ outcome, difficulty: 'family', score: mine, counters: { gamesPlayed: 1 } });
      // head-to-head for every pair of family members at the table
      const seats = setup.seats ?? [];
      for (let i = 0; i < sc.length; i++) for (let j = i + 1; j < sc.length; j++) {
        const a = seats[i], b = seats[j];
        if (a && b && a !== b) ctx.recordHeadToHead({ players: [a, b], winner: sc[i] > sc[j] ? a : sc[j] > sc[i] ? b : 'draw' });
      }
      title = winners.length > 1 ? 'A shared victory' : `${n.players[winners[0]].name} wins`;
      body = `Top score ${best}. ${winners.length > 1 ? 'A tie. Everyone sulks equally.' : 'The rest of the family will be insufferable about it. Or worse, gracious.'}`;
    }
    setTimeout(() => {
      playSound(title.startsWith('You win') || title.includes('points') ? 'win' : 'chime');
      ctx.showResult({
        title, body, summary, pose: winners.includes(0) || setup.mode === 'solo' ? 'cheer' : 'bow',
        actions: [{ label: 'See the card', onClick: () => {} }, { label: 'Play again', primary: true, onClick: () => start(setup) }],
      });
    }, 900);
  };

  // ---- bots ----
  useEffect(() => {
    if (!game || game.over || rolling || shaking) return;
    const p = game.players[game.cur];
    if (p.kind !== 'bot') return;
    const id = setTimeout(() => {
      const g = gameRef.current!;
      if (g.players[g.cur].kind !== 'bot') return;
      const m = chooseMove(g, g.cur, p.level ?? 'regular', rng);
      if (m.t === 'roll' && g.rolls > 0) {
        // show what the bot holds before it rolls
        setGame({ ...g, held: m.hold });
        setTimeout(() => commit(m), still ? 150 : 500);
      } else commit(m);
    }, still ? 250 : 700);
    return () => clearTimeout(id);
  }, [game, rolling, shaking]);

  const start = (s: Setup) => {
    recorded.current = false;
    busy.current = false;
    setSetup(s);
    setShowSetup(false);
    setHintState(null);
    setPending(null);
    setTilts(randTilts());
    setGame(init({ players: playersFor(s) }, randomSeed()));
    ctx.say(s.mode === 'solo' ? 'Just you and the dice. Thirteen turns. Beat your best, or at least your worst.' : s.mode === 'family' ? 'Pass the cup when your turn ends. Fight quietly, there are neighbours.' : 'Your opponents are seated. One of them is already sighing.', 'wave');
  };

  // ---- human actions ----
  const toggleHold = (i: number) => {
    const g = gameRef.current;
    if (!g || !humanTurn || g.rolls === 0 || g.rolls >= MAX_ROLLS) return;
    const held = g.held.slice();
    held[i] = !held[i];
    setGame({ ...g, held });
    setHintState(null);
    playSound('tap');
    if (tut) {
      const fives = held.filter((h, k) => h && g.dice[k] === 5).length;
      const others = held.filter((h, k) => h && g.dice[k] !== 5).length;
      if (fives === 3 && others === 0) ctx.emit('held-fives');
    }
  };
  const roll = () => {
    const g = gameRef.current;
    if (!g || !humanTurn || g.rolls >= MAX_ROLLS) return;
    if (g.rolls > 0 && g.held.every(Boolean)) {
      ctx.say('You are holding all five. Score a box instead, or let one go.', 'point');
      return;
    }
    commit({ t: 'roll', hold: g.rolls === 0 ? NO_HOLD : g.held.slice() });
  };
  const tapBox = (cat: Cat) => {
    const g = gameRef.current;
    if (!g || !humanTurn) return;
    if (g.rolls === 0) { ctx.say('Roll first. Even I know that, and I have wings.', 'point'); return; }
    const p = g.players[g.cur];
    if (p.card[cat] !== null) return;
    if (!allowedCats(g.dice, p.card).includes(cat)) {
      ctx.say('Joker rule: five of a kind must go in its own upper box first, then the lower boxes.', 'oops');
      playSound('oops');
      return;
    }
    if (pending === cat) commit({ t: 'score', cat });
    else { setPending(cat); playSound('tap'); if (tut) ctx.emit(`picked-${cat}`); }
  };

  // ---- hint ----
  const hintRef = useRef<() => string | null>(() => null);
  hintRef.current = () => {
    const g = gameRef.current;
    if (tut) ctx.emit('hint');
    if (!g) return 'Choose who is playing, then start. The dice are getting restless.';
    if (g.over) return 'The game is over. Start another. The dice have no other plans.';
    if (cur?.kind !== 'human') return `It is ${cur?.name}'s turn. Watch and learn, or watch and despair.`;
    const a = expertAdvice(g);
    const p = g.players[g.cur];
    if (a.kind === 'roll' && g.rolls === 0) return `Shake the cup to roll all five dice. A whole turn averages about ${Math.round(a.expected)} points from here.`;
    if (a.kind === 'roll') {
      const kept = g.dice.filter((_, i) => a.hold![i]).sort((x, y) => y - x);
      setHintState({ hold: a.hold });
      setGame({ ...g, held: a.hold! });
      const what = kept.length ? `Keep ${diceWords(kept)} and roll the other ${5 - kept.length}.` : 'Roll all five again. Nothing here is worth keeping.';
      const now = a.scoreNow ? ` Scoring now gets ${a.scoreNow.points} in ${CAT_INFO[a.scoreNow.cat].name}.` : '';
      return `${what} That averages about ${Math.round(a.expected)} points this turn.${now}`;
    }
    const cat = a.cat!;
    setHintState({ cat });
    setPending(cat);
    const nm = CAT_INFO[cat].name;
    if (a.points === 0) return `Nothing fits well. Put a 0 in ${nm}: it is the cheapest box to lose. Small mercies.`;
    if (isJoker(g.dice, p.card)) return `A joker. Score ${nm} for ${a.points}${cupBonusFor(g.dice, p.card) ? ', plus the 100 bonus' : ''}. Rules are rules.`;
    if (UPPER.includes(cat)) return `Score ${nm} for ${a.points}. Three or more of a number keeps you on course for the 35 bonus.`;
    if (g.rolls < MAX_ROLLS) return `Stop rolling and score ${nm} for ${a.points}. Rolling again is more likely to spoil it.`;
    return `Score ${nm} for ${a.points}. It is the best use of these dice. Tap it twice.`;
  };
  useEffect(() => {
    ctx.setHint(() => hintRef.current());
    return () => ctx.setHint(null);
  }, []);

  // ---- toolbar ----
  useEffect(() => {
    ctx.setToolbar(
      <button class="btn btn--small" data-tut="new" disabled={tut} onClick={() => setShowSetup(true)}>New game</button>,
    );
    return () => ctx.setToolbar(null);
  }, [tut]);

  if (showSetup || !game) {
    return (
      <div class="dice-cup">
        <DiceDefs />
        <SetupPanel setup={setup} onChange={setSetup} onStart={() => start(setup)} onCancel={game ? () => setShowSetup(false) : undefined} best={ctx.getStats().bestScores.solo} />
      </div>
    );
  }

  const rollsLeft = MAX_ROLLS - game.rolls;
  const status = game.over ? 'Game over'
    : cur!.kind === 'bot' ? `${cur!.name} is rolling…`
    : game.rolls === 0 ? `${game.players.length > 1 ? cur!.name + ': ' : ''}shake the cup to roll`
    : rollsLeft > 0 ? 'Tap dice to hold them, then roll again, or score a box'
    : 'Choose a box to score';

  return (
    <div class={`dice-cup ${still ? 'dice-cup--still' : ''}`}>
      <DiceDefs />
      <div class="dice-cup-layout">
        <section class="dice-cup-play">
          <div class="dice-cup-banner" role="status" aria-live="polite">
            <span class="dice-cup-round">Round {roundNo(game)} of 13</span>
            {game.players.length > 1 && <strong class="dice-cup-who">{cur!.name}</strong>}
            <span class="dice-cup-status">{status}</span>
          </div>
          <div class="dice-cup-felt" data-tut="tray">
            <button class="dice-cup-cup" onClick={roll} disabled={!humanTurn || rollsLeft === 0} aria-label={`Shake the cup and roll (${rollsLeft} roll${rollsLeft === 1 ? '' : 's'} left)`} data-tut="cup">
              <Cup shaking={shaking} />
            </button>
            <div class={`dice-cup-dice ${game.rolls === 0 ? 'is-empty' : ''}`} data-tut="dice">
              {game.dice.map((d, i) => {
                const held = game.rolls > 0 && game.held[i];
                return (
                  <button
                    class={`dice-cup-die ${held ? 'is-held' : ''} ${rolling && !held ? 'is-rolling' : ''} ${shaking && !held ? 'is-gone' : ''} ${hint?.hold?.[i] ? 'is-hint' : ''}`}
                    style={{ '--d': `${i * 55}ms` } as Record<string, string>}
                    aria-pressed={held}
                    aria-label={`Die showing ${d}${held ? ', held' : ''}`}
                    disabled={!humanTurn || game.rolls === 0 || game.rolls >= MAX_ROLLS}
                    onClick={() => toggleHold(i)}
                    data-tut={`die-${i}`}
                  >
                    {game.rolls === 0 ? <span class="dice-cup-ghost" /> : <Die value={d} tilt={held ? 0 : tilts[i]} />}
                    <span class="dice-cup-heldtag">{held ? 'Held' : ''}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <div class="dice-cup-actions">
            <button class="btn btn--primary dice-cup-rollbtn" onClick={roll} disabled={!humanTurn || rollsLeft === 0} data-tut="roll">
              {game.rolls === 0 ? 'Roll the dice' : rollsLeft > 0 ? `Roll again (${rollsLeft} left)` : 'No rolls left'}
            </button>
            <div class="dice-cup-pips" aria-label={`${rollsLeft} rolls left`}>
              {[0, 1, 2].map((k) => <span class={k < game.rolls ? 'is-used' : ''} />)}
            </div>
          </div>
          {pending && humanTurn && (
            <p class="dice-cup-confirm">Tap <strong>{CAT_INFO[pending].name}</strong> again to score {scoreFor(pending, game.dice, cur!.card) + cupBonusFor(game.dice, cur!.card)}.</p>
          )}
        </section>
        <ScoreSheet game={game} pending={pending} hintCat={hint?.cat ?? null} flash={flash} canTap={humanTurn} onTap={tapBox} />
      </div>
    </div>
  );
}

function headName(name: string, n: number): string {
  if (n < 4) return name;
  const m = /^Player (\d)$/.exec(name);
  if (m) return `P${m[1]}`;
  return name.split(' ')[0].slice(0, n >= 5 ? 4 : 6);
}

function countCups(n: DCState, seat: number) {
  const c = n.players[seat].card;
  return (c.cup === 50 ? 1 : 0) + c.cupBonus / 100;
}

function SetupPanel({ setup, onChange, onStart, onCancel, best }: { setup: Setup; onChange: (s: Setup) => void; onStart: () => void; onCancel?: () => void; best?: number }) {
  const set = (p: Partial<Setup>) => onChange({ ...setup, ...p });
  const bot = def.bots!.find((b) => b.id === setup.level)!;
  const seats = setup.names.map((_, i) => setup.seats?.[i] ?? null);
  return (
    <div class="dice-cup-setup panel" data-tut="setup">
      <h2>Who is playing?</h2>
      <Segmented label="Mode" options={MODES} value={setup.mode} onChange={(mode) => {
        if (mode !== 'family' || setup.seats) return set({ mode });
        // first time at the family table: seat the family, active player first
        const seats = defaultSeats(setup.names.length);
        set({ mode, seats, names: setup.names.map((n, i) => profileName(seats[i]) ?? n) });
      }} />
      {setup.mode === 'solo' && <p class="muted">Thirteen turns, just you. {best != null ? `Your best is ${best}.` : 'Set a best score to beat.'}</p>}
      {setup.mode === 'bots' && (
        <>
          <div class="dice-cup-row"><span>Opponents</span>
            <Segmented label="Number of bots" options={[{ id: '1', label: '1' }, { id: '2', label: '2' }, { id: '3', label: '3' }]} value={String(setup.bots)} onChange={(v) => set({ bots: Number(v) })} />
          </div>
          <div class="dice-cup-row"><span>Level</span><Segmented label="Bot level" options={LEVELS} value={setup.level} onChange={(level) => set({ level })} /></div>
          <p class="muted">{bot.name} (about {bot.rating}): {bot.blurb}</p>
        </>
      )}
      {setup.mode === 'family' && (
        <div class="dice-cup-names">
          {setup.names.map((n, i) => (
            <div class="dice-cup-name">
              <label>
                <span class="sr-only">Player {i + 1}</span>
                <input class="input" value={n} maxLength={16} onInput={(e) => set({ names: setup.names.map((x, k) => (k === i ? (e.target as HTMLInputElement).value : x)) })} />
              </label>
              {setup.names.length > 2 && <button class="btn btn--small" aria-label={`Remove ${n || 'player'}`} onClick={() => set({ names: setup.names.filter((_, k) => k !== i), seats: seats.filter((_, k) => k !== i) })}>Remove</button>}
            </div>
          ))}
          {setup.names.length < 6 && <button class="btn btn--small" onClick={() => {
            const next = profilesStore.get().find((p) => !seats.includes(p.id));
            set({ names: [...setup.names, next?.name ?? `Player ${setup.names.length + 1}`], seats: [...seats, next?.id ?? null] });
          }}>Add a player</button>}
          <PickPlayers seats={seats} labels={setup.names.map((_, i) => `Player ${i + 1}`)} label="Who is who? (for the family ledger)"
            onChange={(next) => set({ seats: next, names: setup.names.map((n, i) => (next[i] !== seats[i] ? profileName(next[i]) ?? (next[i] === null ? `Player ${i + 1}` : n) : n)) })} />
          <p class="muted">Pass the device round. Each person plays their own column.</p>
        </div>
      )}
      <div class="dice-cup-row dice-cup-row--end">
        {onCancel && <button class="btn" onClick={onCancel}>Back to the game</button>}
        <button class="btn btn--primary" onClick={onStart}>Start</button>
      </div>
    </div>
  );
}

function ScoreSheet({ game, pending, hintCat, flash, canTap, onTap }: {
  game: DCState; pending: Cat | null; hintCat: Cat | null; flash: { player: number; cat: Cat } | null; canTap: boolean; onTap: (c: Cat) => void;
}) {
  const n = game.players.length;
  const p = game.players[game.cur];
  const allowed = game.rolls > 0 && !game.over ? new Set(allowedCats(game.dice, p.card)) : new Set<Cat>();
  const short = n > 2;
  const row = (c: Cat) => (
    <tr class={hintCat === c ? 'is-hint' : ''}>
      <th scope="row">
        <span class="dice-cup-cat">{CAT_INFO[c].name}</span>
        <span class="dice-cup-rule">{CAT_INFO[c].rule}</span>
      </th>
      {game.players.map((q, i) => {
        const v = q.card[c];
        const mine = i === game.cur && !game.over;
        if (v !== null) return <td class={`is-ink ${flash && flash.player === i && flash.cat === c ? 'is-flash' : ''}`}>{v}</td>;
        if (!mine || game.rolls === 0) return <td />;
        const ok = allowed.has(c);
        const pot = ok ? scoreFor(c, game.dice, q.card) + cupBonusFor(game.dice, q.card) : null;
        return (
          <td class="dice-cup-cell">
            <button
              class={`dice-cup-pencil ${pending === c ? 'is-pending' : ''} ${pot === 0 ? 'is-zero' : ''}`}
              disabled={!canTap || !ok}
              onClick={() => onTap(c)}
              aria-label={`${CAT_INFO[c].name}: score ${pot ?? 'not allowed'}`}
              data-tut={`box-${c}`}
            >{ok ? pot : '–'}</button>
          </td>
        );
      })}
    </tr>
  );
  const t = game.players.map((q) => totals(q.card));
  return (
    <section class={`dice-cup-sheet ${short ? 'is-many' : ''}`} data-tut="sheet" style={{ '--cols': String(n) } as Record<string, string>}>
      <table>
        <thead>
          <tr><th class="dice-cup-title">Score card</th>{game.players.map((q, i) => <th class={i === game.cur && !game.over ? 'is-cur' : ''} title={q.name}>{headName(q.name, n)}</th>)}</tr>
        </thead>
        <tbody>
          {UPPER.map(row)}
          <tr class="dice-cup-sub">
            <th scope="row"><span class="dice-cup-cat">Upper total</span><span class="dice-cup-rule">63 or more earns the bonus</span></th>
            {t.map((x) => <td>{x.upper}{x.upper < UPPER_TARGET && n < 4 && <small class="dice-cup-need"> /63</small>}</td>)}
          </tr>
          <tr class="dice-cup-sub" data-tut="bonus">
            <th scope="row"><span class="dice-cup-cat">Bonus</span><span class="dice-cup-rule">35 points</span></th>
            {t.map((x) => <td>{x.bonus || ''}</td>)}
          </tr>
          {LOWER.map(row)}
          <tr class="dice-cup-sub">
            <th scope="row"><span class="dice-cup-cat">Extra Full Cups</span><span class="dice-cup-rule">100 each after a 50</span></th>
            {t.map((x) => <td>{x.cupBonus || ''}</td>)}
          </tr>
        </tbody>
        <tfoot>
          <tr><th scope="row">Total</th>{t.map((x) => <td>{x.total}</td>)}</tr>
        </tfoot>
      </table>
    </section>
  );
}
