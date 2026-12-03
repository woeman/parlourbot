/**
 * Unlockable card backs and board styles. Purely cosmetic: the choice is reflected on <html> as
 * data-card-back="<id>" and data-board-style="<id>", and src/styles/extras.css maps each to CSS tokens
 * (card backs: --card-back, --card-brass, --pc-gold on .pcard; boards: --board-* tokens, see GAME-CONTRACT.md).
 */
import { load, save } from './storage';
import { createStore } from './store';
import { activeIdStore } from './profiles';
import { settingsStore } from './settings';
import { OUTFITS, pickOutfit, type OutfitSetting } from '@/podrick/outfits';
import { seasonFor, seasonOverride, type SeasonId } from '@/ui/seasonal/seasons';

export interface WardrobeItem {
  id: string;
  name: string;
  line: string;
  /** trophy id that unlocks it, or a number of trophies; undefined = always available */
  unlock?: { trophy: string } | { count: number };
}

export const CARD_BACKS: WardrobeItem[] = [
  { id: 'claret', name: 'House Claret', line: 'The usual. Faded, like the wallpaper.' },
  { id: 'raven', name: 'Raven', line: 'Black as a Tuesday. Silver trim.', unlock: { trophy: 'first:klondike' } },
  { id: 'bottle', name: 'Bottle Green', line: 'The colour of old baize and older regrets.', unlock: { trophy: 'played-10' } },
  { id: 'ink', name: 'Iron-Gall Ink', line: 'Blue-black, like a ledger of debts.', unlock: { trophy: 'daily-streak-3' } },
  { id: 'violet', name: 'Bruised Violet', line: 'For those who lose with dignity.', unlock: { trophy: 'losses-10' } },
  { id: 'ochre', name: 'Tarnished Ochre', line: 'Gold, once. Like everything.', unlock: { trophy: 'streak-5' } },
  { id: 'mourning', name: 'Full Mourning', line: 'Crepe black and jet. Very fashionable, 1861.', unlock: { count: 25 } },
];

export const BOARD_STYLES: WardrobeItem[] = [
  { id: 'walnut', name: 'Scuffed Walnut', line: 'The club board. Ringed by a century of teacups.' },
  { id: 'ebony', name: 'Ebony and Bone', line: 'Stark. Expensive. Slightly ghoulish.', unlock: { trophy: 'club-first' } },
  { id: 'leather', name: 'Green Leather', line: 'A gentleman’s study. The gentleman is long gone.', unlock: { trophy: 'h2h-1' } },
  { id: 'rosewood', name: 'Rosewood', line: 'Warm and reddish. Like an argument.', unlock: { trophy: 'wins-10' } },
  { id: 'slate', name: 'Schoolroom Slate', line: 'Grey on grey. Chalk dust optional.', unlock: { trophy: 'tutorials-3' } },
  { id: 'marble', name: 'Mausoleum Marble', line: 'Cold, white, permanent. Like the club secretary.', unlock: { trophy: 'tourney-won' } },
];

export function isUnlocked(item: WardrobeItem, trophies: Record<string, number>): boolean {
  if (!item.unlock) return true;
  if ('trophy' in item.unlock) return !!trophies[item.unlock.trophy];
  return Object.keys(trophies).length >= item.unlock.count;
}

export interface WardrobeChoice {
  cardBack: string;
  boardStyle: string;
  /** Podrick's outfit: 'rotate' (a new one each visit, seasonal in season) or a pinned outfit id */
  outfit: OutfitSetting;
}
const DEFAULT: WardrobeChoice = { cardBack: 'claret', boardStyle: 'walnut', outfit: 'rotate' };

/** profile id -> choice */
const all = createStore<Record<string, WardrobeChoice>>(load('wardrobe', {} as Record<string, WardrobeChoice>));
export const wardrobeStore = createStore<WardrobeChoice>(DEFAULT);

/** What Podrick is wearing right now (an outfit id from src/podrick/outfits.ts). */
export const outfitStore = createStore<string>('livery');

/** The season on now, as the home screen sees it: the address override, then the Settings toggle, then the date. */
function seasonNow(): SeasonId | null {
  const o = typeof location === 'undefined' ? undefined : seasonOverride(location.search, location.hash);
  if (o !== undefined) return o;
  return settingsStore.get().seasonal === false ? null : seasonFor(new Date());
}

let visitPick: string | null = null;
/** This visit's rotated outfit, picked once per visit so he does not change between rooms. */
function visitOutfit(): string {
  if (!visitPick) {
    visitPick = pickOutfit('rotate', seasonNow(), load<string | null>('outfit:last', null));
    save('outfit:last', visitPick);
  }
  return visitPick;
}

function refresh() {
  const id = activeIdStore.get();
  const w = { ...DEFAULT, ...(id ? all.get()[id] : undefined) };
  wardrobeStore.set(w);
  const pinned = w.outfit !== 'rotate' && OUTFITS.some((o) => o.id === w.outfit);
  const wear = pinned ? w.outfit : visitOutfit();
  if (outfitStore.get() !== wear) outfitStore.set(wear);
  apply();
}
activeIdStore.subscribe(refresh);

export function chooseWardrobe(patch: Partial<WardrobeChoice>) {
  const id = activeIdStore.get();
  if (!id) return;
  const next = { ...all.get(), [id]: { ...wardrobeStore.get(), ...patch } };
  all.set(next);
  save('wardrobe', next);
  refresh();
}

/** Reflect the choice on <html>. */
export function apply() {
  if (typeof document === 'undefined') return;
  const w = wardrobeStore.get();
  const el = document.documentElement;
  if (w.cardBack && w.cardBack !== DEFAULT.cardBack) el.setAttribute('data-card-back', w.cardBack);
  else el.removeAttribute('data-card-back');
  if (w.boardStyle && w.boardStyle !== DEFAULT.boardStyle) el.setAttribute('data-board-style', w.boardStyle);
  else el.removeAttribute('data-board-style');
}

export function initWardrobe() {
  all.set(load('wardrobe', {} as Record<string, WardrobeChoice>));
  refresh();
}
