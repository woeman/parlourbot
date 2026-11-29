/**
 * The Chess Academy: challenge sets (with stars), opening courses and strategy lessons.
 * Entered from the chess toolbar; progress is saved per family profile (see progress.ts).
 */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { GameContext } from '@/core/context';
import { Segmented } from '@/ui/Segmented';
import { playSound } from '@/ui/sound';
import { PieceIcon } from '../pieces';
import type { AcademyProgress, ChallengeSet } from './types';
import { allSets, setById, GROUP_NAMES } from './sets';
import { COURSES, courseById } from './openings';
import { LESSONS, lessonById } from './strategy';
import { readProgress, writeProgress, awardStars, setStars } from './progress';
import { LevelBody } from './Challenge';
import { CourseView } from './Course';
import { LessonView } from './Lesson';
import { line } from './lines';
import './academy.css';

type Tab = 'challenges' | 'openings' | 'strategy';
type View =
  | { s: 'home' }
  | { s: 'set'; id: string }
  | { s: 'level'; id: string; i: number }
  | { s: 'course'; id: string }
  | { s: 'lesson'; id: string };

export default function Academy({ ctx, onExit }: { ctx: GameContext; onExit: () => void }) {
  const [prog, setProg] = useState<AcademyProgress>(() => readProgress(ctx));
  const progRef = useRef(prog);
  const [tab, setTab] = useState<Tab>(prog.last?.tab ?? 'challenges');
  const [view, setView] = useState<View>({ s: 'home' });
  const update = (p: AcademyProgress) => { progRef.current = p; setProg(p); writeProgress(ctx, p); };

  useEffect(() => { ctx.say(line('welcome'), 'wave'); }, []);
  useEffect(() => { update({ ...progRef.current, last: { tab } }); }, [tab]);

  const back = () => {
    if (view.s === 'level') setView({ s: 'set', id: view.id });
    else setView({ s: 'home' });
  };
  useEffect(() => {
    ctx.setToolbar(
      <>
        <button class="btn btn--small" onClick={onExit}>Back to the game</button>
        {view.s !== 'home' && <button class="btn btn--small btn--primary" onClick={back}>{view.s === 'level' ? 'All levels' : 'Academy'}</button>}
      </>,
    );
  }, [view]);
  useEffect(() => {
    if (view.s !== 'home' && view.s !== 'set') return;
    ctx.setHint(() => 'Pick anything. Stars come from solving cleanly: no wrong moves, no hints. Like a clean conscience.');
    return () => ctx.setHint(null);
  }, [view]);

  const award = (id: string, stars: number) => {
    const { next, gained } = awardStars(progRef.current, id, stars);
    if (gained) update(next);
    return gained;
  };
  const markDone = (key: string) => { if (!progRef.current.done[key]) update({ ...progRef.current, done: { ...progRef.current.done, [key]: true } }); };

  if (view.s === 'set') {
    const set = setById(view.id)!;
    return <SetView set={set} prog={prog} onPick={(i) => setView({ s: 'level', id: set.id, i })} />;
  }
  if (view.s === 'level') {
    const set = setById(view.id)!;
    return (
      <LevelScreen key={`${set.id}-${view.i}`} ctx={ctx} set={set} i={view.i} prog={prog} award={award}
        onGo={(i) => setView(i < set.ids.length ? { s: 'level', id: set.id, i } : { s: 'set', id: set.id })} />
    );
  }
  if (view.s === 'course') {
    const c = courseById(view.id)!;
    return (
      <div class="chess-ac">
        <header class="chess-ac-head"><h2>{c.name}</h2><p>{c.blurb}</p></header>
        <CourseView ctx={ctx} course={c} done={(k) => !!prog.done[k]} markDone={markDone} stars={(k) => prog.stars[k] ?? 0} award={(k, s) => { award(k, s); }} />
      </div>
    );
  }
  if (view.s === 'lesson') {
    const l = lessonById(view.id)!;
    return (
      <div class="chess-ac">
        <header class="chess-ac-head"><h2>{l.name}</h2><p>{l.blurb}</p></header>
        <LessonView key={l.id} ctx={ctx} lesson={l} onFinished={(clean) => { markDone(`lesson:${l.id}`); award(`lesson:${l.id}`, clean ? 3 : 2); }} />
      </div>
    );
  }

  // ---- home ----
  return (
    <div class="chess-ac">
      <header class="chess-ac-head">
        <h2>The Academy</h2>
        <p>Puzzles, drills, openings and plans. No exams. Just quiet, mounting dread.</p>
      </header>
      <div class="chess-ac-tabs">
        <Segmented label="Academy section" options={[{ id: 'challenges', label: 'Challenges' }, { id: 'openings', label: 'Openings' }, { id: 'strategy', label: 'Strategy' }]} value={tab} onChange={setTab} />
      </div>
      {tab === 'challenges' && <Challenges prog={prog} onOpen={(id) => setView({ s: 'set', id })} />}
      {tab === 'openings' && (
        <div class="chess-ac-grid">
          {COURSES.map((c) => {
            const parts = ['ideas', 'main', 'traps', 'play'].filter((k) => prog.done[`${c.id}:${k}`]).length + (prog.stars[`${c.id}:drill`] ? 1 : 0);
            return (
              <button class="chess-ac-card" onClick={() => setView({ s: 'course', id: c.id })}>
                <span class="chess-ac-card__icon"><PieceIcon type={c.side === 'w' ? 'b' : 'n'} color={c.side} size={40} /></span>
                <span class="chess-ac-card__body">
                  <strong>{c.name}</strong>
                  <small>{c.blurb}</small>
                  <span class="chess-ac-card__meta">You play {c.side === 'w' ? 'White' : 'Black'} · {parts}/5 sections</span>
                  <Progress value={parts} max={5} />
                </span>
              </button>
            );
          })}
        </div>
      )}
      {tab === 'strategy' && (
        <div class="chess-ac-grid">
          {LESSONS.map((l) => (
            <button class="chess-ac-card" onClick={() => setView({ s: 'lesson', id: l.id })}>
              <span class="chess-ac-card__icon"><PieceIcon type="k" color={prog.done[`lesson:${l.id}`] ? 'w' : 'b'} size={40} /></span>
              <span class="chess-ac-card__body">
                <strong>{l.name}</strong>
                <small>{l.blurb}</small>
                <span class="chess-ac-card__meta">{l.steps.length} steps and a quiz {prog.done[`lesson:${l.id}`] ? '· done' : ''}</span>
              </span>
              {prog.stars[`lesson:${l.id}`] ? <Stars n={prog.stars[`lesson:${l.id}`]} /> : null}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Challenges({ prog, onOpen }: { prog: AcademyProgress; onOpen: (id: string) => void }) {
  const sets = allSets();
  const groups = (Object.keys(GROUP_NAMES) as ChallengeSet['group'][]).map((g) => ({ g, sets: sets.filter((s) => s.group === g) }));
  return (
    <>
      {groups.map(({ g, sets: ss }) => (
        <section class="chess-ac-group">
          <h3>{GROUP_NAMES[g]}</h3>
          <div class="chess-ac-grid">
            {ss.map((s) => {
              const st = setStars(prog, s.ids);
              return (
                <button class="chess-ac-card" onClick={() => onOpen(s.id)} data-tut={`set-${s.id}`}>
                  <span class="chess-ac-card__icon"><PieceIcon type={s.icon} color={st.solved === s.ids.length ? 'w' : 'b'} size={40} /></span>
                  <span class="chess-ac-card__body">
                    <strong>{s.name}</strong>
                    <small>{s.blurb}</small>
                    <span class="chess-ac-card__meta"><StarGlyph /> {st.got}/{st.max} · {st.solved}/{s.ids.length} solved</span>
                    <Progress value={st.solved} max={s.ids.length} />
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </>
  );
}

function SetView({ set, prog, onPick }: { set: ChallengeSet; prog: AcademyProgress; onPick: (i: number) => void }) {
  const st = setStars(prog, set.ids);
  const next = set.ids.findIndex((id) => !prog.stars[id]);
  return (
    <div class="chess-ac">
      <header class="chess-ac-head">
        <h2>{set.name}</h2>
        <p>{set.intro}</p>
        <p class="chess-ac-head__meta"><StarGlyph /> {st.got} of {st.max} · {st.solved} of {set.ids.length} solved</p>
      </header>
      <div class="chess-ac-levels">
        {set.ids.map((id, i) => (
          <button class={`chess-ac-lvl ${prog.stars[id] ? 'is-done' : ''} ${i === next ? 'is-next' : ''}`} onClick={() => onPick(i)} aria-label={`Level ${i + 1}${prog.stars[id] ? `, ${prog.stars[id]} stars` : ''}`}>
            <span class="chess-ac-lvl__n">{i + 1}</span>
            <Stars n={prog.stars[id] ?? 0} />
          </button>
        ))}
      </div>
    </div>
  );
}

function LevelScreen({ ctx, set, i, prog, award, onGo }: { ctx: GameContext; set: ChallengeSet; i: number; prog: AcademyProgress; award: (id: string, s: number) => number; onGo: (i: number) => void }) {
  const level = useMemo(() => set.levels[i], [set, i]);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ stars: number; note?: string } | null>(null);
  const best = prog.stars[level.id] ?? 0;
  useEffect(() => { if (i === 0 && !prog.stars[level.id]) ctx.say(set.intro, 'point', { timeoutMs: 9000 }); }, []);
  const solved = (stars: number, note?: string) => {
    if (result) return;
    const gained = award(level.id, stars);
    setResult({ stars, note });
    playSound('ui-fanfare');
    // One result per set, when its last level is first solved: recording every puzzle as a chess "win"
    // would hand out the game's trophies for free (see the report for a suggested shared "practice" record).
    const all = set.ids.every((id) => id === level.id || prog.stars[id]);
    if (all && !best) {
      const total = set.ids.reduce((n, id) => n + (id === level.id ? stars : prog.stars[id] ?? 0), 0);
      ctx.record({ outcome: 'win', difficulty: `academy-${set.id}`, score: total, counters: { academySets: 1, academyStars: total } });
    }
    void gained;
    ctx.say(all && !best ? line('setDone') : stars === 3 ? line('solved') : line('solvedSlow'), 'cheer');
  };
  return (
    <div class="chess-ac">
      <header class="chess-ac-head chess-ac-head--level">
        <h2>{set.name} · {i + 1} of {set.ids.length}</h2>
        {best > 0 && <span class="chess-ac-head__best">Best <Stars n={best} /></span>}
      </header>
      <LevelBody key={attempt} ctx={ctx} spec={level.spec} solved={!!result} onSolved={solved} />
      {result && (
        <div class="panel chess-ac-result" role="status">
          <Stars n={result.stars} big />
          <p>{result.note}</p>
          <div class="chess__actions">
            <button class="btn btn--small" onClick={() => { setResult(null); setAttempt(attempt + 1); }}>Again</button>
            <button class="btn btn--small" onClick={() => onGo(set.ids.length)}>All levels</button>
            {i + 1 < set.ids.length && <button class="btn btn--small btn--primary" onClick={() => onGo(i + 1)}>Next level</button>}
          </div>
        </div>
      )}
      {!result && (
        <div class="chess-ac-nav">
          <button class="btn btn--small btn--ghost" disabled={i === 0} onClick={() => onGo(i - 1)}>Previous</button>
          <button class="btn btn--small btn--ghost" onClick={() => setAttempt(attempt + 1)}>Restart</button>
          <button class="btn btn--small btn--ghost" disabled={i + 1 >= set.ids.length} onClick={() => onGo(i + 1)}>Skip</button>
        </div>
      )}
    </div>
  );
}

export function Stars({ n, big = false }: { n: number; big?: boolean }) {
  return (
    <span class={`chess-ac-stars ${big ? 'is-big' : ''}`} aria-label={`${n} of 3 stars`}>
      {[0, 1, 2].map((k) => <StarGlyph on={k < n} />)}
    </span>
  );
}
function StarGlyph({ on = true }: { on?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" class={`chess-ac-star-g ${on ? 'is-on' : ''}`} aria-hidden="true">
      <path d="M12 2.5 L14.8 8.6 L21.4 9.3 L16.4 13.8 L17.9 20.3 L12 16.9 L6.1 20.3 L7.6 13.8 L2.6 9.3 L9.2 8.6 Z" />
    </svg>
  );
}
function Progress({ value, max }: { value: number; max: number }) {
  return <span class="chess-ac-bar" aria-hidden="true"><span style={{ width: `${max ? Math.round((value / max) * 100) : 0}%` }} /></span>;
}
