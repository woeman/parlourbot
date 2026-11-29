import type { TutorialScript } from '@/tutorial/types';

export const tutorial: TutorialScript = {
  title: 'How to play Codebreaker',
  steps: [
    { say: 'A secret code of four coloured pegs hides under the lid. Colours may repeat. Crack it in ten tries.', pose: 'wave' },
    { say: 'Every colour has its own mark too: a star, a moon, a cross. For tired eyes. Mine, mostly.', target: '[data-tut="palette"]' },
    { say: 'Make a first guess. Tap colours to fill the glowing row. Tap a peg in the row to pick or clear it.', target: '[data-tut="palette"]', waitFor: 'row-full', hint: 'Tap four colours' },
    { say: 'Now press Check. Courage is cheap.', target: '[data-tut="check"]', waitFor: 'guessed', hint: 'Press Check' },
    { say: 'These little pegs are the clues. A black peg: one of your colours is right, in the right place.', target: '[data-tut="feedback"]' },
    { say: 'A white peg: right colour, wrong place. They never say which peg. That would be helpful, and this is a house of mystery.', target: '[data-tut="feedback"]' },
    { say: 'Stuck? The lightbulb puts a guess that fits every clue into your row, and explains why. Try it.', target: '[data-tut="hint"]', waitFor: 'hint', hint: 'Tap the lightbulb at the top' },
    { say: 'Press Check to try my suggestion. Or change it. I shan\'t be hurt. Much.', target: '[data-tut="check"]', waitFor: 'guessed', hint: 'Press Check' },
    { say: 'Now crack the code. Use the clues, or the lightbulb. I have all afternoon. And every afternoon after.', target: '[data-tut="palette"]', waitFor: 'won', hint: 'The lightbulb always helps' },
    { say: 'Daily is one code for everyone, once a day. Easy has no repeats. Hard has five pegs and eight colours.', target: '[data-tut="modes"]', pose: 'bow' },
  ],
};
