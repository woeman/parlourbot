import { createStore } from '@/core/store';
import type { TutorialScript } from './types';

/**
 * "Tour of the house": Podrick walks a player round the app itself. Offered once per player on first arrival at
 * the hall, and always available from Settings and from the help (?) menu in every game.
 * Each step names its route, so Back works across screens too.
 */
export const TOUR_GAME = 'sudoku';
export const TOUR_FLAG = 'tour:offered';

export const houseTour: TutorialScript = {
  title: 'Tour of the house',
  tour: true,
  steps: [
    { route: '', say: 'The tour, then. I am Podrick, the butler. Follow me, and mind the damp.', pose: 'bow' },
    { route: '', target: '.room-grid', say: 'These are the doors. Each room holds its own games. Tap one to go in. After the tour, ideally.' },
    { route: '', target: '.today', say: 'The Today panel: one fresh puzzle each a day, the same for everyone. Misery, shared fairly.' },
    { route: '', target: '.topbar [aria-label^="Playing as"]', say: 'Your place card, top right. Tap it to switch player or add one.' },
    { route: 'profiles', target: '.place-cards', say: 'Every player in the house. Tap a card to play as them. Edit changes the name and colour. Not the person.' },
    { route: 'stats', target: '.stats-head', say: 'Records: wins, streaks, best times, ratings. Switch to the family table to see who leads. It is never me.' },
    { route: 'trophies', target: '.tro-summary', say: 'The trophy cabinet. Win things, unlock things, including card backs and boards. I do the dusting.' },
    { route: 'almanac', target: '.alm-index', say: 'The Almanac: where every game came from, and how. Tap one to read. Riveting, if you are a lamp.' },
    { route: 'settings', target: '#set-comfort', say: 'Settings. Bigger text, fewer animations, sounds, and how much I talk. Try "Quiet". I dare you.' },
    { route: 'settings', target: '[data-tut="tour-again"]', say: 'Lessons live here, and this tour, should you need me again. You will.' },
    { route: `play/${TOUR_GAME}`, target: '[data-tut="hint"]', say: 'In every game, the bulb asks me for a hint. I explain the move, not just the answer. Graciously.' },
    { route: `play/${TOUR_GAME}`, target: '[data-tut="help"]', say: 'The question mark teaches that game from the start, or brings back this tour. Every game has a lesson.' },
    { route: '', say: 'That is the house. Choose a door. I shall be here. I always am.', pose: 'bow' },
  ],
};

/** true while the tour runs (lets screens hold back their own chatter) */
export const tourStore = createStore(false);
export const startTour = () => tourStore.set(true);
export const endTour = () => tourStore.set(false);
export const tourActive = () => tourStore.get();
