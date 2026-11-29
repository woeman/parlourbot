import { cardName, shortName } from '@/cards/types';
import { apply, cardsAt, maxRun, settle, type FState, type Move } from './engine';

/** A plain-English reason for a solver move, so the hint teaches something. */
export function explainMove(s: FState, m: Move): string {
  const moving = cardsAt(s, m.from, m.n);
  const head = moving[0];
  const name = m.n > 1 ? `the ${m.n} cards from ${shortName(head)} down` : cardName(head);
  const after = settle(apply(s, m)).state;
  const homeGain = after.found.reduce((a, f) => a + f.length, 0) - s.found.reduce((a, f) => a + f.length, 0) - (m.to.k === 'h' ? 1 : 0);
  const why: string[] = [];
  if (m.from.k === 'c') {
    const col = s.cols[m.from.i];
    const under = col[col.length - m.n - 1];
    if (!under) why.push(`that empties column ${m.from.i + 1}, and an empty column doubles how many cards you can move at once`);
    else if (homeGain > 0) why.push(`it uncovers ${shortName(under)}, and ${homeGain === 1 ? 'a card then goes' : `${homeGain} cards then go`} home`);
    else why.push(`it uncovers ${shortName(under)}`);
  } else if (m.from.k === 'f') {
    why.push('it frees a cell, and free cells are your breathing space');
  }
  if (m.to.k === 'h') return `Send ${name} home to its foundation: it is next in line${why.length ? `, and ${why[0]}` : ''}.`;
  if (m.to.k === 'f') return `Park ${name} in a free cell: ${why[0] ?? 'it is in the way'}. Cells are precious, so empty it again soon.`;
  const dest = s.cols[m.to.i];
  const onto = dest[dest.length - 1];
  if (!onto) {
    return `Move ${name} into the empty column ${m.to.i + 1}: ${why[0] ?? 'it opens up the position'}.`;
  }
  const how = m.n > 1 ? ` You can carry up to ${maxRun(s, false)} at once right now.` : '';
  return `Move ${name} onto ${m.n > 1 ? shortName(onto) : cardName(onto)}: down by one, alternating colour${why.length ? `, and ${why[0]}` : ''}.${how}`;
}
