import { it } from 'vitest';
import { allSets } from '/home/claude/parlourbot/src/games/chess/academy/sets';
it('drills', () => {
  const t = Date.now();
  const s = allSets();
  console.log('ms', Date.now() - t);
  for (const x of s) { if (['drills','fun'].includes(x.group)) for (const l of x.levels) console.log(x.id, l.id, JSON.stringify(l.spec).slice(0, 160)); }
});
