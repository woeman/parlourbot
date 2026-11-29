/** A strategy lesson: a few steps (some with a small task), then the quiz. */
import { useEffect, useState } from 'preact/hooks';
import type { GameContext } from '@/core/context';
import { playSound } from '@/ui/sound';
import { Chess, type MoveInfo, type Sq } from '../engine';
import { Board, type Mark } from '../Board';
import type { Lesson } from './strategy';
import { line } from './lines';

export function LessonView({ ctx, lesson, onFinished }: { ctx: GameContext; lesson: Lesson; onFinished: (firstTry: boolean) => void }) {
  const steps = [...lesson.steps, lesson.quiz];
  const [i, setI] = useState(0);
  const [fen, setFen] = useState(steps[0].fen);
  const [ok, setOk] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [marks, setMarks] = useState<Mark[]>([]);
  const [slips, setSlips] = useState(0);
  const st = steps[i];
  const quiz = i === steps.length - 1;
  const t = st.task;

  useEffect(() => { setFen(st.fen); setOk(!st.task); setNote(null); setMarks([]); }, [i]);
  useEffect(() => {
    ctx.setHint(() => (t ? t.wrong : st.text));
    return () => ctx.setHint(null);
  }, [i]);

  const succeed = (msg: string) => {
    setOk(true);
    setNote(msg);
    playSound('chime');
    if (quiz) { onFinished(slips === 0); ctx.say(line('lesson'), 'bow'); }
  };
  const onMove = (m: MoveInfo) => {
    if (!t || t.kind !== 'move' || ok) return;
    if (t.accept.includes(m.uci)) {
      const c = new Chess(st.fen);
      c.move(m.uci);
      setFen(c.fen());
      succeed(t.right);
    } else { setSlips(slips + 1); playSound('puzzle-error'); setNote(`${m.san}: not this time. ${t.wrong}`); }
  };
  const onTap = (sq: Sq) => {
    if (!t || t.kind !== 'tap' || ok) return;
    if (t.squares.includes(sq)) { setMarks([{ square: sq, kind: 'ring', color: 'good' }]); succeed(t.right); }
    else { setSlips(slips + 1); setMarks([{ square: sq, kind: 'cross', color: 'bad' }]); playSound('puzzle-error'); setNote(`Not ${sq}. ${t.wrong}`); }
  };
  const side = st.fen.split(' ')[1] === 'b' ? 'b' : 'w';
  const moveTask = t?.kind === 'move' && !ok;
  return (
    <div class="chess chess-ac-level">
      <div class="chess__main">
        <Board
          fen={fen}
          movable={moveTask ? side : 'none'}
          interactive={moveTask || t?.kind === 'tap'}
          onMove={onMove}
          onSquareClick={t?.kind === 'tap' ? (sq) => onTap(sq) : undefined}
          arrows={ok && t ? [] : st.arrows}
          marks={[...(st.marks ?? []), ...marks]}
          lastMove={null}
        />
      </div>
      <aside class="chess__side">
        <p class="chess__status">{quiz ? 'Quiz' : `${lesson.name} (${i + 1}/${steps.length - 1})`}</p>
        <div class="panel chess-ac-brief">
          <p>{st.text}</p>
          {t && !ok && <p class="small muted">{t.kind === 'move' ? 'Make the move on the board.' : 'Tap a square on the board.'}</p>}
          {note && <p class={`chess-ac-note ${ok ? 'is-good' : 'is-bad'}`}>{note}</p>}
        </div>
        <div class="chess__actions">
          <button class="btn btn--small" disabled={i === 0} onClick={() => setI(i - 1)}>Back</button>
          {!quiz && <button class="btn btn--small btn--primary" disabled={!ok} onClick={() => setI(i + 1)}>{i === steps.length - 2 ? 'To the quiz' : 'Next'}</button>}
        </div>
      </aside>
    </div>
  );
}
