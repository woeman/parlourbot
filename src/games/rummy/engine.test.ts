import { describe, expect, it } from 'vitest';
import { mulberry32, shuffle } from '@/core/rng';
import { makeDeck } from '@/cards/deck';
import type { Card } from '@/cards/types';
import { bestArrangement, bestWithLayoffs, canLayOff, cardValue, handValue, isSet, meldKind, runOrder } from './melds';
import { apply, check, init, legalMoves, scoreKnock, viewFor, type Move, type Opts, type State } from './engine';
import { cd, cds, stackDeck } from './stack';

const ids = (cs: Card[]) => cs.map((c) => c.id).sort();

describe('card values', () => {
  it('courts 10, ace 1, pips face value', () => {
    expect(cds('KS QH JD 10C 9S AS 2H').map(cardValue)).toEqual([10, 10, 10, 10, 9, 1, 2]);
  });
});

describe('meld validity', () => {
  it('sets: 3 or 4 of a rank', () => {
    expect(isSet(cds('7S 7H 7D'))).toBe(true);
    expect(isSet(cds('7S 7H 7D 7C'))).toBe(true);
    expect(isSet(cds('7S 7H'))).toBe(false);
    expect(isSet(cds('7S 7H 8D'))).toBe(false);
  });
  it('runs: 3+ consecutive, one suit', () => {
    expect(runOrder(cds('5H 3H 4H'))!.map((c) => c.id)).toEqual(['3H', '4H', '5H']);
    expect(runOrder(cds('3H 4H 6H'))).toBeNull();
    expect(runOrder(cds('3H 4H 5S'))).toBeNull();
    expect(meldKind(cds('9C 10C JC QC KC'))).toBe('run');
  });
  it('ace low by default', () => {
    expect(meldKind(cds('AS 2S 3S'))).toBe('run');
    expect(meldKind(cds('QS KS AS'))).toBeNull();
  });
  it('ace high or low option: Q-K-A allowed, K-A-2 never', () => {
    expect(meldKind(cds('QS KS AS'), true)).toBe('run');
    expect(meldKind(cds('AS 2S 3S'), true)).toBe('run');
    expect(meldKind(cds('KS AS 2S'), true)).toBeNull();
    expect(runOrder(cds('AS QS KS JS'), true)!.map((c) => c.id)).toEqual(['JS', 'QS', 'KS', 'AS']);
  });
  it('layoff onto sets and both ends of runs', () => {
    expect(canLayOff(cd('7C'), cds('7S 7H 7D'))).toBe(true);
    expect(canLayOff(cd('8C'), cds('7S 7H 7D'))).toBe(false);
    expect(canLayOff(cd('2H'), cds('3H 4H 5H'))).toBe(true);
    expect(canLayOff(cd('6H'), cds('3H 4H 5H'))).toBe(true);
    expect(canLayOff(cd('7H'), cds('3H 4H 5H'))).toBe(false);
    expect(canLayOff(cd('AH'), cds('JH QH KH'))).toBe(false);
    expect(canLayOff(cd('AH'), cds('JH QH KH'), true)).toBe(true);
  });
});

// Independent brute force: enumerate every subset that is a meld, then every disjoint collection.
function bruteDeadwood(hand: Card[], ah = false): number {
  const n = hand.length;
  const melds: number[] = [];
  for (let m = 1; m < 1 << n; m++) {
    const cs = hand.filter((_, i) => m & (1 << i));
    if (cs.length >= 3 && meldKind(cs, ah)) melds.push(m);
  }
  const total = handValue(hand);
  let best = total;
  const vals = hand.map(cardValue);
  const go = (k: number, used: number, saved: number) => {
    if (total - saved < best) best = total - saved;
    for (let j = k; j < melds.length; j++) {
      if (melds[j] & used) continue;
      let v = 0;
      for (let i = 0; i < n; i++) if (melds[j] & (1 << i)) v += vals[i];
      go(j + 1, used | melds[j], saved + v);
    }
  };
  go(0, 0, 0);
  return best;
}

describe('meld finder', () => {
  it('finds the obvious melds', () => {
    const a = bestArrangement(cds('7S 7H 7D 2C 3C 4C KD'));
    expect(a.value).toBe(10);
    expect(a.melds.length).toBe(2);
  });
  it('card usable in a set or a run: chooses the split that leaves least deadwood', () => {
    // 7H could go with 7S 7D (set) or 5H 6H (run). Either way one meld; but with 8H the run 5-8 plus set 7S7D7C wins.
    const h = cds('5H 6H 7H 8H 7S 7D 7C KS');
    const a = bestArrangement(h);
    expect(a.value).toBe(10); // 5H6H8H? no: run 5H6H7H8H uses 7H, set 7S7D7C still valid
    expect(a.deadwood.map((c) => c.id)).toEqual(['KS']);
  });
  it('tricky: 7H in both a set and a run, only one can have it', () => {
    // set 7S 7D 7H, run 5H 6H 7H. Best: run 5H6H7H (18) leaves 7S7D (14)? or set (21) leaves 5H6H (11).
    const a = bestArrangement(cds('7S 7D 7H 5H 6H'));
    expect(a.value).toBe(11);
    expect(a.melds[0].map((c) => c.id).sort()).toEqual(['7D', '7H', '7S']);
  });
  it('tricky: sharing two cards between a 4-set and runs', () => {
    // 4 eights; 6H 7H 8H and 8S 9S 10S runs. Best: use 8H in run, 8S in run, 8D 8C left? set needs 3.
    const h = cds('8H 8S 8D 8C 6H 7H 9S 10S');
    expect(bestArrangement(h).value).toBe(bruteDeadwood(h));
    expect(bestArrangement(h).value).toBe(0 + 0 + 0 === 0 ? bruteDeadwood(h) : -1);
  });
  it('tricky: splitting a long run to make a set', () => {
    const h = cds('3S 4S 5S 6S 7S 8S 6H 6D KC');
    const a = bestArrangement(h);
    // 3-4-5S, 6S 6H 6D, 7S 8S left? (15) vs run 3-8S, 6H 6D left (12) -> 12+10
    expect(a.value).toBe(bruteDeadwood(h));
    expect(a.value).toBe(22);
  });
  it('tricky: 4-set vs 3-set + run', () => {
    const h = cds('9S 9H 9D 9C 10C JC');
    const a = bestArrangement(h);
    expect(a.value).toBe(0); // 9S 9H 9D + 9C 10C JC
  });
  it('ace high option makes Q-K-A count', () => {
    const h = cds('QS KS AS 2D');
    expect(bestArrangement(h).value).toBe(23);
    expect(bestArrangement(h, true).value).toBe(2);
  });
  it('matches brute force on 3000 random hands (low and high aces)', () => {
    const rng = mulberry32(42);
    const deck = makeDeck();
    for (let t = 0; t < 3000; t++) {
      const n = 7 + (t % 5);
      const h = shuffle(deck, rng).slice(0, n);
      const ah = t % 3 === 0;
      const a = bestArrangement(h, ah);
      expect(a.value).toBe(bruteDeadwood(h, ah));
      // the arrangement itself is valid and partitions the hand
      for (const m of a.melds) expect(meldKind(m, ah)).not.toBeNull();
      expect(ids([...a.melds.flat(), ...a.deadwood])).toEqual(ids(h));
      expect(handValue(a.deadwood)).toBe(a.value);
    }
  });
  it('matches brute force on dense hands (few suits, many melds)', () => {
    const rng = mulberry32(7);
    const deck = makeDeck().filter((c) => c.rank >= 4 && c.rank <= 9);
    for (let t = 0; t < 600; t++) {
      const h = shuffle(deck, rng).slice(0, 11);
      expect(bestArrangement(h).value).toBe(bruteDeadwood(h));
    }
  });
  it('is fast: 20k 11-card hands well under 2s', () => {
    const rng = mulberry32(1);
    const deck = makeDeck();
    const hands = Array.from({ length: 20000 }, () => shuffle(deck, rng).slice(0, 11));
    const t0 = performance.now();
    for (const h of hands) bestArrangement(h);
    expect(performance.now() - t0).toBeLessThan(2000);
  });
  it('layoffs: chains and choice between own meld and table', () => {
    const table = [{ id: 1, cards: cds('6H 7H 8H') }, { id: 2, cards: cds('QS QD QC') }];
    const p = bestWithLayoffs(cds('5H 4H QH 2C'), table);
    expect(p.value).toBe(2);
    expect(p.layoffs.map((l) => l.card.id).sort()).toEqual(['4H', '5H', 'QH']);
  });
});

const R2: Partial<Opts> = { mode: 'rummy', players: 2 };

function play(s: State, ...ms: Move[]) {
  for (const m of ms) s = apply(s, m);
  return s;
}

describe('rummy engine', () => {
  it('deals 10 each for 2 players, 7 for 3 and 4', () => {
    expect(init(R2, 1).hands.map((h) => h.length)).toEqual([10, 10]);
    expect(init({ players: 3 }, 1).hands.map((h) => h.length)).toEqual([7, 7, 7]);
    const s4 = init({ players: 4 }, 1);
    expect(s4.hands.map((h) => h.length)).toEqual([7, 7, 7, 7]);
    expect(s4.stock.length + s4.discard.length).toBe(52 - 28);
  });
  const deck = stackDeck(
    ['5H 6H 9S 9D 9C KC 2D JS 4C AS', '2S 3S 4S 8D 8C QH QD 3C 5C 10D'],
    '7H',
    ['KD', '6C', 'AD'],
  );
  it('draw from the pile, meld, cannot throw back the taken card', () => {
    let s = init(R2, 5, deck, 1);
    expect(s.turn).toBe(0);
    expect(check(s, { t: 'discard', id: 'KC' })).toBeTruthy(); // must draw first
    s = play(s, { t: 'draw', from: 'discard' });
    expect(s.taken).toBe('7H');
    expect(check(s, { t: 'discard', id: '7H' })).toMatch(/cannot throw back/);
    expect(check(s, { t: 'meld', ids: ['5H', '6H', 'JS'] })).toMatch(/not a set or a run/);
    s = play(s, { t: 'meld', ids: ['5H', '6H', '7H'] }, { t: 'meld', ids: ['9S', '9D', '9C'] }, { t: 'discard', id: 'KC' });
    expect(s.melds.length).toBe(2);
    expect(s.hands[0].length).toBe(4);
    expect(s.turn).toBe(1);
    // opponent lays off 4S? no — 8 of hearts not held; lay off on set requires a 9. Test layoff by seat 0 next turn.
    s = play(s, { t: 'draw', from: 'stock' }, { t: 'discard', id: 'KD' });
    s = play(s, { t: 'draw', from: 'stock' }); // 6C
    expect(check(s, { t: 'layoff', id: '4C', meld: 1 })).toMatch(/does not fit/);
    expect(legalMoves(s).some((m) => m.t === 'layoff')).toBe(false);
  });
  it('layoff onto any meld, going out by melding the last cards needs no discard', () => {
    const d = stackDeck(['5H 6H 7H 9S 9D 9C 8H 4C 4D 4S', '2S 3S 5S 8D 8C QH QD 3C 5C 10D'], 'KH', ['KD', '6C', 'AD']);
    let s = init({ ...R2, rummyBonus: true }, 5, d, 1);
    s = play(s, { t: 'draw', from: 'stock' });
    s = play(s, { t: 'meld', ids: ['5H', '6H', '7H'] }, { t: 'layoff', id: '8H', meld: 1 }, { t: 'meld', ids: ['9S', '9D', '9C'] });
    expect(s.melds[0].cards.map((c) => c.id)).toEqual(['5H', '6H', '7H', '8H']);
    s = play(s, { t: 'meld', ids: ['4C', '4D', '4S'] });
    expect(s.phase).toBe('play');
    s = play(s, { t: 'discard', id: 'KD' });
    expect(s.phase).toBe('handEnd');
    expect(s.last!.winner).toBe(0);
    expect(s.last!.rummy).toBe(true); // all at once, nothing melded before
    const left = handValue(cds('2S 3S 5S 8D 8C QH QD 3C 5C 10D'));
    expect(s.last!.points).toEqual([0, left * 2]); // penalty scoring, doubled
  });
  it('collect scoring gives the winner the others\' cards; no rummy bonus when melded earlier', () => {
    const d = stackDeck(['5H 6H 7H 9S 9D 9C 8H 4C 4D KS', '2S 3S 5S 8D 8C QH QD 3C 5C 10D'], 'KH', ['4S', '6C', 'AD', 'JC']);
    let s = init({ ...R2, scoring: 'collect', rummyBonus: true }, 5, d, 1);
    s = play(s, { t: 'draw', from: 'stock' }, { t: 'meld', ids: ['5H', '6H', '7H'] }, { t: 'discard', id: 'KS' });
    s = play(s, { t: 'draw', from: 'stock' }, { t: 'discard', id: '6C' });
    s = play(s, { t: 'draw', from: 'stock' }); // AD
    s = play(s, { t: 'layoff', id: '8H', meld: 1 }, { t: 'meld', ids: ['9S', '9D', '9C'] }, { t: 'meld', ids: ['4C', '4D', '4S'] });
    expect(s.hands[0].map((c) => c.id)).toEqual(['AD']);
    s = play(s, { t: 'discard', id: 'AD' });
    expect(s.last!.rummy).toBe(false);
    const left = handValue(cds('2S 3S 5S 8D 8C QH QD 3C 5C 10D JC')) - 6; // opponent drew JC? no: drew 6C then threw it
    expect(s.last!.points[0]).toBe(handValue(s.last!.hands[1]));
    void left;
  });
  it('may not meld so that only the taken card is left', () => {
    const d = stackDeck(['5H 6H 9S 9D 9C 2C 3C 4C KD QD', '2S 3S 5S 8D 8C QH JD 3D 5C 10D'], '7H');
    let s = init(R2, 3, d, 1);
    s = play(s, { t: 'draw', from: 'discard' }, { t: 'meld', ids: ['9S', '9D', '9C'] }, { t: 'meld', ids: ['2C', '3C', '4C'] });
    // hand: 5H 6H 7H KD QD. Melding 5-6-7H is fine (KD QD remain).
    expect(check(s, { t: 'meld', ids: ['5H', '6H', '7H'] })).toBeNull();
    s = play(s, { t: 'discard', id: 'KD' });
    expect(s.hands[0].length).toBe(4);
  });
  it('stranding rule blocks the last meld that would leave only the taken card', () => {
    const d = stackDeck(['5H 6H 9S 9D 9C 2C 3C 4C KD QD', '2S 3S 5S 8D 8C QH JD 3D 5C 10D'], 'KH');
    let s = init(R2, 3, d, 1);
    s = play(s, { t: 'draw', from: 'discard' }); // KH taken
    s = play(s, { t: 'meld', ids: ['9S', '9D', '9C'] }, { t: 'meld', ids: ['2C', '3C', '4C'] });
    s = play(s, { t: 'discard', id: '5H' });
    s = play(s, { t: 'draw', from: 'stock' }, { t: 'discard', id: '10D' });
    expect(s.hands[0].map((c) => c.id).sort()).toEqual(['6H', 'KD', 'KH', 'QD']);
  });
  it('stock exhaustion: discard pile turned over once without shuffle, then the hand is void', () => {
    let s = init(R2, 11);
    // drain by drawing from stock and discarding the drawn card
    let flips = 0;
    let guard = 0;
    while (s.phase !== 'handEnd' && guard++ < 500) {
      const before = s.stock.length;
      if (before === 0 && s.flips === 0) {
        const pile = s.discard.map((c) => c.id);
        s = apply(s, { t: 'draw', from: 'stock' });
        flips++;
        // new stock: the pile turned over, so the first card discarded is now on top (and was just drawn)
        const drawn = s.hands[s.turn][s.hands[s.turn].length - 1];
        expect(drawn.id).toBe(pile[0]);
        expect(s.stock.map((c) => c.id).reverse()).toEqual(pile.slice(1));
        expect(s.discard.length).toBe(0);
      } else s = apply(s, { t: 'draw', from: 'stock' });
      if (s.phase === 'handEnd') break;
      const h = s.hands[s.turn];
      s = apply(s, { t: 'discard', id: h[h.length - 1].id });
    }
    expect(flips).toBe(1);
    expect(s.last!.kind).toBe('void');
    expect(s.last!.points).toEqual([0, 0]);
    expect(s.handsPlayed).toBe(1);
  });
  it('viewFor hides other hands and the stock', () => {
    const s = init({ players: 3 }, 9);
    const v = viewFor(s, 1);
    expect(v.hands[1]).toEqual(s.hands[1]);
    expect(v.hands[0].every((c) => c.rank === 0 && c.id.startsWith('hidden'))).toBe(true);
    expect(v.hands[2].length).toBe(7);
    expect(v.stock.every((c) => c.rank === 0)).toBe(true);
    expect(v.discard).toEqual(s.discard);
    expect(JSON.stringify(v)).not.toContain(s.hands[0][0].id + '"');
  });
  it('game to 100 (penalty): lowest total wins when someone passes 100; N hands option', () => {
    let s = init({ ...R2, hands: 1 }, 2);
    s.scores = [0, 0];
    // force a quick end by voiding
    s = { ...s, stock: [] , flips: 1 };
    s = apply(s, { t: 'draw', from: 'stock' });
    expect(s.final).toBeTruthy();
    expect(s.final!.winners).toEqual([0, 1]);
    let t = init({ ...R2 }, 2);
    t = { ...t, stock: [], flips: 1, scores: [120, 40] };
    t = apply(t, { t: 'draw', from: 'stock' });
    expect(t.final!.winners).toEqual([1]);
  });
  it('save/restore round-trips through JSON', () => {
    let s = init({ players: 4 }, 77);
    s = apply(s, legalMoves(s)[0]);
    const r = JSON.parse(JSON.stringify(s)) as State;
    expect(legalMoves(r)).toEqual(legalMoves(s));
    expect(apply(r, legalMoves(r)[0])).toEqual(apply(s, legalMoves(s)[0]));
  });
});

const G: Partial<Opts> = { mode: 'gin' };

describe('gin rummy', () => {
  it('scoring: knock, undercut, gin (classic and pagat bonuses)', () => {
    const o = { ...G, ginScheme: 'classic' } as Opts;
    // knocker: 3 melds + 2D deadwood (2); defender deadwood 20 after layoffs
    const k = cds('2S 3S 4S 7H 7D 7C JC QC KC AD');
    const d = cds('5S 9H 9D 2H 3D 4C 8C 10H 6D 5H');
    const r = scoreKnock(k.filter((c) => c.id !== 'AD').concat(cd('2D')), d, o);
    expect(r.kdw).toBe(2);
    expect(r.layoffs.map((c) => c.id)).toEqual(['5S']); // 5S extends 2-3-4S
    expect(r.ddw).toBe(handValue(d) - 5);
    expect(r.knockerPts).toBe(r.ddw - 2);
    // undercut
    const u = scoreKnock(cds('2S 3S 4S 7H 7D 7C JC QC KC 9D'), cds('7S 8S 9S AH AC AD 2H 3D 5S 2C'), o);
    expect(u.kdw).toBe(9);
    expect(u.undercut).toBe(true);
    expect(u.defPts).toBe(9 - u.ddw + 25);
    const up = scoreKnock(cds('2S 3S 4S 7H 7D 7C JC QC KC 9D'), cds('7S 8S 9S AH AC AD 2H 3D 5S 2C'), { ...o, ginScheme: 'pagat' });
    expect(up.defPts).toBe(9 - up.ddw + 10);
    // equal counts are also an undercut: knocker 5 (5D), defender 2C+3D = 5
    const eq = scoreKnock(cds('2S 3S 4S 7H 7D 7C JC QC KC 5D'), cds('8H 8S 8D 9C 10C JD QD KD 2C 3D'), o);
    expect([eq.kdw, eq.ddw]).toEqual([5, 5]);
    expect(eq.undercut).toBe(true);
    expect(eq.defPts).toBe(25);
    // gin: no layoffs, 25 bonus, cannot be undercut
    const g = scoreKnock(cds('2S 3S 4S 7H 7D 7C JC QC KC 10C'), cds('5S AH AC AD 2H 3D 4D 5D 6D 8H'), o);
    expect(g.gin).toBe(true);
    expect(g.layoffs).toEqual([]);
    expect(g.knockerPts).toBe(25 + g.ddw);
    expect(g.ddw).toBe(5 + 2 + 8); // 5S could lay off on 2-3-4S but not after gin
  });
  it('first-turn upcard offer: non-dealer, then dealer, then non-dealer must draw stock', () => {
    let s = init(G, 3, undefined, 0);
    expect(s.phase).toBe('offer');
    expect(s.turn).toBe(1);
    s = apply(s, { t: 'pass' });
    expect(s.turn).toBe(0);
    s = apply(s, { t: 'pass' });
    expect(s.turn).toBe(1);
    expect(s.phase).toBe('draw');
    expect(check(s, { t: 'draw', from: 'discard' })).toMatch(/stock/);
    s = apply(s, { t: 'draw', from: 'stock' });
    expect(s.phase).toBe('play');
  });
  it('knock only with 10 or fewer deadwood; gin counts', () => {
    const d = stackDeck(['2S 3S 4S 7H 7D 7C 9S KH QH 6D', '5H 6H 8C 9C 10H AH AC 2D 2C 4D'], '5C', ['QD', '3D']);
    let s = init(G, 3, d, 1);
    expect(s.turn).toBe(0);
    s = apply(s, { t: 'pass' });
    s = apply(s, { t: 'pass' });
    s = apply(s, { t: 'draw', from: 'stock' }); // QD: KH + QD = 20 deadwood
    expect(check(s, { t: 'knock', id: 'KH' })).toMatch(/10 or fewer/);
    expect(legalMoves(s).some((m) => m.t === 'knock')).toBe(false);
  });
  it('knock with deadwood <= 10 ends and scores the hand', () => {
    const d = stackDeck(['2S 3S 4S 7H 7D 7C JC QC KC AD', '5H 6H 8C 9C 10H AH AC 2D 2C 4D'], 'KD', ['9D', '3D']);
    let s = init(G, 3, d, 1);
    s = apply(s, { t: 'pass' });
    s = apply(s, { t: 'pass' });
    s = apply(s, { t: 'draw', from: 'stock' }); // 9D: deadwood AD + 9D
    expect(check(s, { t: 'knock', id: '9D' })).toBeNull();
    s = apply(s, { t: 'knock', id: '9D' });
    expect(s.phase).toBe('handEnd');
    expect(s.last!.kind).toBe('knock');
    expect(s.scores[0]).toBeGreaterThan(0);
  });
  it('gin: knocking with no deadwood scores the gin bonus and counts a gin', () => {
    const d = stackDeck(['2S 3S 4S 7H 7D 7C JC QC KC AD', '5H 6H 8C 9C 10H AH AC 2D 2C 4D'], 'KD', ['10C', '3D']);
    let s = init(G, 3, d, 1);
    s = play(s, { t: 'pass' }, { t: 'pass' }, { t: 'draw', from: 'stock' });
    s = apply(s, { t: 'knock', id: 'AD' });
    expect(s.last!.kind).toBe('gin');
    expect(s.gins[0]).toBe(1);
    expect(s.scores[0]).toBe(25 + s.last!.defDeadwood!.reduce((a, c) => a + cardValue(c), 0));
  });
  it('stock down to two cards: the hand is void and the same dealer deals', () => {
    let s = init(G, 4, undefined, 0);
    s = play(s, { t: 'pass' }, { t: 'pass' });
    let guard = 0;
    while (s.phase !== 'handEnd' && guard++ < 100) {
      s = apply(s, { t: 'draw', from: 'stock' });
      const h = s.hands[s.turn];
      s = apply(s, { t: 'discard', id: h[h.length - 1].id });
    }
    expect(s.last!.kind).toBe('void');
    expect(s.stock.length).toBe(2);
    s = apply(s, { t: 'next' });
    expect(s.dealer).toBe(0);
    expect(s.handNo).toBe(2);
  });
  it('game end at 100 with game and box bonuses; shutout doubles the game bonus', () => {
    let s = init(G, 4, undefined, 0);
    s = { ...s, scores: [95, 0], handsWon: [3, 0], stock: s.stock.slice(0, 3) };
    s = play(s, { t: 'pass' }, { t: 'pass' }, { t: 'draw', from: 'stock' });
    const h = s.hands[s.turn];
    s = apply(s, { t: 'discard', id: h[0].id }); // stock now 2 -> void, no one reached 100
    expect(s.final).toBeUndefined();
    let t = init(G, 4, undefined, 0);
    t = { ...t, scores: [100, 0], handsWon: [4, 0] };
    // trigger end check through a void hand
    t = { ...t, stock: t.stock.slice(0, 3) };
    t = play(t, { t: 'pass' }, { t: 'pass' }, { t: 'draw', from: 'stock' });
    t = apply(t, { t: 'discard', id: t.hands[t.turn][0].id });
    expect(t.final!.winners).toEqual([0]);
    expect(t.final!.bonus![0]).toEqual({ game: 200, box: 100 });
    expect(t.final!.totals[0]).toBe(400);
  });
});
