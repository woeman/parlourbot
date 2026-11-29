import { describe, it, expect } from 'vitest';
import { BOARD_STYLES, CARD_BACKS, isUnlocked } from './wardrobe';
import { allTrophies } from './achievements';
import { PLANNED } from '@/games/_planned';

describe('wardrobe', () => {
  it('unlocks by trophy or by count, and every named trophy exists', () => {
    const ids = new Set(allTrophies(PLANNED.map((g) => ({ ...g, status: 'ready' as const }))).map((t) => t.id));
    for (const it of [...CARD_BACKS, ...BOARD_STYLES]) if (it.unlock && 'trophy' in it.unlock) expect(ids.has(it.unlock.trophy), it.id).toBe(true);
    const raven = CARD_BACKS.find((x) => x.id === 'raven')!;
    expect(isUnlocked(CARD_BACKS[0], {})).toBe(true);
    expect(isUnlocked(raven, {})).toBe(false);
    expect(isUnlocked(raven, { 'first:klondike': 1 })).toBe(true);
    const mourning = CARD_BACKS.find((x) => x.id === 'mourning')!;
    expect(isUnlocked(mourning, Object.fromEntries([...Array(25).keys()].map((i) => [`t${i}`, 1])))).toBe(true);
  });
});
