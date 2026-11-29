/** Podrick's hints: suggest a draw, a meld, a layoff, a knock or a discard, and say why. */
import { shortName, type Card } from '@/cards/types';
import { bestArrangement, cardValue, meldKind } from './melds';
import { aceHighFor, check, KNOCK_LIMIT, type State } from './engine';
import { discardGain, planHand, rankDiscards, sharpKnocks } from './bot';

export interface Hint {
  text: string;
  cards: string[];
  pile?: 'stock' | 'discard';
  meld?: number;
}

const names = (cs: Card[]) => cs.map(shortName).join(' ');
const kindWord = (cs: Card[], ah: boolean) => (meldKind(cs, ah) === 'set' ? 'set' : 'run');

/** `s` should be viewFor(state, seat). */
export function hintFor(s: State, seat: number): Hint | null {
  if (s.final || s.phase === 'handEnd' || s.turn !== seat) return null;
  const ah = aceHighFor(s.opts);
  const hand = s.hands[seat];
  const top = s.discard[s.discard.length - 1];

  if (s.phase === 'offer' || s.phase === 'draw') {
    const stockOnly = s.phase === 'draw' && s.stockOnly;
    if (top && !stockOnly) {
      const g = discardGain(s, seat);
      if (g.usesCard && g.gain > 0) {
        // find the meld the upcard would join
        let partner: Card[] = [];
        let best = Infinity;
        for (const d of hand) {
          const p = planHand(s, [...hand, top].filter((c) => c.id !== d.id));
          if (p.value < best) {
            best = p.value;
            partner = p.melds.find((m) => m.some((c) => c.id === top.id)) ?? [];
            if (!partner.length && p.layoffs.some((l) => l.card.id === top.id)) partner = [];
          }
        }
        const others = partner.filter((c) => c.id !== top.id);
        const why = others.length
          ? `it joins your ${names(others)} to make a ${kindWord(partner, ah)}`
          : 'it fits a meld already on the table';
        return { text: `Take the ${shortName(top)} from the discard pile: ${why}. Tap the pile.`, cards: others.map((c) => c.id), pile: 'discard' };
      }
      const verb = s.phase === 'offer' ? 'Pass, and leave' : 'Draw from the stock. Leave';
      return {
        text: `${verb} the ${shortName(top)}: it makes no meld with your cards. Better a mystery than a dud.`,
        cards: [],
        pile: s.phase === 'offer' ? undefined : 'stock',
      };
    }
    return { text: 'Draw from the stock: tap the face-down pile. Hope springs eternal, briefly.', cards: [], pile: 'stock' };
  }

  // play phase
  if (s.opts.mode === 'rummy') {
    const p = planHand(s, hand);
    for (const l of p.layoffs) {
      if (check(s, { t: 'layoff', id: l.card.id, meld: l.meld })) continue;
      const m = s.melds.find((x) => x.id === l.meld)!;
      return {
        text: `Lay off the ${shortName(l.card)} on the ${m.kind} ${names(m.cards)}: tap the card, then tap that meld. One fewer card to count.`,
        cards: [l.card.id], meld: l.meld,
      };
    }
    for (const meld of p.melds) {
      if (check(s, { t: 'meld', ids: meld.map((c) => c.id) })) continue;
      return {
        text: `Put down ${names(meld)}: a ${kindWord(meld, ah)}. Tap those cards, then Meld. Melded cards never count against you.`,
        cards: meld.map((c) => c.id),
      };
    }
  }
  const ranked = rankDiscards(s, seat, 'sharp');
  if (!ranked.length) return null;
  if (s.opts.mode === 'gin') {
    const k = ranked.filter((r) => r.dw <= KNOCK_LIMIT).sort((a, b) => a.dw - b.dw || a.key - b.key)[0];
    if (k && k.dw === 0) return { text: `Gin! Select the ${shortName(k.card)} and tap Knock: every other card is in a meld. Savour it. It rarely happens.`, cards: [k.card.id] };
    if (k && sharpKnocks(s, k.dw)) {
      return { text: `Knock: select the ${shortName(k.card)} and tap Knock. That leaves ${k.dw} deadwood, inside the limit of 10. Strike while it is cold.`, cards: [k.card.id] };
    }
    if (k) {
      const pick = ranked[0];
      return {
        text: `You could knock with ${k.dw}, but late in the hand that risks an undercut. I would discard the ${shortName(pick.card)} and aim lower.`,
        cards: [pick.card.id],
      };
    }
  }
  const pick = ranked[0];
  const c = pick.card;
  const rest = hand.filter((x) => x.id !== c.id);
  const arr = bestArrangement(rest, ah);
  const inMeldBefore = !bestArrangement(hand, ah).deadwood.some((x) => x.id === c.id);
  let why: string;
  const lonely = !hand.some((x) => x.id !== c.id && (x.rank === c.rank || (x.suit === c.suit && Math.abs(x.rank - c.rank) <= 2)));
  if (inMeldBefore) why = 'breaking that meld costs least here';
  else if (lonely && cardValue(c) >= 10) why = `it fits nothing and would cost you ${cardValue(c)} points`;
  else if (lonely) why = 'it has no partners in your hand';
  else if (cardValue(c) >= 8) why = `it is your heaviest loose card, ${cardValue(c)} points`;
  else why = 'it has the fewest chances of joining a meld';
  const dw = s.opts.mode === 'gin' ? ` Deadwood afterwards: ${arr.value}.` : '';
  return { text: `Discard the ${shortName(c)}: ${why}. Select it, then tap Discard.${dw}`, cards: [c.id] };
}
