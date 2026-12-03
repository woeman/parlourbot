import { useEffect, useState } from 'preact/hooks';
import { useStore } from '@/core/store';
import { activeIdStore, dataStore, profilesStore } from '@/core/profiles';
import {
  BONUS_TIERS, LEVELS, TOP_LEVEL, clampN, evaluate, levelAt, registerOf, vowLabel, dismissRegisterToast,
  lastRegisterStore, registerToastStore, RESULT_LINES, scorn, type PeriodResult, type RegisterToast, type Vow, type VowKind,
} from '@/core/register';
import { setVow } from '@/core/registerWatch';
import { Modal } from '@/ui/Modal';
import { Podrick } from '@/podrick/Podrick';
import { say } from '@/podrick/speech';
import { playSound } from '@/ui/sound';
import '@/ui/register.css';

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const MARK: Record<PeriodResult, { sym: string; label: string }> = {
  kept: { sym: '✓', label: 'kept' },
  excused: { sym: '✎', label: 'excused with a doctor’s note' },
  missed: { sym: '✗', label: 'missed' },
  grace: { sym: '–', label: 'first period, no penalty' },
};

/** Home: the Attendance Register. An offer to take a vow, or your level, streak and this period. */
export function RegisterPanel() {
  const id = useStore(activeIdStore);
  const data = useStore(dataStore);
  const [open, setOpen] = useState(false);
  if (!id) return null;
  const s = evaluate(registerOf(data));
  const unit = s.vow?.kind === 'daily' ? 'day' : 'week';

  if (!s.vow) {
    return (
      <section class="panel register register--offer" aria-labelledby="reg-h">
        <div class="register__offer">
          <Podrick pose="condescending" size={64} animate={false} label="" />
          <div>
            <h2 id="reg-h">The Attendance Register</h2>
            <p class="small">Vow to visit: every day, once a week, or a few days a week. Keep it and you climb the ranks of regulars. {s.points ? `You stand at ${levelAt(s.level).name}.` : 'Podrick will keep count. And grow to resent you.'}</p>
          </div>
        </div>
        <button class="btn btn--primary" onClick={() => setOpen(true)}>Take a vow</button>
        {open && <VowModal current={null} onClose={() => setOpen(false)} />}
      </section>
    );
  }

  const cur = s.current!;
  const lv = levelAt(s.level);
  return (
    <section class={`panel register scorn-${scorn(s.level)}`} aria-labelledby="reg-h">
      <header class="register__head">
        <LevelSeal level={s.level} />
        <div class="register__title">
          <span class="register__kicker">The Attendance Register · {vowLabel(s.vow)}</span>
          <h2 id="reg-h">{lv.name}</h2>
          <span class="muted small register__line">{lv.line}</span>
        </div>
      </header>
      <div class="tier-prog register__prog">
        <span class="tier-prog__bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(s.progress * 100)}
          aria-label={s.toNext == null ? 'Top level' : `${s.toNext} points to ${levelAt(s.level + 1).name}`}>
          <span style={{ width: `${Math.round(s.progress * 100)}%` }} />
        </span>
        <p class="tier-prog__note">{s.points} points · {s.toNext == null ? 'There is no higher. I checked.' : `${s.toNext} to ${levelAt(s.level + 1).name}`}</p>
      </div>
      <div class="register__now">
        <span class="register__pips" aria-label={`This ${unit}: ${cur.done} of ${cur.need}${cur.kept ? ', kept' : ''}`}>
          {Array.from({ length: cur.need }, (_, i) => <span class={`register__pip ${i < cur.done ? 'is-on' : ''}`} aria-hidden="true" />)}
        </span>
        <span class="small">
          {cur.kept
            ? <><strong>Kept</strong> this {unit}.</>
            : <><strong>{cur.need - cur.done}</strong> more {cur.need - cur.done === 1 ? 'visit' : 'visits'} {s.vow.kind === 'daily' ? 'today' : `by Sunday (${plural(cur.daysLeft, 'day')} left)`}.</>}
        </span>
      </div>
      <dl class="register__facts">
        <div><dt>Streak</dt><dd>{plural(s.streak, unit)}</dd></div>
        <div><dt>Bonus</dt><dd>{s.bonus.mult > 1 ? `${s.bonus.name}, ×${s.bonus.mult}` : 'None yet'}</dd></div>
        <div><dt>Doctor’s notes</dt><dd>{s.notes} of {s.notesCap}</dd></div>
        <div><dt>Best</dt><dd>{plural(s.bestStreak, unit)}</dd></div>
      </dl>
      {s.recent.length > 0 && (
        <p class="register__recent small" aria-label={`Recent ${unit}s: ${s.recent.map((r) => MARK[r].label).join(', ')}`}>
          <span class="muted">Recent:</span> {s.recent.map((r) => <span class={`register__mark is-${r}`} title={MARK[r].label} aria-hidden="true">{MARK[r].sym}</span>)}
        </p>
      )}
      <button class="btn btn--small btn--ghost" onClick={() => setOpen(true)}>Change vow or read the rules</button>
      {open && <VowModal current={s.vow} onClose={() => setOpen(false)} />}
    </section>
  );
}

const SWEARS: Record<VowKind, string> = {
  daily: 'Every day. Bold. Foolish. I admire neither.',
  weekly: 'Once a week. Like church, or the bins.',
  nweek: 'A few days a week. Commitment, with a loophole.',
};

function VowModal({ current, onClose }: { current: Vow | null; onClose: () => void }) {
  const [kind, setKind] = useState<VowKind>(current?.kind ?? 'nweek');
  const [n, setN] = useState(clampN(current?.n ?? 3));
  const same = current && current.kind === kind && (kind !== 'nweek' || clampN(current.n) === n);
  const take = () => {
    setVow({ kind, n });
    onClose();
    playSound('chime');
    setTimeout(() => say(`${SWEARS[kind]} Finish one game to count a visit.`, 'condescending'), 60);
  };
  return (
    <Modal onClose={onClose} label="The Attendance Register">
      <h2>The Attendance Register</h2>
      <fieldset class="vow-pick">
        <legend>Your vow</legend>
        {(['daily', 'nweek', 'weekly'] as VowKind[]).map((k) => (
          <label class={`vow-pick__opt ${kind === k ? 'is-on' : ''}`}>
            <input type="radio" name="vow" checked={kind === k} onChange={() => setKind(k)} />
            <span>
              <strong>{k === 'daily' ? 'Every day' : k === 'weekly' ? 'Once a week' : 'Some days a week'}</strong>
              <span class="muted small">{k === 'daily' ? '15 points a day' : k === 'weekly' ? '25 points a week' : `15 points a day you need, paid when the week is kept`}</span>
            </span>
          </label>
        ))}
        {kind === 'nweek' && (
          <label class="vow-pick__n">
            Days a week:
            <span class="seg" role="group" aria-label="Days a week">
              {[2, 3, 4, 5, 6].map((x) => <button type="button" aria-pressed={x === n} onClick={() => setN(x)}>{x}</button>)}
            </span>
          </label>
        )}
      </fieldset>
      <details class="register__rules" open={!current}>
        <summary>How it works</summary>
        <ul class="small">
          <li><strong>A visit</strong> is a day you finish at least one game. Any game. Win, lose or draw.</li>
          <li><strong>Weeks</strong> run Monday to Sunday. Daily vows are judged each day.</li>
          <li><strong>Keep your vow</strong> and you earn points. Points raise your level. Levels never go down.</li>
          <li><strong>Streak bonus:</strong> {BONUS_TIERS.slice(1).map((b) => `${b.weeks} weeks unbroken ×${b.mult}`).join(', ')}.</li>
          <li><strong>Doctor’s notes</strong> excuse a missed day or week, automatically. You start with one, and get one more each level, up to {1 + Math.floor(TOP_LEVEL / 3)}.</li>
          <li><strong>Miss without a note</strong> and the streak goes back to nothing. Your points stay.</li>
          <li><strong>Your first {kind === 'daily' ? 'day' : 'week'}</strong> is free: missing it costs nothing.</li>
          <li><strong>Changing your vow</strong> restarts the streak. Points, level and notes stay.</li>
          <li>The higher your level, the less Podrick enjoys your company. This is not a bug.</li>
        </ul>
        <ol class="register__ladder small">
          {LEVELS.map((l) => <li><strong>{l.name}</strong> <span class="muted">{l.at} points</span></li>)}
        </ol>
      </details>
      <div class="modal__actions">
        {current && <button class="btn btn--ghost" onClick={() => { setVow(null); onClose(); say('Vow renounced. I shall try not to celebrate. Visibly.', 'tea'); }}>Renounce vow</button>}
        <button class="btn" onClick={onClose}>Cancel</button>
        <button class="btn btn--primary" disabled={!!same} onClick={take}>{current ? 'Change vow' : 'I so vow'}</button>
      </div>
    </Modal>
  );
}

/** A wax-seal roundel with the level numeral (I to X). */
export function LevelSeal({ level, size = 54 }: { level: number; size?: number }) {
  const roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][level] ?? '?';
  const hue = ['#6a5a4a', '#6a5a4a', '#5a4865', '#5a4865', '#34584a', '#34584a', '#7b3940', '#7b3940', '#3a2e22', '#2a1c16'][level];
  return (
    <svg class="level-seal" width={size} height={size} viewBox="0 0 60 60" role="img" aria-label={`Level ${level + 1}`}>
      <path d="M30 3c4 0 6 3 9 4s7 0 9 3 1 6 3 9 4 5 4 9-3 6-4 9 0 7-3 9-6 1-9 3-5 4-9 4-6-3-9-4-7 0-9-3-1-6-3-9-4-5-4-9 3-6 4-9 0-7 3-9 6-1 9-3 5-4 9-4z"
        fill={hue} stroke="#2a1c16" stroke-width="1.5" />
      <circle cx="30" cy="30" r="17" fill="none" stroke="#c6a04e" stroke-width="1.2" stroke-dasharray="2 2" />
      <text x="30" y="36" text-anchor="middle" font-family="var(--font-display)" font-size={roman.length > 2 ? 13 : 17} fill="#f1e6cd">{roman}</text>
    </svg>
  );
}

/** In the result dialog: a short note when this game kept the vow. */
export function ResultRegister({ gameId }: { gameId: string }) {
  const last = useStore(lastRegisterStore);
  const data = useStore(dataStore);
  useEffect(() => () => lastRegisterStore.set(null), []);
  if (!last || last.gameId !== gameId || !last.keptNow) return null;
  const s = evaluate(registerOf(data));
  const lines = RESULT_LINES[scorn(s.level)];
  const line = lines[(s.points + s.streak) % lines.length];
  return (
    <p class="result-register small">
      <LevelSeal level={s.level} size={26} /> <span>{line}{last.levelUp != null ? ` Now: ${levelAt(last.levelUp).name}.` : ''}</span>
    </p>
  );
}

/** Level-up toasts, in the trophy toast stack. */
export function RegisterToastList() {
  const q = useStore(registerToastStore);
  return <>{q.map((t) => <LevelToast key={t.id} t={t} />)}</>;
}
function LevelToast({ t }: { t: RegisterToast }) {
  const who = useStore(profilesStore).find((p) => p.id === t.profileId);
  const lv = levelAt(t.level);
  useEffect(() => {
    playSound('chime');
    const h = setTimeout(() => dismissRegisterToast(t.id), 8000);
    return () => clearTimeout(h);
  }, [t.id]);
  return (
    <button class="tier-toast" onClick={() => dismissRegisterToast(t.id)} aria-label={`Attendance level${who ? ` for ${who.name}` : ''}: ${lv.name}. ${lv.line}`}>
      <LevelSeal level={t.level} size={46} />
      <span class="tier-toast__text">
        <span class="tier-toast__kicker">The Register{who ? `: ${who.name}` : ''}</span>
        <strong>{lv.name}</strong>
        <span class="tier-toast__line">{lv.line}</span>
      </span>
    </button>
  );
}
