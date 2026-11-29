/**
 * The ways to play chess here: ordinary chess, five variants, odds games against the club, and Podrick's
 * Problem (the daily puzzle). Each mode has a drawn icon; an optional painted vignette at
 * public/art/modes/<artId>.png replaces it when present (probed once by the shared art loader).
 */
import { ArtSlot } from '@/ui/art/Art';
import type { Odds, Variant } from './engine';

export type ModeId = 'classic' | 'chess960' | 'king-of-the-hill' | 'three-check' | 'atomic' | 'horde' | 'odds' | 'problem';

export interface ModeInfo {
  id: ModeId;
  name: string;
  /** a few words for the picker */
  short: string;
  /** the rules, plainly */
  rules: string;
  /** Podrick's line when the game starts */
  podrick: string;
  /** engine rule set (odds games and the problem use ordinary rules) */
  variant: Variant;
  /** file name under public/art/modes/, if this mode has a painted vignette slot */
  art?: string;
  icon: string;
}

const ink = '#2a2420', paper = '#efe4cc', walnut = '#6b4a32', claret = '#8e3b42', brass = '#c99a3e';
const board = (inner: string) => `<rect x="8" y="8" width="48" height="48" rx="4" fill="${walnut}" stroke="${ink}" stroke-width="2.5"/>${inner}`;
const checker = (n: number) => {
  let s = '';
  const w = 40 / n;
  for (let r = 0; r < n; r++) for (let f = 0; f < n; f++) if ((r + f) % 2 === 0) s += `<rect x="${12 + f * w}" y="${12 + r * w}" width="${w}" height="${w}" fill="${paper}"/>`;
  return s;
};
const pawn = (x: number, y: number, s = 1, fill = paper) =>
  `<g transform="translate(${x} ${y}) scale(${s})" stroke="${ink}" stroke-width="1.8"><circle cx="0" cy="-7" r="3.6" fill="${fill}"/><path d="M-3 -3 L3 -3 L5 6 L-5 6 Z" fill="${fill}"/></g>`;
const king = (x: number, y: number, s = 1, fill = paper) =>
  `<g transform="translate(${x} ${y}) scale(${s})" stroke="${ink}" stroke-width="2" fill="${fill}"><path d="M0 -15 V-9 M-3 -12 H3"/><path d="M-7 8 L-9 -4 Q0 -10 9 -4 L7 8 Z"/><rect x="-9" y="8" width="18" height="4"/></g>`;

const ICON: Record<ModeId, string> = {
  classic: board(checker(4)) + king(32, 34, 1.1),
  chess960: board(checker(4)) + `<g fill="${paper}" stroke="${ink}" stroke-width="2"><rect x="16" y="22" width="14" height="14" rx="2" transform="rotate(-14 23 29)"/><rect x="32" y="26" width="14" height="14" rx="2" transform="rotate(10 39 33)"/></g><g fill="${ink}"><circle cx="20" cy="26" r="1.6"/><circle cx="26" cy="32" r="1.6"/><circle cx="36" cy="30" r="1.6"/><circle cx="42" cy="36" r="1.6"/><circle cx="39" cy="33" r="1.6"/></g>`,
  'king-of-the-hill': `<path d="M6 54 Q32 6 58 54 Z" fill="${walnut}" stroke="${ink}" stroke-width="2.5"/><path d="M18 54 Q32 26 46 54" fill="none" stroke="${paper}" stroke-width="1.5" stroke-dasharray="3 3"/>` + king(32, 22, 0.9, brass),
  'three-check': `<rect x="8" y="10" width="48" height="44" rx="5" fill="${paper}" stroke="${ink}" stroke-width="2.5"/><g stroke="${claret}" stroke-width="4" fill="none" stroke-linecap="round"><path d="M14 30 l5 6 l9 -12"/><path d="M26 42 l5 6 l9 -12" opacity=".75"/><path d="M38 22 l5 6 l9 -12" opacity=".5"/></g>`,
  atomic: `<g stroke="${ink}" stroke-width="2"><path d="M32 6 L37 22 L54 14 L43 29 L58 36 L40 39 L46 56 L32 44 L18 56 L24 39 L6 36 L21 29 L10 14 L27 22 Z" fill="${brass}"/><circle cx="32" cy="32" r="8" fill="${claret}"/></g>`,
  horde: board(checker(4)) + [14, 24, 34, 44].map((x) => pawn(x + 3, 46, 0.8)).join('') + [19, 29, 39].map((x) => pawn(x + 3, 34, 0.8)).join('') + king(32, 22, 0.7, ink),
  odds: `<path d="M32 8 V54 M14 18 H50" stroke="${ink}" stroke-width="3" fill="none"/><path d="M14 18 L6 36 H22 Z M50 18 L42 32 H58 Z" fill="${paper}" stroke="${ink}" stroke-width="2"/>` + pawn(14, 32, 0.8, ink) + `<rect x="24" y="52" width="16" height="4" fill="${ink}"/>`,
  problem: `<rect x="10" y="6" width="44" height="52" rx="3" fill="${paper}" stroke="${ink}" stroke-width="2.5"/><path d="M10 16 H54" stroke="${claret}" stroke-width="3"/><text x="32" y="48" text-anchor="middle" font-family="Georgia, serif" font-size="30" font-weight="700" fill="${ink}">#</text>`,
};

export const MODES: ModeInfo[] = [
  {
    id: 'classic', name: 'Classic', short: 'Ordinary chess', variant: 'standard', icon: ICON.classic,
    rules: 'The usual rules. Rated games against the club count toward your rating.',
    podrick: 'Ordinary chess. The rules have not changed in a century. Nor has the wallpaper.',
  },
  {
    id: 'chess960', name: 'Chess960', short: 'Shuffled back row', variant: 'chess960', art: 'chess960', icon: ICON.chess960,
    rules: 'The back-row pieces start in one of 960 shuffled orders, the same for both sides. To castle, move your king onto the rook: king and rook end up where they would in ordinary castling.',
    podrick: 'The back row is shuffled. Your opening book is now kindling. Castle by moving the king onto the rook.',
  },
  {
    id: 'king-of-the-hill', name: 'King of the Hill', short: 'Reach the centre', variant: 'king-of-the-hill', art: 'king-of-the-hill', icon: ICON['king-of-the-hill'],
    rules: 'Ordinary chess, plus: move your king safely onto one of the four middle squares (d4, e4, d5, e5) and you win at once. Checkmate wins too.',
    podrick: 'Get your king to the middle four squares and you win. Ambition, at last. It rarely ends well.',
  },
  {
    id: 'three-check', name: 'Three-Check', short: 'Check three times', variant: 'three-check', art: 'three-check', icon: ICON['three-check'],
    rules: 'Ordinary chess, plus: the first player to give check three times wins. Checkmate wins too.',
    podrick: 'Check them three times and you win. Rudeness, finally rewarded.',
  },
  {
    id: 'atomic', name: 'Atomic', short: 'Captures explode', variant: 'atomic', art: 'atomic', icon: ICON.atomic,
    rules: 'Every capture explodes: the capturing piece, the captured piece and every piece except pawns on the eight squares around are removed. Blow up the enemy king to win. Kings cannot capture, may stand side by side, and are never in check while touching.',
    podrick: 'Every capture explodes. Kings may not capture. Stand well back. I shall be under the table.',
  },
  {
    id: 'horde', name: 'Horde', short: '36 pawns v an army', variant: 'horde', art: 'horde', icon: ICON.horde,
    rules: 'White has 36 pawns and no king; Black has an ordinary army. White wins by checkmate. Black wins by capturing every white piece. White\'s pawns on the first rank may also move two squares.',
    podrick: 'Thirty-six pawns against an army. White mates or Black eats every pawn. Grim either way.',
  },
  {
    id: 'odds', name: 'Odds game', short: 'Someone starts a piece short', variant: 'standard', icon: ICON.odds,
    rules: 'Ordinary chess, but one side starts without a piece: pawn and move (the f7 pawn, and the side giving odds plays Black), a knight, a rook, or the queen.',
    podrick: 'Someone starts a piece short. Sporting, or merely sad. Hard to tell.',
  },
  {
    id: 'problem', name: "Podrick's Problem", short: 'A daily puzzle', variant: 'standard', art: 'podricks-problem', icon: ICON.problem,
    rules: 'A new checkmate puzzle every day, the same for everyone. Mate in one early in the week, mate in two midweek, mate in three on Sunday.',
    podrick: "Today's problem. The same for everyone. Misery, shared out fairly.",
  },
];

export const modeInfo = (id: ModeId | undefined): ModeInfo => MODES.find((m) => m.id === id) ?? MODES[0];

export const ODDS: { id: Odds; label: string; long: string }[] = [
  { id: 'pawn', label: 'Pawn and move', long: 'pawn and move' },
  { id: 'knight', label: 'Knight', long: 'a knight' },
  { id: 'rook', label: 'Rook', long: 'a rook' },
  { id: 'queen', label: 'Queen', long: 'the queen' },
];

/** a mode's picture: the painted vignette when it exists, else the drawn icon */
export function ModeArt({ mode, class: cls = '' }: { mode: ModeInfo; class?: string }) {
  const icon = <span class="chess-mode__icon" dangerouslySetInnerHTML={{ __html: `<svg viewBox="0 0 64 64" aria-hidden="true">${mode.icon}</svg>` }} />;
  if (!mode.art) return <span class={`chess-mode__art art-slot art-slot--drawn ${cls}`}>{icon}</span>;
  return <ArtSlot class={`chess-mode__art ${cls}`} paths={`art/modes/${mode.art}.png`} fallback={icon} />;
}
