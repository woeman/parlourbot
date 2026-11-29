/** The fixed tutorial position: Mr Lugg has opened with RAIN; you hold S O A K E T and a blank. */
import { mulberry32, shuffle } from '@/core/rng';
import { N, fullBag, parseSq, takeFromRack, type Placement } from './engine';

const across = (word: string, start: string): Placement[] => [...word].map((letter, i) => ({ sq: parseSq(start) + i, letter }));
const down = (word: string, start: string): Placement[] => [...word].map((letter, i) => ({ sq: parseSq(start) + i * N, letter }));

const RAIN = across('RAIN', 'E8');
const board: string[] = Array(N * N).fill('');
for (const t of RAIN) board[t.sq] = t.letter;
const racks = [[...'SOAKET?'], [...'DEADLNR']];
const rest = takeFromRack(fullBag(), [...'RAIN', ...racks[0], ...racks[1]])!;

export const TUTORIAL = {
  board,
  racks,
  /** draws come off the end */
  bag: shuffle(rest, mulberry32(42)),
  /** your S, Mr Lugg's reply, then your O A K */
  script: [
    [{ sq: parseSq('I8'), letter: 'S' }],
    // DREAD down column E through the R of RAIN
    down('DREAD', 'E7').filter((t) => t.sq !== parseSq('E8')),
    down('OAK', 'I9'),
  ] as Placement[][],
  /** squares of each scripted step, for the spotlight */
  sS: parseSq('I8'),
  soak: down('OAK', 'I9'),
  openingScore: 8,
};
