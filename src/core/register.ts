/**
 * The Attendance Register: an opt-in vow to turn up (daily, weekly, or N days a week), tracked per profile.
 * Kept periods earn "persistence" points, multiplied by the streak; points raise a profile-wide level
 * (Passing Stranger to Bound to the House), and Podrick grows ruder as the level climbs. See docs/REGISTER.md.
 *
 * A day counts as attended when the profile finishes any game that day (win, loss, draw or resignation).
 * Pure functions here; the live watcher (attendance marking, level-up notes) is at the bottom.
 */
import { hashString, todayKey } from './rng';
import { createStore } from './store';
import type { ProfileData } from './profiles';

export type VowKind = 'daily' | 'weekly' | 'nweek';
export interface Vow {
  kind: VowKind;
  /** days a week, for 'nweek' (2..6) */
  n?: number;
}

export interface RegisterData {
  vow: Vow | null;
  /** date key the current vow started */
  since?: string;
  /** points, notes and best streak carried over from earlier vows */
  bankedPoints: number;
  bankedNotes: number;
  bankedBest: number;
  /** attended date keys (sorted, capped) */
  days: string[];
  /** highest level announced */
  peak: number;
}
export const DAYS_CAP = 800;

export const emptyRegister = (): RegisterData => ({ vow: null, bankedPoints: 0, bankedNotes: 1, bankedBest: 0, days: [], peak: 0 });

// ---------------- the ladder ----------------

export interface LevelDef {
  index: number;
  name: string;
  /** points needed */
  at: number;
  /** said on promotion */
  line: string;
}
export const LEVELS: LevelDef[] = [
  { index: 0, name: 'Passing Stranger', at: 0, line: 'Do wipe your feet. You won’t be staying.' },
  { index: 1, name: 'Occasional Caller', at: 50, line: 'You came back. How unexpected. How inconvenient.' },
  { index: 2, name: 'Familiar Face', at: 150, line: 'I recognise you now. Against my will.' },
  { index: 3, name: 'Regular', at: 350, line: 'The chair has taken your shape. Disturbing.' },
  { index: 4, name: 'Fixture', at: 700, line: 'You are in the inventory now. Under “miscellaneous”.' },
  { index: 5, name: 'Part of the Furniture', at: 1200, line: 'Dusted weekly. Sat on occasionally. Like the rest.' },
  { index: 6, name: 'Damp Patch', at: 2000, line: 'Spreading. Unsightly. Impossible to remove.' },
  { index: 7, name: 'Lodger Nobody Invited', at: 3200, line: 'No rent. No manners. No sign of leaving.' },
  { index: 8, name: 'Resident Haunting', at: 5000, line: 'The ghosts have filed a complaint. About you.' },
  { index: 9, name: 'Bound to the House', at: 8000, line: 'The deeds now list you as a fitting. I wept.' },
];
export const TOP_LEVEL = LEVELS.length - 1;
export const levelAt = (i: number) => LEVELS[Math.max(0, Math.min(TOP_LEVEL, i))];
export function levelFor(points: number): number {
  let l = 0;
  for (const d of LEVELS) if (points >= d.at) l = d.index;
  return l;
}

/** Points per kept period. Harder vows pay more. */
export function periodPoints(v: Vow): number {
  if (v.kind === 'daily') return 15;
  if (v.kind === 'weekly') return 25;
  return 15 * clampN(v.n);
}
export const clampN = (n?: number) => Math.max(2, Math.min(6, Math.round(n ?? 3)));

/** Streak bonus tiers, by streak length in weeks (a daily streak of 14 days is 2 weeks). */
export const BONUS_TIERS = [
  { weeks: 0, mult: 1, name: 'No bonus', line: 'Keep it up. Or don’t. I’m not your mother.' },
  { weeks: 2, mult: 1.5, name: 'Dogged', line: 'Two weeks running. Points × 1.5.' },
  { weeks: 4, mult: 2, name: 'Relentless', line: 'A month without fail. Points × 2.' },
  { weeks: 8, mult: 3, name: 'Incurable', line: 'Two months. Points × 3. Seek help.' },
];
export function bonusFor(streakWeeks: number) {
  let b = BONUS_TIERS[0];
  for (const t of BONUS_TIERS) if (streakWeeks >= t.weeks) b = t;
  return b;
}
/** Doctor's notes you can hold at once: 1, plus one more every three levels. */
export const notesCap = (level: number) => 1 + Math.floor(level / 3);

export function vowLabel(v: Vow | null): string {
  if (!v) return 'No vow';
  if (v.kind === 'daily') return 'Every day';
  if (v.kind === 'weekly') return 'Once a week';
  return `${clampN(v.n)} days a week`;
}

// ---------------- dates ----------------

const DAY = 864e5;
const at = (k: string) => new Date(k + 'T12:00:00');
const addDays = (k: string, n: number) => todayKey(new Date(at(k).getTime() + n * DAY));
/** Monday of the week containing k. */
export function weekStart(k: string): string {
  const d = at(k);
  return addDays(k, -((d.getDay() + 6) % 7));
}
function periodStart(v: Vow, k: string) {
  return v.kind === 'daily' ? k : weekStart(k);
}
function periodLen(v: Vow) {
  return v.kind === 'daily' ? 1 : 7;
}
function need(v: Vow) {
  return v.kind === 'daily' || v.kind === 'weekly' ? 1 : clampN(v.n);
}

// ---------------- evaluation ----------------

export type PeriodResult = 'kept' | 'excused' | 'missed' | 'grace';

export interface RegisterState {
  vow: Vow | null;
  points: number;
  level: number;
  /** points to the next level, null at the top */
  toNext: number | null;
  /** fraction of the way to the next level (0..1) */
  progress: number;
  /** kept periods in a row (excused ones don't break it) */
  streak: number;
  /** the streak in weeks, for the bonus */
  streakWeeks: number;
  bestStreak: number;
  bonus: (typeof BONUS_TIERS)[number];
  notes: number;
  notesCap: number;
  kept: number;
  missed: number;
  excused: number;
  /** the period in progress */
  current: { start: string; end: string; done: number; need: number; kept: boolean; daysLeft: number } | null;
  /** most recent finished periods, newest last (up to 8) */
  recent: PeriodResult[];
  /** the last finished period's result (for Podrick) */
  last: PeriodResult | null;
}

/**
 * Walk every period from the vow's start to today. A kept period adds points × the streak bonus;
 * a missed one spends a doctor's note if there is one (the streak survives), else breaks the streak.
 * The first period is a grace period: missing it costs nothing (you may have vowed on a Saturday).
 * The period in progress counts as soon as it is kept, so the reward is immediate.
 */
export function evaluate(r: RegisterData | undefined, today = todayKey()): RegisterState {
  const reg = r ?? emptyRegister();
  let points = reg.bankedPoints;
  let notes = reg.bankedNotes;
  let best = reg.bankedBest;
  let streak = 0;
  let kept = 0, missed = 0, excused = 0;
  const recent: PeriodResult[] = [];
  let current: RegisterState['current'] = null;
  const v = reg.vow;
  if (v && reg.since && reg.since <= today) {
    const days = new Set(reg.days.filter((d) => d >= reg.since!));
    const len = periodLen(v);
    const req = need(v);
    const toWeeks = (s: number) => (v.kind === 'daily' ? Math.floor(s / 7) : s);
    let level = levelFor(points);
    const keep = () => {
      streak++;
      kept++;
      best = Math.max(best, streak);
      points += Math.round(periodPoints(v) * bonusFor(toWeeks(streak)).mult);
      const nl = levelFor(points);
      // a new doctor's note at every level reached
      if (nl > level) notes = Math.min(notesCap(nl), notes + (nl - level));
      level = nl;
    };
    let start = periodStart(v, reg.since);
    const nowStart = periodStart(v, today);
    let first = true;
    let guard = 0;
    while (start < nowStart && guard++ < 5000) {
      let done = 0;
      for (let i = 0; i < len; i++) if (days.has(addDays(start, i))) done++;
      let res: PeriodResult;
      if (done >= req) { keep(); res = 'kept'; }
      else if (first) res = 'grace';
      else if (notes > 0) { notes--; excused++; res = 'excused'; }
      else { streak = 0; missed++; res = 'missed'; }
      recent.push(res);
      first = false;
      start = addDays(start, len);
    }
    let done = 0;
    for (let i = 0; i < len; i++) if (days.has(addDays(nowStart, i))) done++;
    const isKept = done >= req;
    if (isKept) keep();
    const end = addDays(nowStart, len - 1);
    current = { start: nowStart, end, done, need: req, kept: isKept, daysLeft: Math.round((at(end).getTime() - at(today).getTime()) / DAY) + 1 };
  }
  const level = levelFor(points);
  const next = level < TOP_LEVEL ? LEVELS[level + 1].at : null;
  const toWeeks = (s: number) => (v?.kind === 'daily' ? Math.floor(s / 7) : s);
  return {
    vow: v, points, level,
    toNext: next == null ? null : next - points,
    progress: next == null ? 1 : (points - LEVELS[level].at) / (next - LEVELS[level].at),
    streak, streakWeeks: toWeeks(streak), bestStreak: best, bonus: bonusFor(toWeeks(streak)),
    notes, notesCap: notesCap(level), kept, missed, excused, current,
    recent: recent.slice(-8), last: recent.length ? recent[recent.length - 1] : null,
  };
}

/** Take a new vow (or none). Points, notes and best streak are banked; the streak starts again. */
export function changeVow(r: RegisterData | undefined, vow: Vow | null, today = todayKey()): RegisterData {
  const reg = r ?? emptyRegister();
  const s = evaluate(reg, today);
  return {
    ...reg,
    vow: vow ? { kind: vow.kind, ...(vow.kind === 'nweek' ? { n: clampN(vow.n) } : {}) } : null,
    since: vow ? today : undefined,
    bankedPoints: s.points,
    bankedNotes: s.notes,
    bankedBest: s.bestStreak,
  };
}

/** Mark a day attended. Returns the same object if nothing changed. */
export function markDay(r: RegisterData | undefined, day = todayKey()): RegisterData {
  const reg = r ?? emptyRegister();
  if (reg.days.includes(day)) return reg;
  const days = [...reg.days, day].sort();
  if (days.length > DAYS_CAP) days.splice(0, days.length - DAYS_CAP);
  return { ...reg, days };
}

export const registerOf = (d: Pick<ProfileData, 'register'>): RegisterData => ({ ...emptyRegister(), ...d.register });

// ---------------- Podrick's attitude ----------------

/** How fed up he is: 0 civil-ish, 1 irritated, 2 exasperated, 3 haunted by you. */
export const scorn = (level: number) => (level <= 1 ? 0 : level <= 3 ? 1 : level <= 6 ? 2 : 3);

/** The home greeting, by scorn. Replaces "Good morning" once you're a nuisance. */
export const SCORN_GREETS: string[][] = [
  [],
  ['Oh. You again', 'Back already', 'Ah. Hello. Again'],
  ['Oh, it’s you. Of course it is', 'You. Here. Again. Marvellous', 'I heard the door. I hoped it was the wind'],
  ['You never left, did you', 'Still here. Naturally', 'The house groans. That will be you'],
];

/** Said on the home screen when today (or this week) is already kept. */
export const KEPT_LINES: string[][] = [
  ['Attendance noted. Well done. I suppose.', 'You turned up. The bar was low. You cleared it.'],
  ['Noted in the register. Again. The ink is running out.', 'You’ve kept your vow. Nobody asked you to. You did.'],
  ['Marked present. Do you not have a home? Oh. This is it.', 'Present again. The register is mostly your name now.', 'You keep coming. Like damp. Like Mondays.'],
  ['Present. Obviously. Where else would you be?', 'I’ve stopped writing your name. I just draw a sigh.', 'Kept again. Your persistence is a medical condition.'],
];

/** Said when the period is open and not yet kept. */
export const DUE_LINES: string[][] = [
  ['One game keeps your vow. No pressure. Some pressure.', 'Your vow wants a game. It’s needy like that.'],
  ['The register awaits. Impatiently. Like me, but less so.', 'Play a game. Keep your little promise.'],
  ['Go on, then. Keep your vow. You always do. It’s exhausting.', 'You’ll play. You always play. Let’s not pretend.'],
  ['The vow is due. As if you’d miss it. As if I’d be that lucky.', 'One game, and you’re present. Again. For ever.'],
];

/** Said when the last period was missed or excused. */
export const SLIP_LINES: { missed: string[]; excused: string[] } = {
  missed: [
    'You missed your vow. The streak is dead. I wore black.',
    'Vow broken. I was relieved. Then strangely sad.',
    'You didn’t come. I enjoyed the quiet. Briefly.',
  ],
  excused: [
    'You missed one. I used a doctor’s note. Forged, naturally.',
    'Absent, but excused. I wrote “consumption”. Nobody checks.',
  ],
};

/** Said in the result dialog when this game kept the vow. */
export const RESULT_LINES: string[][] = [
  ['Vow kept. Gold star. Imaginary.', 'Attendance recorded. My hand barely trembled.'],
  ['Vow kept. Again. I’ve run out of ticks.', 'Present. The register sighs.'],
  ['Vow kept. Of course it is. You’re unstoppable. Like rot.', 'Marked present. Have you considered other hobbies?'],
  ['Kept. I could have told you that. I could have told you that in March.', 'Present. I’ve had your name engraved. On the door. To save ink.'],
];

/** Every line (for tests). */
export function allRegisterLines(): string[] {
  return [
    ...LEVELS.map((l) => l.line), ...BONUS_TIERS.map((b) => b.line), ...SCORN_GREETS.flat(),
    ...KEPT_LINES.flat(), ...DUE_LINES.flat(), ...SLIP_LINES.missed, ...SLIP_LINES.excused, ...RESULT_LINES.flat(),
  ];
}

/** The home line for a committed profile, or null. rng: 0..1. */
export function registerLine(s: RegisterState, rnd: number): string | null {
  if (!s.vow || !s.current) return null;
  const sc = scorn(s.level);
  const pickFrom = (a: string[]) => a[Math.abs(Math.floor(rnd * a.length)) % a.length];
  if (!s.current.kept && (s.last === 'missed' || s.last === 'excused') && s.current.done === 0) return pickFrom(SLIP_LINES[s.last]);
  return pickFrom((s.current.kept ? KEPT_LINES : DUE_LINES)[sc]);
}

// ---------------- live: results mark the day, level-ups queue a note ----------------

export interface RegisterToast {
  id: number;
  profileId: string;
  level: number;
}
export const registerToastStore = createStore<RegisterToast[]>([]);
/** What the latest result did to the register (for the result dialog). */
export const lastRegisterStore = createStore<{ gameId: string; keptNow: boolean; levelUp: number | null } | null>(null);
let tn = 0;
export function dismissRegisterToast(id: number) {
  registerToastStore.set((q) => q.filter((t) => t.id !== id));
}

/**
 * After a result: mark today attended, then compare the vow and level with before.
 * Returns what changed. `update` writes the profile's data (see profiles.updateProfileData).
 */
export function applyAttendance(d: ProfileData, today = todayKey()): { next: RegisterData; keptNow: boolean; levelUp: number | null } {
  const before = registerOf(d);
  const was = evaluate(before, today);
  const next = markDay(before, today);
  const now = evaluate(next, today);
  const keptNow = !!(now.current?.kept && !was.current?.kept);
  const levelUp = now.level > Math.max(before.peak, was.level) ? now.level : null;
  return { next: { ...next, peak: Math.max(next.peak, now.level) }, keptNow, levelUp };
}

export function queueRegisterToast(profileId: string, level: number) {
  registerToastStore.set((q) => [...q, { id: ++tn, profileId, level }].slice(-2));
}

/**
 * The home greeting with the Register's say: a committed profile gets a ruder greeting as the level rises,
 * and (most hours) a line about the vow. First visits and long absences keep their own lines.
 */
export function registerMood<M extends { greet: string; line: string; reason: string }>(m: M, d: Pick<ProfileData, 'register'>, name = '', now = new Date()): M {
  if (!d.register?.vow || m.reason === 'first' || m.reason === 'long-absence') return m;
  const s = evaluate(registerOf(d), todayKey(now));
  const seed = hashString(`${todayKey(now)}:${now.getHours()}:${name}:reg`) >>> 0;
  const sc = scorn(s.level);
  const greets = SCORN_GREETS[sc];
  const greet = greets.length ? greets[seed % greets.length] : m.greet;
  const slipping = !s.current?.kept && (s.last === 'missed' || s.last === 'excused');
  const useLine = slipping || !s.current?.kept || (seed >>> 3) % 10 < 4 + sc * 2;
  const line = useLine ? registerLine(s, ((seed >>> 7) % 1000) / 1000) ?? m.line : m.line;
  return { ...m, greet, line };
}
