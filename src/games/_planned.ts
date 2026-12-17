import type { GameDef, RoomId } from '@/core/registry';
import { ICONS } from './_icons';

const c = (id: string, room: RoomId, name: string, tagline: string, extra: Partial<GameDef> = {}): GameDef => ({
  id, room, name, tagline, icon: ICONS[id] ?? ICONS.default, status: 'coming', ...extra,
});

/** The full house plan. Real games override these entries by id. */
export const PLANNED: GameDef[] = [
  c('sudoku', 'puzzle', 'Sudoku', 'Nine boxes, nine digits, one answer'),
  c('kakuro', 'puzzle', 'Kakuro', 'A crossword made of sums'),
  c('inkwell', 'puzzle', 'Inkwell', 'The daily five-letter word, six tries'),
  c('ribbons', 'puzzle', 'Ribbons', 'Join the matching dots, fill every square'),
  c('nonogram', 'puzzle', 'Nonograms', 'Number clues paint a hidden picture'),
  c('minefield', 'puzzle', 'Minefield', 'Clear the field by logic alone'),
  c('killer-sudoku', 'puzzle', 'Killer Sudoku', 'Sudoku with sums in dotted cages'),
  c('bridges', 'puzzle', 'Bridges', 'Link the islands with the right number of bridges'),
  c('slitherlink', 'puzzle', 'Slitherlink', 'One loop, drawn round the numbers'),
  c('codebreaker', 'puzzle', 'Codebreaker', 'Crack the secret code of coloured pegs'),
  c('tea-tiles', 'puzzle', 'Tea Tiles', 'Match free tiles until the table is clear'),
  c('marbles', 'puzzle', 'Lost Marbles', 'Line up five of a colour before the board fills'),
  c('klondike', 'cards', 'Solitaire', 'The classic patience'),
  c('spider', 'cards', 'Spider', 'Eight suits of patience'),
  c('blackjack', 'cards', 'Blackjack', 'Twenty-one against the dealer'),
  c('holdem', 'cards', "Texas Hold'em", 'Poker against the club regulars'),
  c('five-hundred', 'cards', '500', 'Bid, trump and the joker'),
  c('hearts', 'cards', 'Hearts', 'Avoid the hearts and the Queen of Spades'),
  c('rummy', 'cards', 'Rummy', 'Sets, runs and a tidy hand'),
  c('freecell', 'cards', 'FreeCell', 'Patience where almost every deal can be won'),
  c('pyramid', 'cards', 'Pyramid', 'Pair cards to thirteen and dismantle the pyramid'),
  c('cribbage', 'cards', 'Cribbage', 'Fifteen two, fifteen four, and a peg board'),
  c('euchre', 'cards', 'Euchre', 'Trumps, bowers and a partner to blame'),
  c('chess', 'board', 'Chess', 'With lessons, puzzles and club opponents'),
  c('checkers', 'board', 'Checkers', 'Jump, crown and clear the board'),
  c('backgammon', 'board', 'Backgammon', 'Race your men home'),
  c('dominoes', 'board', 'Dominoes', 'Match the ends, empty your hand'),
  c('four-row', 'board', 'Four in a Row', 'Drop discs, line up four'),
  c('dice-cup', 'board', 'Dice Cup', 'Five dice, thirteen boxes to fill'),
  c('reversi', 'board', 'Reversi', 'Flip the discs, own the board'),
  c('mancala', 'board', 'Mancala', 'Sow seeds, capture stones'),
  c('morris', 'board', "Nine Men's Morris", 'Make mills, remove men'),
  c('broadsides', 'board', 'Broadsides', 'Find and sink the hidden fleet'),
  c('go', 'board', 'Go', 'Surround territory on a 9 by 9 board'),
  c('crossings', 'word', 'Crossings', 'Letter tiles on a crossword board'),
];
