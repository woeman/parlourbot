import type { TutorialScript } from '@/tutorial/types';

/** Fixed lesson positions on 9x9 ('X' black, 'O' white). */
export const TUT = {
  capture: [
    '.........',
    '.........',
    '.........',
    '.........',
    '...XOX...',
    '....X....',
    '.........',
    '.........',
    '.........',
  ],
  /** White to play F5 (scripted), taking the black stone at E5: a ko. */
  ko: [
    '.........',
    '.........',
    '..X......',
    '....OX...',
    '...OX.X..',
    '....OX...',
    '......O..',
    '.........',
    '.........',
  ],
  eyes: [
    '.........',
    '.........',
    '.........',
    '.........',
    '.........',
    '.........',
    'OOOOOOO..',
    'OXXXXXO..',
    'OX...XO..',
  ],
  score: [
    '....XO...',
    '....XO...',
    '.O..XO.O.',
    '....XO...',
    '....XO...',
    '....XO...',
    '..X.XO...',
    '....XO...',
    '....XO...',
  ],
};

export const tutorial: TutorialScript = {
  title: 'How to play Go',
  steps: [
    { say: 'Go: take turns placing stones on the crossings. Black first. Stones never move. Neither do I, given the choice.', pose: 'wave', target: '[data-tut="board"]' },
    { say: 'The empty points next to a stone are its liberties. This white stone has one left: the dot.', target: '[data-tut="board"]' },
    { say: 'Fill its last liberty and it is captured. Tap the glowing point.', target: '[data-tut="pt-E6"]', waitFor: 'tut-capture', hint: 'Tap the glowing point above the white stone' },
    { say: 'Gone. Now White has just captured your stone. Try taking back at once: tap the glowing point.', target: '[data-tut="pt-E5"]', waitFor: 'tut-ko', hint: 'Tap the glowing point' },
    { say: 'Refused. That is ko: no instant retakes, or it would go on for ever. Play anywhere else first.', target: '[data-tut="board"]', waitFor: 'tut-tenuki', hint: 'Tap any empty point away from the fight' },
    { say: 'White answered elsewhere. Now the retake is legal. Take it.', target: '[data-tut="pt-E5"]', waitFor: 'tut-retake', hint: 'Tap the glowing point' },
    { say: 'This black group needs two eyes to live. Play in the middle of its space to make two.', target: '[data-tut="pt-D1"]', waitFor: 'tut-eyes', hint: 'The middle of the three empty points' },
    { say: 'Two eyes: White may not fill either, as that would be suicide. The group lives for ever. Tap Continue.', target: '[data-tut="continue"]', waitFor: 'tut-next', hint: 'Tap Continue under the board' },
    { say: 'A finished game. When nothing useful is left, both players pass. Tap Pass.', target: '[data-tut="pass"]', waitFor: 'tut-pass', hint: 'Tap the Pass button' },
    { say: 'White passed too. Now mark the dead stones. This lonely white stone cannot live. Tap it.', target: '[data-tut="pt-B7"]', waitFor: 'tut-dead', hint: 'Tap the white stone on the left' },
    { say: 'Area scoring: your stones plus the empty points only you surround. White gets 7 komi for moving second.', target: '[data-tut="score"]' },
    { say: 'Black wins by 2. Tap Accept to agree the score.', target: '[data-tut="accept"]', waitFor: 'tut-accept', hint: 'Tap Accept score' },
    { say: 'In a real game: Pass, Undo and Resign live by the board. The lightbulb suggests a move and says why.', target: '[data-tut="hint"]' },
    { say: 'New game picks the board size and your opponent. Pip the Novice is gentle. The others, less so.', target: '[data-tut="newgame"]', pose: 'bow' },
  ],
};
