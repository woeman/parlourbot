import type { TutorialScript } from '@/tutorial/types';

export const tutorial: TutorialScript = {
  title: 'How to play Backgammon',
  steps: [
    { say: 'Backgammon. Bring your 15 ivory checkers home, then bear them off. First off wins. Unlike life.', pose: 'wave' },
    { say: 'You move towards your home board: points 1 to 6. Black moves the opposite way. Nobody gives way.', target: '[data-tut="board"]' },
    { say: 'Each turn you roll two dice and move a checker by each number. Your opening roll: 3 and 1.', target: '[data-tut="dice"]' },
    { say: 'Tap your top checker on the 8 point. It slides to the 5 point.', target: '[data-tut="checker-8"]', waitFor: 'moved-8-5', hint: 'Tap the checker on point 8, then point 5' },
    { say: 'Now tap one on the 6 point. Two checkers make a point: safe from attack.', target: '[data-tut="checker-6"]', waitFor: 'moved-6-5', hint: 'Tap the checker on point 6, then point 5' },
    { say: 'Tap Done to end your turn. Undo takes a step back, if you lose your nerve.', target: '[data-tut="controls"]', waitFor: 'done', hint: 'Tap Done' },
    { say: 'Black has left lone checkers. A lone checker is a "blot". Land on one and you hit it. Tap Roll.', target: '[data-tut="controls"]', waitFor: 'rolled', hint: 'Tap Roll' },
    { say: 'A 6 and a 4. Hit their blot: move a checker from 13 to 7.', target: '[data-tut="checker-13"]', waitFor: 'hit', hint: 'Tap the checker on 13, then point 7' },
    { say: 'Use the 4 however you like, then tap Done. Freedom. Enjoy it while it lasts.', target: '[data-tut="controls"]', waitFor: 'done', hint: 'Move any checker 4, then tap Done' },
    { say: 'Their hit checker sits on the bar. It must come back in before they move anything else. Same rule for you.', target: '[data-tut="bar"]' },
    { say: 'The doubling cube. Before rolling you may double the stakes. They take, or give up the game.', target: '[data-tut="cube"]' },
    { say: 'Your turn again. Tap Roll.', target: '[data-tut="controls"]', waitFor: 'rolled', hint: 'Tap Roll' },
    { say: 'Doubles! Play the number four times. Stuck? Tap the lightbulb: I suggest a move and say why.', target: '[data-tut="hint"]', waitFor: 'hint', hint: 'Tap the lightbulb at the top' },
    { say: 'Follow my gold arrows, or your heart. Four moves, then tap Done.', target: '[data-tut="controls"]', waitFor: 'done', hint: 'Play four 5s, then tap Done' },
    { say: 'Once all yours are home, bear them off. Lose before bearing any off: a gammon, double points.', target: '[data-tut="tray"]' },
    { say: 'Coach warns you of mistakes. Review lists them later. New game picks your opponent. Off you go.', target: '[data-tut="new"]', pose: 'bow' },
  ],
};
