/**
 * Podrick's Problem: the daily mate puzzle (see problem.ts). Played with the Academy's mate-puzzle board, so
 * hints, best-defence replies and stars work the same way. Recorded once per day with `daily: date`.
 */
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { GameContext } from '@/core/context';
import { todayKey } from '@/core/rng';
import { playSound } from '@/ui/sound';
import { Chess } from './engine';
import { LevelBody } from './academy/Challenge';
import { Stars } from './academy/Academy';
import { dailyProblem } from './problem';
import { ModeArt, modeInfo } from './modes';
import './academy/academy.css';

const MODE = modeInfo('problem');
const LINES = {
  solved3: ['Solved cleanly. I am almost impressed. Almost.', 'Clean as a whistle. Nobody whistles here any more.'],
  solved: ['Solved. Not elegantly, but the king is just as dead.', 'Solved, eventually. The king had time to write a will.'],
  again: 'Already done today. Play it again if you like; the ledger is not listening.',
};
const pick = (xs: string[]) => xs[Math.floor(Math.random() * xs.length)];

export default function Problem({ ctx, onExit }: { ctx: GameContext; onExit: () => void }) {
  const date = useMemo(() => todayKey(), []);
  const p = useMemo(() => dailyProblem(date), [date]);
  const [attempt, setAttempt] = useState(0);
  const [done, setDone] = useState(() => ctx.getDaily().history[date] ?? null);
  const [result, setResult] = useState<{ stars: number; note?: string } | null>(null);
  const [revealed, setRevealed] = useState(false);
  const me = p.fen.split(' ')[1] === 'b' ? 'Black' : 'White';

  useEffect(() => {
    ctx.setToolbar(<button class="btn btn--small" onClick={onExit}>Back to the board</button>);
    ctx.say(done ? LINES.again : `${MODE.podrick} ${me} to mate in ${p.n}.`, 'point', { timeoutMs: 9000 });
  }, []);

  const solved = (stars: number, note?: string) => {
    if (result) return;
    setResult({ stars, note });
    playSound('ui-fanfare');
    if (!done) {
      const summary = ctx.record({ outcome: 'win', difficulty: 'problem', daily: date, dailyDetail: `${stars}/3`, score: stars, counters: { problemsSolved: 1 } });
      setDone({ outcome: 'win', score: stars, detail: `${stars}/3` });
      ctx.showResult({
        title: 'Problem solved', summary, pose: 'cheer',
        body: `${pick(stars === 3 ? LINES.solved3 : LINES.solved)} Tomorrow brings another. It always does.`,
        actions: [{ label: 'Back to the board', onClick: onExit }, { label: 'Look again', primary: true, onClick: () => {} }],
      });
    } else ctx.say(pick(stars === 3 ? LINES.solved3 : LINES.solved), 'cheer');
  };

  const giveUp = () => {
    setRevealed(true);
    if (!done) {
      ctx.record({ outcome: 'loss', difficulty: 'problem', daily: date, dailyDetail: 'X', counters: { problemsRevealed: 1 } });
      setDone({ outcome: 'loss', detail: 'X' });
    }
    ctx.say(`The answer: ${sanLine(p.fen, p.line)}. Try it on the board; it still works.`, 'point', { important: true, timeoutMs: 14000 });
  };

  const prettyDate = new Date(date + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  return (
    <div class="chess-ac chess-problem">
      <header class="chess-ac-head chess-problem__head">
        <ModeArt mode={MODE} class="chess-problem__art" />
        <div>
          <h2>{MODE.name}</h2>
          <p class="small">{prettyDate} · {me} to mate in {p.n}</p>
        </div>
        {done && <span class="chess-ac-head__best">{done.outcome === 'win' ? <>Today <Stars n={done.score ?? 1} /></> : 'Answer seen'}</span>}
      </header>
      <LevelBody key={attempt} ctx={ctx} spec={{ kind: 'mate', fen: p.fen, n: p.n, solutions: p.solutions, line: p.line }} solved={!!result} onSolved={solved} />
      {result && (
        <div class="panel chess-ac-result" role="status">
          <Stars n={result.stars} big />
          <p>{result.note}</p>
          <div class="chess__actions">
            <button class="btn btn--small" onClick={() => { setResult(null); setAttempt(attempt + 1); }}>Again</button>
            <button class="btn btn--small btn--primary" onClick={onExit}>Back to the board</button>
          </div>
        </div>
      )}
      {!result && (
        <div class="chess-ac-nav">
          <button class="btn btn--small btn--ghost" onClick={() => setAttempt(attempt + 1)}>Restart</button>
          <button class="btn btn--small btn--ghost" disabled={revealed} onClick={giveUp}>Show the answer</button>
        </div>
      )}
      {revealed && <p class="small center chess-problem__answer">Answer: {sanLine(p.fen, p.line)}</p>}
    </div>
  );
}

function sanLine(fen: string, line: string[]): string {
  const c = new Chess(fen);
  const out: string[] = [];
  for (const u of line) { const m = c.move(u); if (!m) break; out.push(m.san); }
  return out.join(' ');
}
