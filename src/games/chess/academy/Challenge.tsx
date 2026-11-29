/**
 * Playing one Academy challenge level. Each kind has its own small component; they all report back
 * through `onSolved(stars)`. Stars: 3 = clean (no mistakes, no hints), 2 = one slip or a hint, 1 = solved.
 */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { GameContext } from '@/core/context';
import { mulberry32, randomSeed } from '@/core/rng';
import { playSound } from '@/ui/sound';
import { Chess, sqIndex, sqName, PIECE_NAMES, type Color, type MoveInfo, type Sq } from '../engine';
import { Board, type Arrow, type Mark } from '../Board';
import { PieceIcon } from '../pieces';
import type { LevelSpec } from './types';
import { stillForced, stubbornReply } from './mate';
import { probe, rateMoves, kpkBestMove } from './kpk';
import { applyDrill, dangerSquares, guardsOf, drillStars, drillTargets, initDrill, solveDrill, type DrillSpec, type DrillState } from './drills';
import { hiddenStars, queenSees, type Clue, type HiddenQueenSpec } from './hiddenQueen';
import { pawnApply, pawnBotMove, pawnMoves, pawnStart, pawnWinningMoves, type PawnState } from './pawnwar';
import { DrillBoard, type DrillMark, type DrillPieceAt } from './DrillBoard';
import { line } from './lines';

export interface LevelProps {
  ctx: GameContext;
  spec: LevelSpec;
  onSolved: (stars: number, note?: string) => void;
  solved: boolean;
}

const cleanStars = (mistakes: number, hints: number) => Math.max(1, 3 - Math.min(2, mistakes + (hints > 0 ? 1 : 0)));
const sideName = (c: Color) => (c === 'w' ? 'White' : 'Black');

export function LevelBody(p: LevelProps) {
  const s = p.spec;
  if (s.kind === 'mate' || s.kind === 'tactic') return <ScriptedLevel {...p} />;
  if (s.kind === 'kpk') return <KpkLevel {...p} />;
  if (s.kind === 'drill') return <DrillLevel {...p} drill={s.drill} />;
  if (s.kind === 'hidden') return <HiddenLevel {...p} hq={s.spec} />;
  return <PawnWarLevel {...p} />;
}

/** shared frame: board column + side panel */
function Frame({ top, board, status, brief, actions }: { top: preact.ComponentChildren; board: preact.ComponentChildren; status: string; brief: preact.ComponentChildren; actions?: preact.ComponentChildren }) {
  return (
    <div class="chess chess-ac-level">
      <div class="chess__main">
        <div class="chess__strip">{top}</div>
        {board}
      </div>
      <aside class="chess__side">
        <p class="chess__status" aria-live="polite">{status}</p>
        <div class="panel chess-ac-brief">{brief}</div>
        {actions && <div class="chess__actions">{actions}</div>}
      </aside>
    </div>
  );
}

function ToMove({ c, text }: { c: Color; text: string }) {
  return <><span class={`chess__swatch chess__swatch--${c}`} aria-hidden="true" /><span class="chess__name">{text}</span></>;
}

// ------------------------------------------------------------------ mates and tactics

function ScriptedLevel({ ctx, spec, onSolved, solved }: LevelProps) {
  const s = spec as Extract<LevelSpec, { kind: 'mate' | 'tactic' }>;
  const me: Color = s.fen.split(' ')[1] === 'b' ? 'b' : 'w';
  const total = s.kind === 'mate' ? s.n : Math.ceil(s.line.length / 2);
  const [fen, setFen] = useState(s.fen);
  const [step, setStep] = useState(0);
  const [last, setLast] = useState<{ from: Sq; to: Sq } | null>(null);
  const [busy, setBusy] = useState(false);
  const [marks, setMarks] = useState<Mark[]>([]);
  const [arrows, setArrows] = useState<Arrow[]>([]);
  const mistakes = useRef(0);
  const hints = useRef(0);
  const live = useRef(true);
  useEffect(() => () => { live.current = false; }, []);

  /** a good move for the player now (UCI) */
  const goodMove = (): string | null => {
    if (s.kind === 'tactic') return s.line[step * 2];
    const k = s.n - step;
    if (step === 0) return s.solutions[0];
    const c = new Chess(fen);
    for (const m of c.moves()) {
      c.move(m.uci);
      const ok = c.isCheckmate() || stillForced(c.fen(), k);
      c.undo();
      if (ok) return m.uci;
    }
    return null;
  };

  useEffect(() => {
    ctx.setHint(() => {
      if (solved) return 'Solved already. Hints for the past are called regrets.';
      const u = goodMove();
      if (!u) return null;
      const c = new Chess(fen);
      const mi = c.find(u)!;
      hints.current++;
      if (hints.current === 1) {
        setMarks([{ square: mi.from, kind: 'ring', color: 'warn' }]);
        const theme = s.kind === 'tactic' ? THEME_HINT[s.theme] : s.n === 1 ? 'Look for a check the king cannot escape.' : 'Start with checks, then captures.';
        return `Look at your ${PIECE_NAMES[mi.piece]} on ${mi.from}. ${theme}`;
      }
      setArrows([{ from: mi.from, to: mi.to, color: 'good' }]);
      return `Play ${mi.san}.`;
    });
    return () => ctx.setHint(null);
  }, [fen, step, solved]);

  const onMove = (m: MoveInfo) => {
    if (busy || solved) return;
    const c = new Chess(fen);
    c.move(m.uci);
    const after = c.fen();
    let ok: boolean, finished = false;
    if (s.kind === 'mate') {
      const k = s.n - step;
      ok = m.mate || (step === 0 ? s.solutions.includes(m.uci) : stillForced(after, k));
      finished = m.mate;
    } else {
      const expected = s.line[step * 2];
      const alt = step > 0 && (s.alts[step - 1] ?? []).includes(m.uci);
      ok = m.uci === expected || alt || m.mate;
      finished = ok && (m.uci !== expected || step * 2 + 1 >= s.line.length || m.mate);
    }
    if (!ok) {
      mistakes.current++;
      playSound('oops');
      setMarks([{ square: m.to, kind: 'cross', color: 'bad' }]);
      ctx.say(wrongWhy(fen, m, s), 'oops', { important: true });
      return;
    }
    setFen(after);
    setLast({ from: m.from, to: m.to });
    setMarks([]);
    setArrows([]);
    if (finished) {
      const note = s.kind === 'tactic' ? s.text : s.theme === 'backrank' ? 'Checkmate on the back rank: the king\'s own pawns blocked his escape.' : 'Checkmate.';
      onSolved(cleanStars(mistakes.current, hints.current), note);
      return;
    }
    setBusy(true);
    setTimeout(() => {
      if (!live.current) return;
      const reply = s.kind === 'mate' ? stubbornReply(after, s.n - step - 1) : s.line[step * 2 + 1];
      if (!reply) { setBusy(false); return; }
      const c2 = new Chess(after);
      const r = c2.move(reply)!;
      setFen(c2.fen());
      setLast({ from: r.from, to: r.to });
      setStep(step + 1);
      setBusy(false);
      if (r.captured) ctx.say(`${sideName(r.color)} takes on ${r.to}. Carry on.`, 'think');
    }, 600);
  };

  const movesLeft = total - step;
  const status = solved ? 'Solved' : busy ? 'The defence considers…' : s.kind === 'mate' ? `${sideName(me)} to mate in ${movesLeft}` : `${sideName(me)} to play and win`;
  const brief = s.kind === 'mate'
    ? <p>{s.n === 1 ? 'Find the checkmate in one move.' : `Checkmate in ${s.n} moves, against the best defence. Any winning first move counts.`}</p>
    : <p>{THEME_BRIEF[s.theme]}</p>;
  return (
    <Frame
      top={<ToMove c={me} text={`You play ${sideName(me)}`} />}
      board={<Board fen={fen} orientation={me} movable={solved || busy ? 'none' : me} onMove={onMove} lastMove={last} marks={marks} arrows={arrows} />}
      status={status}
      brief={brief}
    />
  );
}

const THEME_HINT: Record<string, string> = {
  fork: 'Which square attacks two things at once?',
  pin: 'Line up on a piece with something precious behind it.',
  skewer: 'Attack the big piece; the one behind it is the prize.',
  discovered: 'Move a piece out of another piece\'s way, with a threat of its own.',
  backrank: 'The king cannot leave his back row.',
};
const THEME_BRIEF: Record<string, string> = {
  fork: 'Find the fork: one move that attacks two pieces. Then take what is left behind.',
  pin: 'Find the pin and win material.',
  skewer: 'Find the skewer and win the piece behind.',
  discovered: 'Find the discovered attack and win material.',
  backrank: 'Mate on the back rank.',
};

function wrongWhy(fen: string, m: MoveInfo, s: Extract<LevelSpec, { kind: 'mate' | 'tactic' }>): string {
  const c = new Chess(fen);
  c.move(m.uci);
  if (c.isStalemate()) return 'Stalemate! That would be a draw. A tragedy in one move.';
  if (s.kind === 'mate' && !m.check && s.n === 1) return `${m.san} is not check. Mate needs check. ${line('wrong')}`;
  if (s.kind === 'mate') return `${m.san} lets the king wriggle free. Look for something tighter.`;
  return `${m.san} does not win anything clear. ${THEME_HINT[s.theme]}`;
}

// ------------------------------------------------------------------ king and pawn endings

function KpkLevel({ ctx, spec, onSolved, solved }: LevelProps) {
  const s = spec as Extract<LevelSpec, { kind: 'kpk' }>;
  const me: Color = s.fen.split(' ')[1] === 'b' ? 'b' : 'w';
  const [fen, setFen] = useState(s.fen);
  const [last, setLast] = useState<{ from: Sq; to: Sq } | null>(null);
  const [busy, setBusy] = useState(false);
  const [arrows, setArrows] = useState<Arrow[]>([]);
  const [moves, setMoves] = useState(0);
  const mistakes = useRef(0);
  const hints = useRef(0);
  const live = useRef(true);
  useEffect(() => () => { live.current = false; }, []);
  const HOLD = 12;

  const best = (): string | null => {
    const ms = rateMoves(fen);
    if (s.goal === 'win') {
      const w = ms.filter((m) => m.result === 'win' && (m.uci.length < 5 || m.uci[4] === 'q'));
      w.sort((a, b) => a.dist - b.dist);
      return w[0]?.uci ?? null;
    }
    const d = ms.filter((m) => m.result === 'draw');
    return d[0]?.uci ?? null;
  };
  useEffect(() => {
    ctx.setHint(() => {
      if (solved) return 'Already done. Rest on your laurels; they are the only dry thing here.';
      const u = best();
      if (!u) return null;
      hints.current++;
      const mi = new Chess(fen).find(u)!;
      setArrows([{ from: mi.from, to: mi.to, color: 'good' }]);
      return `${mi.san}. ${s.note}`;
    });
    return () => ctx.setHint(null);
  }, [fen, solved]);

  const onMove = (m: MoveInfo) => {
    if (busy || solved) return;
    const c = new Chess(fen);
    c.move(m.uci);
    const pr = probe(c.pos);
    const bad = !pr || (s.goal === 'win' ? pr.result !== 'win' : pr.result === 'win');
    if (bad) {
      mistakes.current++;
      playSound('oops');
      ctx.say(s.goal === 'win'
        ? `${m.san} lets the defender draw. ${s.note}`
        : `${m.san} loses: the pawn can now be forced through. ${s.note}`, 'oops', { important: true, timeoutMs: 9000 });
      return;
    }
    setFen(c.fen());
    setLast({ from: m.from, to: m.to });
    setArrows([]);
    const n = moves + 1;
    setMoves(n);
    if (s.goal === 'win' && m.promotion) { onSolved(cleanStars(mistakes.current, hints.current), 'Promoted, and the new queen is safe. The rest is a formality, like most funerals.'); return; }
    if (s.goal === 'draw' && (m.captured === 'p' || c.isStalemate() || c.isInsufficientMaterial())) {
      onSolved(cleanStars(mistakes.current, hints.current), m.captured ? 'The pawn is gone. A draw: king against king.' : 'Stalemate. A draw, and a moral victory.');
      return;
    }
    if (s.goal === 'draw' && n >= HOLD) { onSolved(cleanStars(mistakes.current, hints.current), `Held for ${HOLD} moves against perfect play. The pawn is going nowhere.`); return; }
    setBusy(true);
    setTimeout(() => {
      if (!live.current) return;
      const reply = kpkBestMove(c.fen());
      if (!reply) { setBusy(false); return; }
      const r = c.move(reply)!;
      setFen(c.fen());
      setLast({ from: r.from, to: r.to });
      setBusy(false);
      if (s.goal === 'draw' && c.isStalemate()) onSolved(cleanStars(mistakes.current, hints.current), 'Stalemate. You cannot move, so it is a draw.');
    }, 500);
  };

  const status = solved ? 'Done' : busy ? 'Thinking…' : s.goal === 'win' ? `${sideName(me)} to play and win` : `${sideName(me)} to play and draw${moves ? ` (${moves}/${HOLD})` : ''}`;
  return (
    <Frame
      top={<ToMove c={me} text={`You play ${sideName(me)}`} />}
      board={<Board fen={fen} orientation={me} movable={solved || busy ? 'none' : me} onMove={onMove} lastMove={last} arrows={arrows} autoQueen />}
      status={status}
      brief={<p>{s.goal === 'win'
        ? 'Promote the pawn safely. The other king defends perfectly. A wrong move is taken back, with a word of explanation.'
        : `Stop the pawn: take it, force stalemate, or hold for ${HOLD} moves. The other side plays perfectly.`}</p>}
    />
  );
}

// ------------------------------------------------------------------ piece drills

function DrillLevel({ ctx, drill, onSolved, solved }: LevelProps & { drill: DrillSpec }) {
  const [st, setSt] = useState<DrillState>(() => initDrill(drill));
  const [hist, setHist] = useState<DrillState[]>([]);
  const [showDanger, setShowDanger] = useState(true);
  const [arrow, setArrow] = useState<{ from: Sq; to: Sq }[]>([]);
  const [lastFrom, setLastFrom] = useState<Sq | null>(null);
  const hinted = useRef(false);
  const t = drillTargets(drill, st);
  const danger = dangerSquares(st);

  useEffect(() => {
    ctx.setHint(() => {
      if (solved) return 'Done. You may stop staring at it now.';
      const path = solveDrill({ ...drill, start: st.at, stars: drill.mode === 'collect' ? st.left : [], foes: st.foes });
      if (!path) return 'From here it cannot be finished. Undo a move or two.';
      hinted.current = true;
      setArrow([{ from: st.at, to: path[0] }]);
      return `Go to ${path[0]}. From here it takes ${path.length} more move${path.length === 1 ? '' : 's'}.`;
    });
    return () => ctx.setHint(null);
  }, [st, solved]);

  const tap = (sq: Sq) => {
    if (solved) return;
    if (t.ok.includes(sq)) {
      const n = applyDrill(drill, st, sq);
      playSound(drill.mode === 'sweep' && st.foes.some((f) => f.sq === sq) ? 'piece-capture' : st.left.includes(sq) ? 'chime' : 'piece-chess');
      setHist([...hist, st]);
      setSt(n);
      setLastFrom(st.at);
      setArrow([]);
      if (!n.left.length) {
        const stars = drillStars(drill.par, n.moves, hinted.current);
        onSolved(stars, n.moves <= drill.par ? `Done in ${n.moves}: the fewest possible.` : `Done in ${n.moves}. It can be done in ${drill.par}.`);
      }
      return;
    }
    if (t.unsafe.includes(sq)) {
      const g = guardsOf(st, sq)[0];
      ctx.say(`${sq} is guarded${g ? ` by the ${PIECE_NAMES[g.type]} on ${g.sq}` : ''}. Land there and your ${PIECE_NAMES[drill.piece]} is taken.`, 'oops', { important: true });
      return;
    }
    if (sq !== st.at) ctx.say(`The ${PIECE_NAMES[drill.piece]} cannot reach ${sq} in one move.`, 'think');
  };
  const undo = () => { if (!hist.length || solved) return; setSt(hist[hist.length - 1]); setHist(hist.slice(0, -1)); setLastFrom(null); };
  const restart = () => { if (solved) return; setSt(initDrill(drill)); setHist([]); setLastFrom(null); };

  const pieces: DrillPieceAt[] = [{ sq: st.at, type: drill.piece, color: 'w', id: 'me' }, ...st.foes.map((f) => ({ sq: f.sq, type: f.type, color: 'b' as Color, id: f.sq }))];
  const marks: DrillMark[] = [
    ...(lastFrom ? [{ sq: lastFrom, kind: 'last' as const }] : []),
    ...(showDanger ? [...danger].filter((d) => !st.foes.some((f) => f.sq === d)).map((sq) => ({ sq, kind: 'danger' as const })) : []),
    ...(drill.mode === 'collect' ? st.left.map((sq) => ({ sq, kind: 'star' as const })) : []),
    ...(solved ? [] : t.ok.filter((x) => !st.left.includes(x)).map((sq) => ({ sq, kind: 'dot' as const }))),
    ...(solved ? [] : drill.mode === 'sweep' ? t.ok.filter((x) => st.left.includes(x)).map((sq) => ({ sq, kind: 'ring' as const, color: 'rgba(72,128,80,.9)' })) : []),
  ];
  const what = drill.mode === 'collect' ? (drill.stars.length === 1 ? 'Reach the star' : `Collect ${drill.stars.length} stars`) : `Capture all ${drill.foes.length}`;
  return (
    <Frame
      top={<><PieceIcon type={drill.piece} color="w" size={24} /><span class="chess__name">{what} · par {drill.par}</span></>}
      board={<DrillBoard pieces={pieces} marks={marks} onSquare={tap} arrows={arrow} label={`${what}. Your ${PIECE_NAMES[drill.piece]} is on ${st.at}.`} />}
      status={solved ? 'Done' : `Moves: ${st.moves} (par ${drill.par})`}
      brief={<p>{drill.mode === 'collect'
        ? 'Tap a dot to move. Land on every star. Hatched squares are guarded by black pieces: never land there.'
        : 'Tap a pawn or piece to capture it. You may not take one that another is guarding, or land on a guarded square.'}</p>}
      actions={<>
        <button class="btn btn--small" onClick={undo} disabled={!hist.length || solved}>Undo</button>
        <button class="btn btn--small" onClick={restart} disabled={!hist.length || solved}>Start again</button>
        <button class="btn btn--small" aria-pressed={showDanger} onClick={() => setShowDanger(!showDanger)}>{showDanger ? 'Hide guarded squares' : 'Show guarded squares'}</button>
      </>}
    />
  );
}

// ------------------------------------------------------------------ hidden queen

function HiddenLevel({ ctx, hq, onSolved, solved }: LevelProps & { hq: HiddenQueenSpec }) {
  const [guesses, setGuesses] = useState<Clue[]>([]);
  const hinted = useRef(false);
  const occ = useMemo(() => new Set(hq.blockers.map((b) => sqIndex(b.sq))), [hq]);
  const sees = useMemo(() => queenSees(sqIndex(hq.queen), (i) => occ.has(i)), [hq]);
  const clues = [...hq.clues, ...guesses];
  useEffect(() => {
    ctx.setHint(() => {
      if (solved) return 'Found her. She is not pleased.';
      hinted.current = true;
      return `She is somewhere on rank ${hq.queen[1]}. Now check each clue along it.`;
    });
    return () => ctx.setHint(null);
  }, [guesses, solved]);
  const tap = (sq: Sq) => {
    if (solved) return;
    if (hq.blockers.some((b) => b.sq === sq)) { ctx.say('A White piece stands there. She is not hiding under it.', 'think'); return; }
    if (clues.some((c) => c.sq === sq)) return;
    if (sq === hq.queen) {
      playSound('ui-fanfare');
      onSolved(hiddenStars(guesses.length, hinted.current), `There she is, on ${sq}. Every clue fits.`);
      return;
    }
    const hit = sees.has(sqIndex(sq));
    playSound('oops');
    setGuesses([...guesses, { sq, hit }]);
    ctx.say(`Not on ${sq}. ${hit ? 'But she does attack it.' : 'And she does not attack it either.'}`, 'oops', { important: true });
  };
  const pieces: DrillPieceAt[] = [...hq.blockers.map((b) => ({ sq: b.sq, type: b.type, color: 'w' as Color })), ...(solved ? [{ sq: hq.queen, type: 'q' as const, color: 'b' as Color }] : [])];
  const clued = new Set(clues.map((c) => c.sq));
  const marks: DrillMark[] = [];
  for (let s = 0; s < 64; s++) {
    const n = sqName(s);
    if (occ.has(s) || clued.has(n) || (solved && n === hq.queen)) continue;
    marks.push({ sq: n, kind: 'fog' });
  }
  for (const c of clues) marks.push({ sq: c.sq, kind: c.hit ? 'hit' : 'miss' });
  for (const g of guesses) marks.push({ sq: g.sq, kind: 'cross' });
  return (
    <Frame
      top={<><PieceIcon type="q" color="b" size={24} /><span class="chess__name">Where is the queen?</span></>}
      board={<DrillBoard pieces={pieces} marks={marks} onSquare={tap} label="Find the hidden queen" />}
      status={solved ? 'Found' : guesses.length ? `${guesses.length} wrong guess${guesses.length > 1 ? 'es' : ''}` : 'Tap her square'}
      brief={<>
        <p>A black queen hides on one empty square. She moves like a rook and a bishop; White pieces block her.</p>
        <p class="chess-ac-key"><span class="chess-ac-key__hit" /> she attacks this square</p>
        <p class="chess-ac-key"><span class="chess-ac-key__miss" /> she does not attack it</p>
        <p class="chess-ac-key"><span class="chess-ac-key__x" /> a wrong guess</p>
      </>}
    />
  );
}

// ------------------------------------------------------------------ pawn wars

function PawnWarLevel({ ctx, spec, onSolved, solved }: LevelProps) {
  const s = spec as Extract<LevelSpec, { kind: 'pawnwar' }>;
  const fresh = () => pawnStart(s.white, s.black, 1);
  const [st, setSt] = useState<PawnState>(fresh);
  const [sel, setSel] = useState<number | null>(null);
  const [last, setLast] = useState<{ from: Sq; to: Sq } | null>(null);
  const [busy, setBusy] = useState(false);
  const [lost, setLost] = useState(false);
  const [arrow, setArrow] = useState<{ from: Sq; to: Sq }[]>([]);
  const retries = useRef(0);
  const hinted = useRef(false);
  const live = useRef(true);
  const rng = useMemo(() => mulberry32(randomSeed()), []);
  useEffect(() => () => { live.current = false; }, []);
  const moves = pawnMoves(st);

  useEffect(() => {
    ctx.setHint(() => {
      if (solved || lost || st.side !== 1) return 'Nothing to hint at just now. Savour it.';
      hinted.current = true;
      const pool = s.provenWin ? pawnWinningMoves(st) : [];
      const m = pool[0] ?? pawnBotMove(st, 6, rng);
      if (!m) return null;
      setArrow([{ from: sqName(m.from), to: sqName(m.to) }]);
      return pool.length ? `${sqName(m.from)} to ${sqName(m.to)} still wins. ${s.note}` : `Try ${sqName(m.from)} to ${sqName(m.to)}. ${s.note}`;
    });
    return () => ctx.setHint(null);
  }, [st, solved, lost]);

  const play = (m: { from: number; to: number; ep?: boolean }) => {
    const n = pawnApply(st, m);
    playSound(st.b[m.to] || m.ep ? 'piece-capture' : 'piece-chess');
    setSt(n);
    setSel(null);
    setArrow([]);
    setLast({ from: sqName(m.from), to: sqName(m.to) });
    if (n.winner === 1) { onSolved(retries.current === 0 && !hinted.current ? 3 : retries.current <= 1 ? 2 : 1, winHow(n, m.to)); return; }
    if (n.winner === -1) { setLost(true); return; }
    setBusy(true);
    setTimeout(() => {
      if (!live.current) return;
      const r = pawnBotMove(n, s.depth, rng, s.noise);
      if (!r) { setBusy(false); return; }
      const n2 = pawnApply(n, r);
      playSound(n.b[r.to] || r.ep ? 'piece-capture' : 'piece-chess');
      setSt(n2);
      setLast({ from: sqName(r.from), to: sqName(r.to) });
      setBusy(false);
      if (n2.winner === -1) { setLost(true); ctx.say(`Black wins: ${winHow(n2, r.to)} ${line('wrong')}`, 'oops', { important: true }); }
      else if (n2.winner === 1) onSolved(retries.current === 0 && !hinted.current ? 3 : 2, 'Black has no move left, so Black loses.');
    }, 450);
  };
  const tap = (sq: Sq) => {
    if (busy || solved || lost || st.side !== 1) return;
    const i = sqIndex(sq);
    if (sel != null) {
      const m = moves.find((x) => x.from === sel && x.to === i);
      if (m) { play(m); return; }
    }
    if (st.b[i] === 1) setSel(moves.some((x) => x.from === i) ? i : null);
    else setSel(null);
  };
  const retry = () => { retries.current++; setSt(fresh()); setLost(false); setLast(null); setSel(null); };

  const pieces: DrillPieceAt[] = [];
  st.b.forEach((v, i) => { if (v) pieces.push({ sq: sqName(i), type: 'p', color: v === 1 ? 'w' : 'b', id: i }); });
  const marks: DrillMark[] = [
    ...(last ? [{ sq: last.from, kind: 'last' as const }, { sq: last.to, kind: 'last' as const }] : []),
    ...(sel != null ? [{ sq: sqName(sel), kind: 'select' as const }] : []),
    ...(sel != null ? moves.filter((m) => m.from === sel).map((m) => ({ sq: sqName(m.to), kind: 'dot' as const })) : []),
  ];
  return (
    <Frame
      top={<ToMove c="w" text={`Pawn Wars · ${s.white.length} v ${s.black.length}`} />}
      board={<DrillBoard pieces={pieces} marks={marks} onSquare={tap} arrows={arrow} label="Pawn Wars board" />}
      status={solved ? 'You win' : lost ? 'Black wins' : busy ? 'Black is thinking…' : 'Your move (White)'}
      brief={<>
        <p>Pawns move and capture as in chess. Win by reaching the top row, taking every black pawn, or leaving Black with no move.</p>
        <p class="small">{s.note}{s.provenWin ? ' White wins this with perfect play.' : ''}</p>
      </>}
      actions={lost ? <button class="btn btn--small btn--primary" onClick={retry}>Try again</button> : undefined}
    />
  );
}

function winHow(st: PawnState, to: number): string {
  const r = to >> 3;
  if (r === 7 || r === 0) return 'a pawn reached the far side.';
  if (!st.b.some((x) => x === st.side)) return 'every enemy pawn is gone.';
  return 'the other side has no move.';
}

