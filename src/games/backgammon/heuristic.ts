/**
 * Hand-tuned heuristic evaluator: the fallback and the brain of the weaker bots.
 * Returns the same 5 probabilities as the net, for the player on roll (pos.me):
 *   [win, win gammon+, win backgammon, lose gammon+, lose backgammon]
 * Features: pip count (race vs contact), blots and the shots at them, made points, primes, anchors,
 * home board strength against checkers on the bar, stacking, and stragglers.
 */
import { type Pos, type Side, isRace, pips } from './core';

const sig = (x: number) => 1 / (1 + Math.exp(-x));

/** standard normal CDF (Abramowitz–Stegun) */
function phi(x: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989423 * Math.exp((-x * x) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return x > 0 ? 1 - p : p;
}

/** effective pips: raw pips plus wastage for checkers stacked deep or still to come home */
function effPips(s: Side): number {
  let n = pips(s);
  n += 2 * (s[1] + s[2] * 0.5) + Math.max(0, s[1] + s[2] + s[3] - 4) * 1.5;
  return n;
}

/** pure race: win chance for the player on roll, plus gammon chances */
export function raceProbs(p: Pos): number[] {
  const a = effPips(p.me);
  const b = effPips(p.opp);
  const lead = b - a + 4;
  const sd = 0.12 * ((a + b) / 2) + 3.5;
  const w = Math.min(0.999, Math.max(0.001, phi(lead / sd)));
  // gammons: can the loser bear off one checker before the winner finishes?
  const myTurns = a / 8.2 + 0.5;
  const oppTurns = b / 8.2;
  let wg = 0;
  if (p.opp[0] === 0) {
    let out = 0;
    for (let i = 7; i <= 25; i++) out += p.opp[i] * (i - 6);
    const oppToOne = out / 8.2 + 1; // turns for opp to bring everyone home and take one off
    wg = sig((oppToOne - myTurns) * 1.6) * w;
  }
  let lg = 0;
  if (p.me[0] === 0) {
    let out = 0;
    for (let i = 7; i <= 25; i++) out += p.me[i] * (i - 6);
    const meToOne = out / 8.2 + 0.5;
    lg = sig((meToOne - oppTurns) * 1.6) * (1 - w);
  }
  return [w, wg, wg * 0.02, lg, lg * 0.02];
}

/** number of rolls (of 36) on which `hitter` can hit at least one blot of `target` */
export function shotsAt(hitter: Side, target: Side): number {
  const blots: number[] = [];
  for (let t = 1; t <= 24; t++) if (target[t] === 1) blots.push(25 - t); // in hitter numbering
  if (!blots.length) return 0;
  const blocked = (h: number) => h >= 1 && h <= 24 && target[25 - h] >= 2;
  const onBar = hitter[25] > 0;
  let hits = 0;
  for (let a = 1; a <= 6; a++)
    for (let b = a; b <= 6; b++) {
      const w = a === b ? 1 : 2;
      let ok = false;
      for (let h = 25; h >= 2 && !ok; h--) {
        if (!hitter[h]) continue;
        if (onBar && h !== 25) break;
        for (const bl of blots) {
          const d = h - bl;
          if (d <= 0) continue;
          if (a === b) {
            for (let k = 1; k <= (onBar && hitter[25] > 1 ? 1 : 4); k++) {
              if (blocked(h - k * a) && k * a !== d) break;
              if (k * a === d) { ok = true; break; }
            }
          } else {
            if (d === a || d === b) ok = true;
            else if (d === a + b && !onBar && (!blocked(h - a) || !blocked(h - b))) ok = true;
            else if (d === a + b && onBar && hitter[25] === 1 && (!blocked(h - a) || !blocked(h - b))) ok = true;
          }
          if (ok) break;
        }
      }
      if (ok) hits += w;
    }
  return hits;
}

/** structural score of one side (no pips): made points, primes, anchors, home board, stacking */
function structure(s: Side, o: Side): number {
  let v = 0;
  const made = (i: number) => s[i] >= 2;
  // point values by location (own numbering)
  const PT = [0, 0.25, 0.5, 0.75, 1.0, 1.25, 1.1, 1.0, 0.75, 0.45, 0.3, 0.2, 0.15, 0.15, 0.1, 0.05, 0.05, 0.05, 0.1, 0.35, 0.6, 0.55, 0.4, 0.3, 0.25];
  // opponent checkers trapped behind (in our numbering, opp checker at opp point i sits at our 25 - i)
  let oppBack = 0;
  for (let i = 19; i <= 25; i++) oppBack += o[i];
  for (let i = 1; i <= 24; i++) if (made(i)) v += PT[i] * (i <= 12 ? 0.5 + 0.12 * oppBack : 1);
  // longest prime
  let run = 0;
  let best = 0;
  for (let i = 1; i <= 12; i++) {
    run = made(i) ? run + 1 : 0;
    if (run > best) best = run;
  }
  const PRIME = [0, 0, 0.1, 0.35, 0.8, 1.4, 2.2];
  v += PRIME[Math.min(6, best)] * (oppBack > 0 ? 1 : 0.2);
  // home board points against checkers on the bar
  let home = 0;
  for (let i = 1; i <= 6; i++) if (made(i)) home++;
  v += o[25] * (0.25 + home * home * 0.06);
  // stacking
  for (let i = 1; i <= 24; i++) if (s[i] > 3) v -= (s[i] - 3) * 0.12;
  // anchors in the opponent's home board
  let anchors = 0;
  for (let i = 19; i <= 24; i++) if (made(i)) anchors++;
  if (anchors) v += 0.35;
  // checkers in my home board dead on low points
  v -= (s[1] + s[2]) * 0.06;
  return v;
}

export function heuristicProbs(p: Pos): number[] {
  if (isRace(p)) return raceProbs(p);
  const { me, opp } = p;
  const pm = pips(me);
  const po = pips(opp);
  let x = (po - pm + 6) * 0.018;
  x += (structure(me, opp) - structure(opp, me)) * 0.32;
  // I am on roll: my shots at their blots are good; their blots are mine to hit now.
  const myShots = shotsAt(me, opp) / 36;
  let oppBlotDepth = 0;
  for (let i = 1; i <= 24; i++) if (opp[i] === 1) oppBlotDepth = Math.max(oppBlotDepth, i);
  x += myShots * (0.5 + oppBlotDepth / 24) * 0.9;
  // my own blots: dangerous next turn; count them, weighted by how far they'd be sent back
  let myBlots = 0;
  for (let i = 1; i <= 24; i++) if (me[i] === 1) myBlots += 0.4 + i / 30;
  x -= myBlots * 0.12;
  // checkers on the bar
  x -= me[25] * 0.35;
  x += opp[25] * 0.35;
  // stragglers far back
  let myBack = 0;
  let oppBack = 0;
  for (let i = 19; i <= 25; i++) { myBack += me[i]; oppBack += opp[i]; }
  x -= myBack * 0.04;
  x += oppBack * 0.04;
  const w = Math.min(0.995, Math.max(0.005, sig(x)));
  // gammons: more likely when the loser has many checkers back / on the bar and the winner's board is strong
  let myHome = 0;
  let oppHome = 0;
  for (let i = 1; i <= 6; i++) { if (me[i] >= 2) myHome++; if (opp[i] >= 2) oppHome++; }
  const gW = opp[0] > 0 ? 0 : Math.min(0.6, 0.08 + oppBack * 0.05 + opp[25] * 0.06 + myHome * 0.025);
  const gL = me[0] > 0 ? 0 : Math.min(0.6, 0.08 + myBack * 0.05 + me[25] * 0.06 + oppHome * 0.025);
  return [w, w * gW, w * gW * 0.08, (1 - w) * gL, (1 - w) * gL * 0.08];
}
