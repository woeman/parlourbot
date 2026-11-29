/** An opening course: ideas, main line, traps, practice from memory, and playing it out against a bot. */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { GameContext } from '@/core/context';
import { Segmented } from '@/ui/Segmented';
import { playSound } from '@/ui/sound';
import { Chess, newGame, playMove, turnOf, type ChessGame, type MoveInfo } from '../engine';
import { Board, lastMoveOf, type Arrow } from '../Board';
import { botMove } from '../botClient';
import type { Course, Line } from './openings';

type Section = 'ideas' | 'main' | 'traps' | 'drill' | 'play';
export interface CourseProps {
  ctx: GameContext;
  course: Course;
  done: (key: string) => boolean;
  markDone: (key: string) => void;
  stars: (key: string) => number;
  award: (key: string, stars: number) => void;
}

const SECTIONS: { id: Section; label: string }[] = [
  { id: 'ideas', label: 'Ideas' }, { id: 'main', label: 'Main line' }, { id: 'traps', label: 'Traps' }, { id: 'drill', label: 'Practise' }, { id: 'play', label: 'Play it out' },
];

/** replay SAN moves; returns FENs (index k = after k moves) and MoveInfos */
function replay(moves: string[]): { fens: string[]; infos: MoveInfo[] } {
  const c = new Chess();
  const fens = [c.fen()], infos: MoveInfo[] = [];
  for (const m of moves) { const mi = c.move(m)!; infos.push(mi); fens.push(c.fen()); }
  return { fens, infos };
}

export function CourseView(p: CourseProps) {
  const [sec, setSec] = useState<Section>('ideas');
  const tick = (s: Section) => (s === 'drill' ? p.stars(`${p.course.id}:drill`) > 0 : p.done(`${p.course.id}:${s}`));
  return (
    <div class="chess-ac-course">
      <div class="chess-ac-sections">
        <Segmented label="Course section" options={SECTIONS.map((s) => ({ id: s.id, label: (tick(s.id) ? '✓ ' : '') + s.label }))} value={sec} onChange={setSec} />
      </div>
      {sec === 'ideas' && <Ideas key="i" {...p} />}
      {sec === 'main' && <Walker key="m" {...p} line={p.course.main} doneKey={`${p.course.id}:main`} />}
      {sec === 'traps' && <Traps key="t" {...p} />}
      {sec === 'drill' && <Practise key="d" {...p} />}
      {sec === 'play' && <PlayOut key="p" {...p} />}
    </div>
  );
}

function Layout({ board, children }: { board: preact.ComponentChildren; children: preact.ComponentChildren }) {
  return (
    <div class="chess chess-ac-level">
      <div class="chess__main">{board}</div>
      <aside class="chess__side">{children}</aside>
    </div>
  );
}

function Ideas({ ctx, course, markDone }: CourseProps) {
  const [i, setI] = useState(0);
  const st = course.ideas[i];
  const fen = useMemo(() => replay(st.moves).fens[st.moves.length], [i]);
  useEffect(() => { if (i === course.ideas.length - 1) markDone(`${course.id}:ideas`); }, [i]);
  useEffect(() => { ctx.setHint(() => st.text); return () => ctx.setHint(null); }, [i]);
  return (
    <Layout board={<Board fen={fen} orientation={course.side} interactive={false} arrows={st.arrows} marks={st.marks} lastMove={null} sound={false} />}>
      <p class="chess__status">{course.name}: the ideas ({i + 1}/{course.ideas.length})</p>
      <div class="panel chess-ac-brief"><p>{st.text}</p></div>
      <div class="chess__actions">
        <button class="btn btn--small" disabled={i === 0} onClick={() => setI(i - 1)}>Back</button>
        <button class="btn btn--small btn--primary" disabled={i === course.ideas.length - 1} onClick={() => setI(i + 1)}>Next</button>
      </div>
    </Layout>
  );
}

function Walker({ ctx, course, line, doneKey, markDone }: CourseProps & { line: Line; doneKey: string }) {
  const { fens, infos } = useMemo(() => replay(line.moves), [line]);
  const [k, setK] = useState(0);
  const n = line.moves.length;
  useEffect(() => { if (k === n) markDone(doneKey); }, [k]);
  const note = k === 0 ? 'Step through the moves with Next.' : line.notes[k - 1] ?? '';
  const lm = k ? infos[k - 1] : null;
  useEffect(() => { ctx.setHint(() => (k < n ? `Next comes ${infos[k].san}. ${line.notes[k] ?? ''}` : line.moral ?? 'That is the line.')); return () => ctx.setHint(null); }, [k, line]);
  return (
    <Layout board={<Board fen={fens[k]} orientation={course.side} interactive={false} lastMove={lm ? { from: lm.from, to: lm.to } : null} />}>
      <p class="chess__status">{line.name}</p>
      <div class="panel chess-ac-brief">
        <p>{lm ? <strong>{moveLabel(k - 1, lm.san)} </strong> : null}{note}</p>
        {k === n && line.moral && <p class="chess-ac-moral">{line.moral}</p>}
      </div>
      <div class="chess__actions">
        <button class="btn btn--small" disabled={k === 0} onClick={() => setK(0)} aria-label="To the start">«</button>
        <button class="btn btn--small" disabled={k === 0} onClick={() => setK(k - 1)}>Back</button>
        <button class="btn btn--small btn--primary" disabled={k === n} onClick={() => setK(k + 1)}>Next</button>
        <button class="btn btn--small" disabled={k === n} onClick={() => setK(n)} aria-label="To the end">»</button>
      </div>
      <MoveStrip sans={infos.map((x) => x.san)} at={k} onPick={setK} />
    </Layout>
  );
}

const moveLabel = (i: number, san: string) => `${Math.floor(i / 2) + 1}.${i % 2 ? '..' : ''} ${san}`;

function MoveStrip({ sans, at, onPick }: { sans: string[]; at: number; onPick: (k: number) => void }) {
  return (
    <div class="panel chess-ac-moves" aria-label="Moves">
      {sans.map((s, i) => (
        <button type="button" class={`chess-ac-mv ${i === at - 1 ? 'is-on' : ''}`} onClick={() => onPick(i + 1)}>
          {i % 2 === 0 && <span class="chess-ac-mv__no">{i / 2 + 1}.</span>}{s}
        </button>
      ))}
    </div>
  );
}

function Traps(p: CourseProps) {
  const [t, setT] = useState(0);
  const trap = p.course.traps[t];
  return (
    <>
      {p.course.traps.length > 1 && (
        <div class="chess-ac-sections"><Segmented label="Trap" options={p.course.traps.map((x, i) => ({ id: String(i), label: `Trap ${i + 1}` }))} value={String(t)} onChange={(v) => setT(+v)} /></div>
      )}
      <Walker key={t} {...p} line={trap} doneKey={`${p.course.id}:traps`} />
    </>
  );
}

function Practise({ ctx, course, award, stars }: CourseProps) {
  const { fens, infos } = useMemo(() => replay(course.main.moves), [course]);
  const n = infos.length;
  const myTurn = (k: number) => (k % 2 === 0) === (course.side === 'w');
  const [k, setK] = useState(0);
  const [arrows, setArrows] = useState<Arrow[]>([]);
  const [msg, setMsg] = useState('Play your side of the main line from memory. The book answers.');
  const errors = useRef(0);
  const live = useRef(true);
  useEffect(() => () => { live.current = false; }, []);
  // the book moves first when the student has Black, and after each correct move
  useEffect(() => {
    if (k >= n || myTurn(k)) return;
    const t = setTimeout(() => { if (live.current) setK(k + 1); }, k === 0 ? 400 : 650);
    return () => clearTimeout(t);
  }, [k]);
  useEffect(() => {
    if (k !== n) return;
    const s = errors.current === 0 ? 3 : errors.current <= 2 ? 2 : 1;
    award(`${course.id}:drill`, s);
    playSound('ui-fanfare');
    setMsg(`Line complete with ${errors.current === 0 ? 'no slips. Word perfect' : `${errors.current} slip${errors.current > 1 ? 's' : ''}`}. ${course.main.notes[n - 1] ?? ''}`);
    ctx.say(errors.current === 0 ? 'Word perfect. I have nothing to add, which is rare.' : 'Done. The book forgives you. I am considering it.', 'bow');
  }, [k]);
  useEffect(() => {
    ctx.setHint(() => {
      if (k >= n || !myTurn(k)) return 'Wait for the book to move. It reads slowly.';
      setArrows([{ from: infos[k].from, to: infos[k].to, color: 'info' }]);
      errors.current++;
      return `The book move is ${infos[k].san}. ${course.main.notes[k] ?? ''}`;
    });
    return () => ctx.setHint(null);
  }, [k]);
  const onMove = (m: MoveInfo) => {
    if (k >= n || !myTurn(k)) return;
    const want = infos[k];
    if (m.uci === want.uci) {
      setArrows([]);
      setMsg(`${moveLabel(k, want.san)}: ${course.main.notes[k] ?? 'Correct.'}`);
      setK(k + 1);
      return;
    }
    errors.current++;
    playSound('oops');
    setArrows([{ from: want.from, to: want.to, color: 'info' }]);
    setMsg(`${m.san} is playable in life, but the line goes ${want.san}. ${course.main.notes[k] ?? ''} Play the arrow.`);
  };
  const restart = () => { errors.current = 0; setArrows([]); setK(0); setMsg('Again, from the top. Repetition: the mother of learning and of boredom.'); };
  const lm = k ? infos[k - 1] : null;
  return (
    <Layout board={<Board fen={fens[k]} orientation={course.side} movable={k < n && myTurn(k) ? course.side : 'none'} onMove={onMove} arrows={arrows} lastMove={lm ? { from: lm.from, to: lm.to } : null} />}>
      <p class="chess__status">{k >= n ? `Done · best ${stars(`${course.id}:drill`)} of 3 stars` : myTurn(k) ? `Your move (${Math.floor(k / 2) + 1}${k % 2 ? '...' : '.'})` : 'The book replies…'}</p>
      <div class="panel chess-ac-brief"><p>{msg}</p></div>
      <div class="chess__actions"><button class="btn btn--small" onClick={restart}>Start again</button></div>
    </Layout>
  );
}

const BOTS = [{ id: 'pip', label: 'Pip ~400' }, { id: 'maud', label: 'Maud ~800' }, { id: 'curate', label: 'Curate ~1100' }, { id: 'colonel', label: 'Colonel ~1400' }, { id: 'lady', label: 'Lady G ~1700' }];

function PlayOut({ ctx, course, markDone }: CourseProps) {
  const startGame = () => course.main.moves.reduce((g: ChessGame, m) => playMove(g, m)!, newGame());
  const [level, setLevel] = useState('curate');
  const [game, setGame] = useState<ChessGame | null>(null);
  const [thinking, setThinking] = useState(false);
  const token = useRef(0);
  const me = course.side;
  const botTurn = !!game && !game.result && turnOf(game) !== me;
  useEffect(() => {
    if (!game || !botTurn) return;
    const my = ++token.current;
    setThinking(true);
    botMove(game, level).then((ch) => {
      if (token.current !== my) return;
      setThinking(false);
      const n = playMove(game, ch.uci);
      if (n) setGame(n);
    }).catch(() => { if (token.current === my) setThinking(false); });
    return () => { token.current++; };
  }, [game, botTurn]);
  useEffect(() => {
    if (!game?.result) return;
    markDone(`${course.id}:play`);
    const won = (game.result === '1-0') === (me === 'w') && game.result !== '1/2-1/2';
    playSound(won ? 'win' : game.result === '1/2-1/2' ? 'chime' : 'oops');
    ctx.say(won ? 'Won from the opening you just learned. Theory pays, occasionally.' : game.result === '1/2-1/2' ? 'A draw. Honours even, which is to say none.' : 'Lost. The opening was fine. The rest was chess.', won ? 'cheer' : 'bow', { important: true });
  }, [game?.result]);
  useEffect(() => { ctx.setHint(() => 'Follow the plan from the ideas: develop, castle, and fight for the centre.'); return () => ctx.setHint(null); }, []);
  if (!game) {
    return (
      <div class="panel chess-ac-start">
        <p>Play the rest of the game from the end of the main line, as {me === 'w' ? 'White' : 'Black'}. This game is not rated.</p>
        <BotChoice value={level} onChange={setLevel} />
        <button class="btn btn--primary" onClick={() => { setGame(startGame()); ctx.say('The opening is behind you. Now the hard part: everything else.', 'bow'); }}>Start from move {Math.floor(course.main.moves.length / 2) + 1}</button>
      </div>
    );
  }
  const status = game.result ? (game.result === '1/2-1/2' ? 'Draw' : `${game.result === '1-0' ? 'White' : 'Black'} wins`) : thinking ? 'Thinking…' : turnOf(game) === me ? 'Your move' : '';
  return (
    <Layout board={<Board fen={game.fen} orientation={me} movable={game.result || botTurn ? 'none' : me} onMove={(m) => { const n = playMove(game, m.uci); if (n) setGame(n); }} lastMove={lastMoveOf(game)} />}>
      <p class="chess__status" aria-live="polite">{status}</p>
      <div class="chess__actions">
        <button class="btn btn--small" onClick={() => { token.current++; setThinking(false); setGame(null); }}>{game.result ? 'Play again' : 'Abandon'}</button>
      </div>
    </Layout>
  );
}

function BotChoice({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return <div class="chess-ac-bots"><Segmented label="Opponent" options={BOTS} value={value} onChange={onChange} /></div>;
}
