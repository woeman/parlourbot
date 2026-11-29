import type { TutorialScript } from '@/tutorial/types';

/** Lesson board: the hidden word is BREAD and the player types HEART, BEARD, BREAD. */
export const tutorial: TutorialScript = {
  title: 'How to play Inkwell',
  steps: [
    { say: 'Find the hidden five-letter word in six guesses. A word game. My cup runneth over.', pose: 'wave' },
    { say: 'Each row is one guess. The tiles change colour to show how close you came. Usually not very.', target: '[data-tut="board"]' },
    { say: 'Type HEART, then press Enter. A grim choice for this house, but it will do.', target: '[data-tut="keyboard"]', waitFor: 'guess-1', hint: 'Type H, E, A, R, T, then Enter' },
    { say: 'Grey: not in the word (H, T). Gold: in the word, wrong square (E, A, R).', target: '[data-tut="row-0"]' },
    { say: 'The keys change colour too, so you can see what is used up. Like the coal.', target: '[data-tut="keyboard"]' },
    { say: 'Now type BEARD and press Enter.', target: '[data-tut="keyboard"]', waitFor: 'guess-2', hint: 'Type B, E, A, R, D, then Enter' },
    { say: 'Green: right letter, right square. B and D are home. Progress. I barely recognise it.', target: '[data-tut="row-1"]' },
    { say: 'Guess two Es when the word has one, and only one lights up. The other goes grey. Like my hopes.' },
    { say: 'Stuck? Tap the lightbulb for a letter or a good word. Try it. I live to serve, apparently.', target: '[data-tut="hint"]', waitFor: 'hint', hint: 'Tap the lightbulb at the top' },
    { say: 'B first, D last, E in the middle. Type BREAD and press Enter.', target: '[data-tut="keyboard"]', waitFor: 'won', hint: 'Type B, R, E, A, D, then Enter' },
    { say: 'Daily: one word for the family each day, with a streak. Practice: as many as you can bear.', target: '[data-tut="modes"]' },
    { say: 'Strict: every gold or green letter must be used in later guesses. Suffering, with rules.', target: '[data-tut="strict"]' },
    { say: 'At the end, copy your squares to share without spoiling the word. Off you go. Someone should enjoy this.', pose: 'bow' },
  ],
};
