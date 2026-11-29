/**
 * Backgammon core: positions and move generation. Pure, dependency-free, fast.
 *
 * A side is a 26-length array of checker counts in THAT player's own numbering:
 *   index 1..24 = points (1 is the player's ace point, deepest in their home board; 24 is their back point),
 *   index 25    = the bar,
 *   index 0     = borne off.
 * The opponent's point i (in their numbering) is point 25 - i in ours.
 * A position is always seen from one player's perspective: { me, opp }.
 */
export type Side = number[];
export interface Pos {
  me: Side;
  opp: Side;
}
/** One checker movement: [from, to]. 25 = bar, 0 = off. */
export type Step = [number, number];
export interface Play {
  steps: Step[];
  /** resulting position, still from the mover's perspective */
  pos: Pos;
}

export const BAR = 25;
export const OFF = 0;

export function initialSide(): Side {
  const s = new Array(26).fill(0);
  s[24] = 2;
  s[13] = 5;
  s[8] = 3;
  s[6] = 5;
  return s;
}
export function initialPos(): Pos {
  return { me: initialSide(), opp: initialSide() };
}
export function clonePos(p: Pos): Pos {
  return { me: p.me.slice(), opp: p.opp.slice() };
}
/** Swap perspective (the opponent becomes "me"). Shares arrays: do not mutate. */
export function flip(p: Pos): Pos {
  return { me: p.opp, opp: p.me };
}
export function pips(s: Side): number {
  let n = 0;
  for (let i = 1; i <= 25; i++) n += i * s[i];
  return n;
}
export function onBoard(s: Side): number {
  let n = 0;
  for (let i = 1; i <= 25; i++) n += s[i];
  return n;
}
export function allHome(s: Side): boolean {
  for (let i = 7; i <= 25; i++) if (s[i]) return false;
  return true;
}
/** true when the two armies have passed each other (a pure race) */
export function isRace(p: Pos): boolean {
  let myBack = 0;
  for (let i = 25; i >= 1; i--) if (p.me[i]) { myBack = i; break; }
  let oppBack = 0;
  for (let i = 25; i >= 1; i--) if (p.opp[i]) { oppBack = i; break; }
  // my checker on point i meets opp checkers on my points > i... opp back checker sits at my point 25 - oppBack
  return myBack < 25 - oppBack;
}
export function posKey(p: Pos): string {
  return p.me.join(',') + '|' + p.opp.join(',');
}

/** Where a checker on `from` lands with `die`, or -1 if the step is illegal. 0 means borne off. */
export function stepTarget(me: Side, opp: Side, from: number, die: number): number {
  if (me[from] <= 0) return -1;
  if (me[BAR] > 0 && from !== BAR) return -1;
  const to = from - die;
  if (to >= 1) return opp[25 - to] >= 2 ? -1 : to;
  // bearing off
  for (let i = 7; i <= 25; i++) if (me[i]) return -1;
  if (to === 0) return 0;
  for (let i = from + 1; i <= 6; i++) if (me[i]) return -1;
  return 0;
}

/** Mutates me/opp. Returns true if it hit a blot. */
export function doStep(me: Side, opp: Side, from: number, to: number): boolean {
  me[from]--;
  me[to]++;
  if (to >= 1 && opp[25 - to] === 1) {
    opp[25 - to] = 0;
    opp[BAR]++;
    return true;
  }
  return false;
}

interface Partial {
  steps: Step[];
  dice: number[];
  me: Side;
  opp: Side;
}

/**
 * All legal plays for a roll, de-duplicated by resulting position.
 * Enforces: play as many dice as possible; if only one die of a non-double can be played, play the larger if possible.
 * Returns [] if no checker can move (the empty play is then the only option; see legalPlays).
 */
export function genPlays(pos: Pos, d1: number, d2: number): Play[] {
  const out: Partial[] = [];
  const double = d1 === d2;
  let maxUsed = 0;
  const rec = (me: Side, opp: Side, dice: number[], steps: Step[], used: number[], minFrom: number) => {
    let moved = false;
    if (dice.length) {
      const orders = double ? [0] : dice.length === 2 && dice[0] !== dice[1] ? [0, 1] : [0];
      for (const di of orders) {
        const die = dice[di];
        const rest = dice.filter((_, j) => j !== di);
        const hi = double ? minFrom : 25;
        for (let f = hi; f >= 1; f--) {
          if (!me[f]) continue;
          const to = stepTarget(me, opp, f, die);
          if (to < 0) continue;
          moved = true;
          const m2 = me.slice();
          const o2 = opp.slice();
          doStep(m2, o2, f, to);
          rec(m2, o2, rest, [...steps, [f, to]], [...used, die], f);
        }
      }
    }
    if (!moved && steps.length) {
      if (steps.length > maxUsed) maxUsed = steps.length;
      out.push({ steps, dice: used, me, opp });
    }
  };
  rec(pos.me, pos.opp, double ? [d1, d1, d1, d1] : [d1, d2], [], [], 25);
  let plays = out.filter((p) => p.steps.length === maxUsed);
  if (!double && maxUsed === 1) {
    const big = Math.max(d1, d2);
    if (plays.some((p) => p.dice[0] === big)) plays = plays.filter((p) => p.dice[0] === big);
  }
  const seen = new Set<string>();
  const res: Play[] = [];
  for (const p of plays) {
    const pos2 = { me: p.me, opp: p.opp };
    const k = posKey(pos2);
    if (seen.has(k)) continue;
    seen.add(k);
    res.push({ steps: p.steps, pos: pos2 });
  }
  return res;
}

/** Like genPlays, but returns the single empty play when nothing can move. */
export function legalPlays(pos: Pos, d1: number, d2: number): Play[] {
  const p = genPlays(pos, d1, d2);
  return p.length ? p : [{ steps: [], pos: clonePos(pos) }];
}

/** Apply a list of steps without checking legality. */
export function applySteps(pos: Pos, steps: Step[]): Pos {
  const p = clonePos(pos);
  for (const [f, t] of steps) doStep(p.me, p.opp, f, t);
  return p;
}

/** The 21 distinct rolls with their weights (doubles 1/36, others 2/36). */
export const ROLLS: [number, number, number][] = (() => {
  const r: [number, number, number][] = [];
  for (let a = 1; a <= 6; a++) for (let b = a; b <= 6; b++) r.push([a, b, a === b ? 1 : 2]);
  return r;
})();

/** Result kind if `me` has borne off all 15: 1 single, 2 gammon, 3 backgammon. 0 if not finished. */
export function winKind(winner: Side, loser: Side): 0 | 1 | 2 | 3 {
  if (winner[0] < 15) return 0;
  if (loser[0] > 0) return 1;
  // loser checkers on bar or in the winner's home board (winner points 1..6 = loser points 19..24)
  for (let i = 19; i <= 25; i++) if (loser[i]) return 3;
  return 2;
}

/** Describe a play in standard notation, e.g. "13/7 8/7*" or "bar/22 6/off". */
export function playNotation(steps: Step[], pos?: Pos): string {
  if (!steps.length) return 'no move';
  // merge consecutive moves of the same checker (13/8 8/5 -> 13/5) unless an intermediate hit
  const me = pos ? pos.me.slice() : null;
  const opp = pos ? pos.opp.slice() : null;
  const items: { f: number; t: number; hit: boolean; hitMid: boolean }[] = [];
  for (const [f, t] of steps) {
    let hit = false;
    if (me && opp) hit = doStep(me, opp, f, t);
    const prev = items.find((x) => x.t === f && !x.hit);
    if (prev) { prev.t = t; prev.hit = hit; }
    else items.push({ f, t, hit, hitMid: false });
  }
  const name = (n: number) => (n === 25 ? 'bar' : n === 0 ? 'off' : String(n));
  const groups = new Map<string, number>();
  const order: string[] = [];
  for (const it of items) {
    const k = `${name(it.f)}/${name(it.t)}${it.hit ? '*' : ''}`;
    if (!groups.has(k)) order.push(k);
    groups.set(k, (groups.get(k) ?? 0) + 1);
  }
  return order.map((k) => (groups.get(k)! > 1 ? `${k}(${groups.get(k)})` : k)).join(' ');
}

/** A step with the die that made it. */
export type DieStep = { from: number; to: number; die: number };

/**
 * Every ordering of every legal play, with the die used at each step (for the step-by-step UI).
 * Only sequences that end in a legal resulting position (and use as many dice as the rules demand) are kept.
 */
export function fullSequences(pos: Pos, d1: number, d2: number): DieStep[][] {
  const legal = genPlays(pos, d1, d2);
  if (!legal.length) return [];
  const need = legal[0].steps.length;
  const keys = new Set(legal.map((p) => posKey(p.pos)));
  const out: DieStep[][] = [];
  const rec = (me: Side, opp: Side, dice: number[], seq: DieStep[]) => {
    if (seq.length === need) {
      if (keys.has(posKey({ me, opp }))) out.push(seq);
      return;
    }
    const tried = new Set<number>();
    for (let di = 0; di < dice.length; di++) {
      const die = dice[di];
      if (tried.has(die)) continue;
      tried.add(die);
      const rest = dice.slice(0, di).concat(dice.slice(di + 1));
      for (let f = 25; f >= 1; f--) {
        if (!me[f]) continue;
        const to = stepTarget(me, opp, f, die);
        if (to < 0) continue;
        const m2 = me.slice();
        const o2 = opp.slice();
        doStep(m2, o2, f, to);
        rec(m2, o2, rest, [...seq, { from: f, to, die }]);
      }
    }
  };
  rec(pos.me, pos.opp, d1 === d2 ? [d1, d1, d1, d1] : [d1, d2], []);
  return out;
}
