/**
 * Plain-English move explanations for hints and "explain last move".
 * Pure functions over FEN + UCI; no engine search here (pass the engine's PV in if you have it).
 *
 *   ideaOf(fen, 'f3g5')          -> "It attacks the undefended pawn on f7."
 *   describeMove(fen, 'g8f6')     -> "Black's knight went from g8 to f6."
 *   threatsAgainst(fen, 'w')      -> ["your bishop on c4 is attacked and not defended", ...]
 */
import { Position, sqName, mFrom, mTo, mPromo, mFlag, F_CASTLE, F_EP, P, N, B, K, PIECE_NAMES, pieceTypeOf, type Color } from './engine';

const VAL = [0, 1, 3, 3, 5, 9, 100];
const name = (code: number) => PIECE_NAMES[pieceTypeOf(code)];
const colourWord = (c: Color) => (c === 'w' ? 'White' : 'Black');

/** pieces of `side` (1/-1) that are attacked and either undefended or attacked by something cheaper */
export function hanging(pos: Position, side: number): number[] {
  const out: number[] = [];
  for (let s = 0; s < 64; s++) {
    const p = pos.sq[s] * side;
    if (p <= 0 || p === K) continue;
    const att = pos.attackers(s, -side);
    if (!att.length) continue;
    const def = pos.attackers(s, side);
    const cheapest = Math.min(...att.map((a) => VAL[Math.abs(pos.sq[a])]));
    if (!def.length || cheapest < VAL[p]) out.push(s);
  }
  return out;
}

/** enemy pieces attacked by the piece on `s` that are worth taking (undefended, or worth more, or the king) */
function targetsOf(pos: Position, s: number): number[] {
  const me = pos.sq[s];
  const side = Math.sign(me);
  const out: number[] = [];
  for (let t = 0; t < 64; t++) {
    const q = pos.sq[t];
    if (!q || Math.sign(q) === side) continue;
    if (!pos.attackers(t, side).includes(s)) continue;
    const a = Math.abs(q);
    if (a === K || !pos.attackers(t, -side).length || VAL[a] > VAL[Math.abs(me)]) out.push(t);
  }
  return out;
}

function list(items: string[]): string {
  return items.length <= 1 ? items.join('') : items.slice(0, -1).join(', ') + ' and ' + items[items.length - 1];
}

/**
 * Why is this move good? One plain sentence, from the mover's point of view ("your", "their").
 * `pv` is the engine's expected line starting with this move (optional; improves "it prepares ..." lines).
 */
export function ideaOf(fen: string, uci: string, pv: string[] = []): string {
  const pos = Position.fromFen(fen);
  const legal = pos.legalMoves();
  const m = pos.parseUci(uci, legal);
  if (m == null) return '';
  const us = pos.side;
  const from = mFrom(m), to = mTo(m);
  const mover = pos.sq[from];
  const moverName = name(mover);
  const capCode = mFlag(m) === F_EP ? -us * P : pos.sq[to];
  const hangingBefore = hanging(pos, us);
  const theirHangingBefore = hanging(pos, -us);

  pos.make(m);
  const mate = pos.inCheck() && !pos.hasLegalMove();
  const check = pos.inCheck();
  const toAttacked = pos.attackers(to, -us).length > 0;
  const toDefended = pos.attackers(to, us).length > 0;
  const targets = targetsOf(pos, to);
  const hangingAfter = hanging(pos, us);
  const stalemate = !check && !pos.hasLegalMove();
  pos.unmake();

  if (mate) return 'It is checkmate. The king has nowhere left to go.';
  if (stalemate) return 'It ends the game in stalemate, which is a draw.';
  if (mPromo(m)) return `It promotes the pawn to a ${PIECE_NAMES[pieceTypeOf(mPromo(m))]}${capCode ? `, capturing on ${sqName(to)}` : ''}.`;
  if (capCode) {
    const cv = VAL[Math.abs(capCode)], mv = VAL[Math.abs(mover)];
    const capName = name(capCode);
    if (!toAttacked) return `It wins the ${capName} on ${sqName(to)} for free.`;
    if (cv > mv) return `It wins the ${capName} on ${sqName(to)}: worth more than the ${moverName} that takes it.`;
    if (cv === mv) {
      if (theirHangingBefore.includes(to) && toDefended) return `It takes the ${capName} on ${sqName(to)}, and your ${moverName} is defended there.`;
      return `It trades your ${moverName} for their ${capName}.`;
    }
    return `It takes the ${capName} on ${sqName(to)}. The follow-up should make it worthwhile.`;
  }
  if (mFlag(m) === F_CASTLE) return 'It castles: your king tucks away safely and the rook joins the game.';
  if (targets.length >= 2) {
    targets.sort((a, b) => VAL[Math.abs(pos.sq[b])] - VAL[Math.abs(pos.sq[a])]);
    const names = targets.map((t) => (Math.abs(pos.sq[t]) === K ? 'the king' : `the ${name(pos.sq[t])} on ${sqName(t)}`));
    return `It forks ${list(names)}: they cannot save everything.`;
  }
  if (hangingBefore.includes(from) && !hangingAfter.includes(to)) return `It moves your ${moverName} out of danger on ${sqName(from)}.`;
  if (check) return 'It gives check, so they must deal with their king first.';
  const saved = hangingBefore.filter((s) => s !== from && !hangingAfter.includes(s));
  if (saved.length) return `It defends your ${name(pos.sq[saved[0]])} on ${sqName(saved[0])}, which was under attack.`;
  if (targets.length === 1) {
    const t = targets[0];
    const undef = !pos.attackers(t, -us).length;
    return undef ? `It attacks the undefended ${name(pos.sq[t])} on ${sqName(t)}.` : `It attacks their ${name(pos.sq[t])} on ${sqName(t)} with a cheaper piece.`;
  }
  // look one move ahead along the engine's line
  if (pv.length >= 3 && pv[0] === uci) {
    const c = Position.fromFen(fen);
    c.make(m);
    const r = c.parseUci(pv[1]);
    if (r != null) {
      c.make(r);
      const nx = c.parseUci(pv[2]);
      if (nx != null) {
        const s2 = c.san(nx);
        if (/x|\+|#/.test(s2)) return `It prepares ${s2}, which should win something.`;
      }
    }
  }
  const a = Math.abs(mover);
  const backRank = us === 1 ? 0 : 7;
  if ((a === N || a === B) && from >> 3 === backRank && pos.full <= 15) return 'It develops a piece toward the centre. Pieces at home do nothing.';
  if (a === P && ['d4', 'e4', 'd5', 'e5', 'c4', 'c5'].includes(sqName(to)) && pos.full <= 12) return 'It claims the centre with a pawn.';
  if (a === P && isPassed(pos, from)) return 'It pushes your passed pawn toward promotion. Nothing can block it but pieces.';
  if (a === K && pos.full > 30) return 'It brings the king forward. In the endgame the king is a fighter.';
  return 'It quietly improves your position. Not every good move is exciting.';
}

function isPassed(pos: Position, s: number): boolean {
  const p = pos.sq[s];
  const side = Math.sign(p);
  const f = s & 7, r = s >> 3;
  for (let t = 0; t < 64; t++) {
    if (pos.sq[t] !== -side * P) continue;
    const tf = t & 7, tr = t >> 3;
    if (Math.abs(tf - f) <= 1 && (side === 1 ? tr > r : tr < r)) return false;
  }
  return true;
}

/** "White's knight went from g1 to f3." / "Black castled king-side." */
export function describeMove(fen: string, uci: string): string {
  const pos = Position.fromFen(fen);
  const m = pos.parseUci(uci);
  if (m == null) return '';
  const who = colourWord(pos.side === 1 ? 'w' : 'b');
  const p = pos.sq[mFrom(m)];
  if (mFlag(m) === F_CASTLE) return `${who} castled ${pos.castleSide(m) === 'K' ? 'king-side' : 'queen-side'}.`;
  const cap = mFlag(m) === F_EP ? 'pawn' : pos.sq[mTo(m)] ? name(pos.sq[mTo(m)]) : '';
  let s = `${who}'s ${name(p)} went from ${sqName(mFrom(m))} to ${sqName(mTo(m))}`;
  if (cap) s += `, taking a ${cap}${mFlag(m) === F_EP ? ' en passant' : ''}`;
  if (mPromo(m)) s += ` and became a ${PIECE_NAMES[pieceTypeOf(mPromo(m))]}`;
  return s + '.';
}

/** Dangers for `color` in this position: check, and pieces attacked but not safely defended. */
export function threatsAgainst(fen: string, color: Color): string[] {
  const pos = Position.fromFen(fen);
  const side = color === 'w' ? 1 : -1;
  const out: string[] = [];
  if (pos.side === side && pos.inCheck()) out.push('your king is in check');
  for (const s of hanging(pos, side)) {
    const undef = !pos.attackers(s, side).length;
    out.push(`your ${name(pos.sq[s])} on ${sqName(s)} is attacked${undef ? ' and not defended' : ' by a cheaper piece'}`);
  }
  return out;
}

/**
 * Explain a move just played, for a beginner sitting as `viewer`.
 * e.g. "Black's knight went from g8 to f6. It attacks your pawn on e4."
 */
export function explainPlayed(fenBefore: string, uci: string, viewer: Color): string {
  const desc = describeMove(fenBefore, uci);
  const pos = Position.fromFen(fenBefore);
  const moverIsViewer = (pos.side === 1) === (viewer === 'w');
  const m = pos.parseUci(uci);
  if (m == null) return desc;
  let idea = ideaOf(fenBefore, uci);
  if (!moverIsViewer) idea = idea.replace(/\byour\b/g, '@@').replace(/\btheir\b/g, 'your').replace(/@@/g, 'their').replace(/\bthey\b/g, 'you');
  pos.make(m);
  const after = pos.fen();
  const threats = threatsAgainst(after, viewer).filter((t) => !/check/.test(t) || !/check/.test(idea));
  // after the opponent's move it is the viewer's turn: are any of the mover's pieces loose?
  const ownHang = hanging(pos, -pos.side);
  let extra = '';
  if (!moverIsViewer && threats.length) extra = ` Careful: ${threats[0]}.`;
  else if (!moverIsViewer && ownHang.length) {
    const s = ownHang[0];
    extra = ` Their ${name(pos.sq[s])} on ${sqName(s)} looks loose. Can you take it safely?`;
  }
  return `${desc} ${idea}${extra}`.trim();
}
