import { describe, it, expect } from 'vitest';
import { PLANNED } from '@/games/_planned';
import { allTrophies, TROPHY_GROUPS } from '@/core/achievements';
import type { GameDef } from '@/core/registry';
import {
  ROOM_HOST, STAFF, STAFF_IDS, TROPHY_SPECIALS, botFromResult, staffChain, staffForBot, trophyChain, trophyFile, trophySpecial, vignettePath,
} from './paths';
import { gamePose, isStreakMilestone, resultPose, resultScene, isNight } from './moments';

// every game id in the art list (art-slots.md), including the ones still being built
const ART_IDS = ['backgammon', 'blackjack', 'bridges', 'broadsides', 'checkers', 'chess', 'codebreaker', 'cribbage', 'dice-cup', 'dominoes',
  'euchre', 'five-hundred', 'four-row', 'freecell', 'go', 'hearts', 'holdem', 'inkwell', 'kakuro', 'killer-sudoku', 'klondike', 'mancala',
  'minefield', 'morris', 'nonogram', 'pyramid', 'reversi', 'ribbons', 'rummy', 'slitherlink', 'spider', 'sudoku', 'tea-tiles', 'marbles',
  'chess-academy', 'crossings'];

const ready: GameDef[] = PLANNED.map((g) => ({ ...g, status: 'ready' as const }));
ready.find((g) => g.id === 'checkers')!.bots = [
  { id: 'pip', name: 'Pip the Page-boy', rating: 550, blurb: '' },
  { id: 'thimble', name: 'Miss Thimble', rating: 900, blurb: '' },
  { id: 'crowe', name: 'Mr Crowe', rating: 1300, blurb: '' },
];

describe('art paths', () => {
  it('every game id gets its own vignette path', () => {
    const ids = [...new Set([...ART_IDS, ...PLANNED.map((g) => g.id)])];
    const paths = ids.map(vignettePath);
    expect(new Set(paths).size).toBe(ids.length);
    for (const id of ids) expect(vignettePath(id)).toBe(`art/games/${id}.png`);
  });

  it('every trophy special resolves to existing trophy ids', () => {
    const ids = new Set(allTrophies(ready).map((t) => t.id));
    expect(Object.keys(TROPHY_SPECIALS).sort()).toEqual(['christmas', 'comeback', 'early-bird', 'grand-tour', 'lose-run-5', 'night-owl', 'streak-10', 'tourney-won']);
    for (const [file, list] of Object.entries(TROPHY_SPECIALS)) {
      expect(list.length, file).toBeGreaterThan(0);
      for (const id of list) expect(ids.has(id), `${file} -> ${id}`).toBe(true);
    }
  });

  it('trophy pictures: own file, then special, then group', () => {
    const list = allTrophies(ready);
    for (const t of list) {
      const c = trophyChain(t);
      expect(c[0]).toBe(`art/trophies/${trophyFile(t.id)}.png`);
      expect(c[c.length - 1]).toBe(`art/trophies/group-${t.group}.png`);
      expect(c.every((p) => !p.includes(':'))).toBe(true);
    }
    expect(trophyChain({ id: 'first:sudoku', group: 'firsts' })).toEqual(['art/trophies/first-sudoku.png', 'art/trophies/group-firsts.png']);
    expect(trophyChain({ id: 'tourney-3', group: 'family' })).toEqual(['art/trophies/tourney-3.png', 'art/trophies/tourney-won.png', 'art/trophies/group-family.png']);
    expect(trophySpecial('comeback')).toBe('comeback');
    expect(trophySpecial('streak-3')).toBeNull();
    for (const g of TROPHY_GROUPS) expect(list.some((t) => t.group === g.id), g.id).toBe(true);
  });

  it('staff: every room has a host, chains end at idle, bots match by name only', () => {
    expect(Object.values(ROOM_HOST).sort()).toEqual([...STAFF_IDS].sort());
    for (const s of STAFF_IDS) {
      expect(staffChain(s, 'win')).toEqual([`art/staff/${s}/win.png`, `art/staff/${s}/idle.png`]);
      expect(staffChain(s, 'idle')).toEqual([`art/staff/${s}/idle.png`]);
      expect(STAFF[s].line.split(/\s+/).length).toBeLessThanOrEqual(16);
    }
    expect(staffForBot({ name: 'Pip the Page-boy' })).toBe('pip');
    expect(staffForBot({ name: 'Pip the Novice' })).toBe('pip');
    expect(staffForBot({ name: 'Miss Thimble' })).toBe('thimble');
    expect(staffForBot({ name: 'Little Wren' })).toBeNull();
    expect(staffForBot({ name: 'Colonel Fenwick' })).toBeNull();
    expect(staffForBot({ name: 'Admiral Fenwick-Dour' })).toBeNull();
    expect(staffForBot(null)).toBeNull();
  });

  it('finds the bot a result was recorded against', () => {
    const ck = ready.find((g) => g.id === 'checkers')!;
    expect(botFromResult(ck, { difficulty: 'thimble' })?.id).toBe('thimble');
    expect(botFromResult(ck, { difficulty: 'rated-crowe' })?.id).toBe('crowe');
    expect(botFromResult(ck, { opponent: { rating: 550 } })?.id).toBe('pip');
    expect(botFromResult(ck, { difficulty: 'easy' })).toBeNull();
    expect(botFromResult(ready.find((g) => g.id === 'sudoku'), { difficulty: 'pip' })).toBeNull();
  });
});

describe('moments', () => {
  it('poses by game', () => {
    expect(gamePose({ id: 'chess', room: 'board' })).toBe('chess');
    expect(gamePose({ id: 'chess-academy', room: 'board' })).toBe('chess');
    expect(gamePose({ id: 'dice-cup', room: 'board' })).toBe('dice');
    expect(gamePose({ id: 'hearts', room: 'cards' })).toBe('deal');
    expect(gamePose({ id: 'sudoku', room: 'puzzle' })).toBe('pencil');
    expect(gamePose({ id: 'go', room: 'board' })).toBe('idle');
  });
  it('result poses respect the game, fill in the generic ones', () => {
    expect(resultPose({ outcome: 'win' })).toBe('clap');
    expect(resultPose({ outcome: 'win', requested: 'cheer', summary: { newBestTime: false, newBestScore: false, streak: 5 } })).toBe('party');
    expect(resultPose({ outcome: 'win', requested: 'bow' })).toBe('bow');
    expect(resultPose({ outcome: 'loss' })).toBe('sigh');
    expect(resultPose({ outcome: 'loss', requested: 'oops', losingRun: 4 })).toBe('weep');
    expect(resultPose({ outcome: 'loss', requested: 'think' })).toBe('think');
    expect(resultPose({})).toBe('cheer');
    expect(isStreakMilestone(3)).toBe(true);
    expect(isStreakMilestone(4)).toBe(false);
    expect(isStreakMilestone(10)).toBe(true);
  });
  it('result scenes', () => {
    expect(resultScene('win')).toBe('win');
    expect(resultScene('loss')).toBe('lose');
    expect(resultScene('draw')).toBe('draw');
    expect(resultScene('win', { newBestTime: true, newBestScore: false, streak: 1 })).toBe('record');
    expect(resultScene(undefined)).toBeNull();
    expect(isNight(23)).toBe(true);
    expect(isNight(3)).toBe(true);
    expect(isNight(12)).toBe(false);
  });
});
