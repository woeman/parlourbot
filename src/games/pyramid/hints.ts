import { cardName, rankLabel, type Card } from '@/cards/types';
import { apply, cardAt, isExposed, removals, isLegal, PASSES, type Move, type PState, type Pos } from './engine';

const val = (c: Card) => (c.rank === 1 ? 'Ace (1)' : c.rank > 10 ? `${rankLabel(c.rank) === 'J' ? 'Jack' : rankLabel(c.rank) === 'Q' ? 'Queen' : 'King'} (${c.rank})` : String(c.rank));
const where = (p: Pos) => (p.k === 'd' ? ' from the stock' : p.k === 'w' ? ' from the waste' : '');

/** Plain-English reason for a move, so the hint teaches. */
export function explainMove(s: PState, m: Move): string {
  if (m.t === 'draw') return 'Turn over the next stock card. Nothing showing makes 13 in a way that helps yet.';
  if (m.t === 'recycle') return `Turn the waste back over for pass ${s.pass + 1} of ${PASSES}. The same cards, in the same order, with fresh hope.`;
  const a = cardAt(s, m.a)!;
  if (!m.b) return `Remove ${cardName(a)}${where(m.a)} on its own: a King is worth 13 all by itself.`;
  const b = cardAt(s, m.b)!;
  const after = apply(s, m);
  const freed = after.pyr.filter((c, i) => c && isExposed(after, i) && !isExposed(s, i)).length;
  const uncover = freed ? ` That uncovers ${freed === 1 ? 'a card' : `${freed} cards`} in the pyramid.` : '';
  return `Pair ${cardName(a)}${where(m.a)} with ${cardName(b)}${where(m.b)}: ${val(a)} plus ${val(b)} makes 13.${uncover}`;
}

/** When the solver can't help: any sensible move, pyramid cards first. */
export function greedyMove(s: PState): Move | null {
  const rs = removals(s);
  const score = (m: Move) => (m.t === 'pair' ? (m.a.k === 'p' ? 2 : 0) + (m.b?.k === 'p' ? 2 : 0) + (m.b ? 0 : 1) : 0);
  rs.sort((x, y) => score(y) - score(x));
  if (rs.length) return rs[0];
  if (isLegal(s, { t: 'draw' })) return { t: 'draw' };
  if (isLegal(s, { t: 'recycle' })) return { t: 'recycle' };
  return null;
}
