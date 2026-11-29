/**
 * Mate-in-N positions. Generated offline from seeded random positions in three families (castled king,
 * king in the centre, endgames) and kept only when bot.solveMate proves an exact mate in N with at most two
 * winning first moves. data.test.ts re-proves every one. `solutions` = all winning first moves (UCI).
 */
export interface MateData { fen: string; solutions: string[]; line: string[] }

export const MATE_IN_1: MateData[] = [
  { fen: 'r7/8/8/6q1/8/6k1/8/6K1 b - - 0 1', solutions: ['a8a1', 'g5c1'], line: ['a8a1'] },
  { fen: '3k3n/4pp2/5N2/1Q6/8/8/8/6K1 w - - 0 1', solutions: ['b5b8', 'b5d7'], line: ['b5b8'] },
  { fen: '2k5/pp1r4/b3r3/8/8/8/B5PP/7K b - - 0 1', solutions: ['d7d1', 'e6e1'], line: ['d7d1'] },
  { fen: '6k1/8/8/8/n7/2QB4/2PPPPq1/4K3 b - - 0 1', solutions: ['g2g1', 'g2h1'], line: ['g2g1'] },
  { fen: '5k1b/5ppp/5B2/Q7/8/8/PP3P2/2K5 w - - 0 1', solutions: ['a5a8', 'a5d8'], line: ['a5a8'] },
  { fen: '1k3n2/pp6/1Q6/8/8/5R2/1P3PPP/2K5 w - - 0 1', solutions: ['f3f8', 'b6d8'], line: ['f3f8'] },
  { fen: '4RNk1/q1Q3pp/5p2/5p2/8/8/5PP1/1K6 w - - 0 1', solutions: ['f8g6', 'f8e6'], line: ['f8g6'] },
  { fen: '2k5/p1pp2r1/1p6/1pN5/4Q3/8/PP3PPP/7K w - - 0 1', solutions: ['e4e8', 'e4a8'], line: ['e4e8'] },
  { fen: '7k/pp3ppp/5q2/8/2P3n1/8/1Rr2PPP/6KB b - - 0 1', solutions: ['f6f2', 'c2c1'], line: ['f6f2'] },
  { fen: '8/8/8/8/8/5k2/1r6/5K2 b - - 0 1', solutions: ['b2b1'], line: ['b2b1'] },
  { fen: '8/8/8/8/6n1/k7/3q4/5K2 b - - 0 1', solutions: ['d2f2'], line: ['d2f2'] },
  { fen: '8/p7/K6k/8/8/8/8/4Q1R1 w - - 0 1', solutions: ['e1h4'], line: ['e1h4'] },
  { fen: 'k7/3B4/1K6/8/8/8/4p3/7R w - - 0 1', solutions: ['h1h8'], line: ['h1h8'] },
  { fen: 'R4b2/3pk1p1/6Q1/4n3/8/8/8/4K3 w - - 0 1', solutions: ['a8e8'], line: ['a8e8'] },
  { fen: '3k4/2ppp1p1/7R/n7/8/8/5N2/6K1 w - - 0 1', solutions: ['h6h8'], line: ['h6h8'] },
  { fen: '1k3rQ1/ppp5/8/7N/8/8/7P/1K6 w - - 0 1', solutions: ['g8f8'], line: ['g8f8'] },
  { fen: '2k5/n5rp/8/8/8/7P/PPP1r3/2K5 b - - 0 1', solutions: ['g7g1'], line: ['g7g1'] },
  { fen: '2k5/8/8/4b1q1/8/R1N5/2PPP3/4K1N1 b - - 0 1', solutions: ['g5g1'], line: ['g5g1'] },
  { fen: '3B2kr/6pp/1p4N1/8/8/8/4B1P1/2K5 w - - 0 1', solutions: ['e2c4'], line: ['e2c4'] },
  { fen: '7k/pp4p1/8/8/1N6/1b5r/PP6/1K6 b - - 0 1', solutions: ['h3h1'], line: ['h3h1'] },
];

export const MATE_IN_2: MateData[] = [
  { fen: '7k/8/8/1Q4K1/8/8/8/8 w - - 0 1', solutions: ['g5g6', 'g5h6'], line: ['g5g6', 'h8g8', 'b5b8'] },
  { fen: '5k2/8/2R5/8/1K6/8/R7/8 w - - 0 1', solutions: ['a2a7', 'c6c7'], line: ['a2a7', 'f8g8', 'c6c8'] },
  { fen: '8/8/2b5/5q2/k7/8/7K/8 b - - 0 1', solutions: ['f5f3', 'f5f2'], line: ['f5f3', 'h2g1', 'f3g2'] },
  { fen: 'k7/2p5/8/8/6R1/2K5/7Q/8 w - - 0 1', solutions: ['h2b2', 'g4b4'], line: ['h2b2', 'c7c6', 'g4a4'] },
  { fen: '8/8/6q1/5r2/1P2k3/8/8/K7 b - - 0 1', solutions: ['g6g2', 'f5f2'], line: ['g6g2', 'b4b5', 'f5f1'] },
  { fen: '8/p5R1/3k4/5Q2/8/3K4/8/8 w - - 0 1', solutions: ['d3d4', 'd3c4'], line: ['d3d4', 'd6c6', 'f5c5'] },
  { fen: '1k6/1p5p/8/8/B5q1/1P6/P1Pb4/1K6 b - - 0 1', solutions: ['g4g1', 'g4d1'], line: ['g4g1', 'b1b2', 'g1c1'] },
  { fen: 'n5k1/6pp/4b3/6N1/4Q3/8/P4PPP/1K6 w - - 0 1', solutions: ['e4e6', 'e4a8'], line: ['e4e6', 'g8h8', 'e6e8'] },
  { fen: '1k1n4/pp6/5p2/8/5R2/7B/PP4PQ/1K6 w - - 0 1', solutions: ['f4d4', 'f4c4'], line: ['f4d4', 'b8a8', 'd4d8'] },
  { fen: '6k1/p5pp/4r3/3r4/8/3Q4/4pPPP/7K b - - 0 1', solutions: ['e2e1q', 'e2e1r'], line: ['e2e1q', 'd3f1', 'e1f1'] },
  { fen: '7k/pp3pp1/8/4n3/8/8/2Bq1PPP/5K1R b - - 0 1', solutions: ['e5g4', 'e5d3'], line: ['e5g4', 'c2d1', 'd2d1'] },
  { fen: '6k1/1p3ppp/8/8/5N2/3qR3/3r2PP/6KR b - - 0 1', solutions: ['d3e3', 'd3b1'], line: ['d3e3', 'g1f1', 'e3f2'] },
  { fen: '6k1/8/8/7K/1Q6/8/8/8 w - - 0 1', solutions: ['h5g6'], line: ['h5g6', 'g8h8', 'b4b8'] },
  { fen: '4k3/2b5/q7/8/8/8/8/6K1 b - - 0 1', solutions: ['a6e2'], line: ['a6e2', 'g1h1', 'e2h2'] },
  { fen: '3k4/8/8/8/1K6/8/4Q3/5R2 w - - 0 1', solutions: ['f1f7'], line: ['f1f7', 'd8c8', 'e2e8'] },
  { fen: '3r4/k7/8/8/5q2/8/8/4K3 b - - 0 1', solutions: ['f4h2'], line: ['f4h2', 'e1f1', 'd8d1'] },
];

export const MATE_IN_3: MateData[] = [
  { fen: '6k1/8/4K3/8/7N/8/8/4R3 w - - 0 1', solutions: ['h4f5', 'e6f6'], line: ['h4f5', 'g8h8', 'e6f7', 'h8h7', 'e1h1'] },
  { fen: '1q6/8/8/8/4Pk2/b7/8/6K1 b - - 0 1', solutions: ['b8b2', 'f4f3'], line: ['b8b2', 'e4e5', 'f4f3', 'e5e6', 'b2g2'] },
  { fen: '6k1/5p2/5Rp1/5r1p/8/4Q3/PB6/7K w - - 0 1', solutions: ['e3e8', 'f6g6'], line: ['e3e8', 'g8g7', 'e8f7', 'g7h8', 'f6f5'] },
  { fen: '7k/5p1p/8/2n5/P7/1P6/P1P1r2r/1K6 b - - 0 1', solutions: ['c5d3', 'e2c2'], line: ['c5d3', 'a2a3', 'e2e1', 'b1a2', 'h2c2'] },
  { fen: '1k6/1p3p1p/8/8/5r2/P3q3/3r2PP/2Q4K b - - 0 1', solutions: ['e3e2', 'e3f2'], line: ['e3e2', 'c1c7', 'b8c7', 'a3a4', 'f4f1'] },
  { fen: 'R3N2k/4bpp1/7p/1r1Q4/8/8/PP3PPP/7K w - - 0 1', solutions: ['d5f7', 'e8f6'], line: ['d5f7', 'b5g5', 'e8f6', 'e7f8', 'f7f8'] },
  { fen: '8/6q1/7k/8/8/8/1n6/7K b - - 0 1', solutions: ['b2d3'], line: ['b2d3', 'h1h2', 'd3f4', 'h2h1', 'g7g2'] },
  { fen: 'k7/8/8/8/3N4/5K2/8/4Q3 w - - 0 1', solutions: ['e1e7'], line: ['e1e7', 'a8b8', 'd4b5', 'b8c8', 'e7c7'] },
  { fen: '8/4Q3/7k/8/1B6/8/8/6K1 w - - 0 1', solutions: ['e7f6'], line: ['e7f6', 'h6h7', 'b4f8', 'h7g8', 'f6g7'] },
  { fen: '8/3B2k1/8/8/7K/8/4Q3/8 w - - 0 1', solutions: ['e2e7'], line: ['e2e7', 'g7g8', 'd7f5', 'g8h8', 'e7h7'] },
  { fen: '4k3/7K/7N/8/8/8/6Q1/8 w - - 0 1', solutions: ['g2b7'], line: ['g2b7', 'e8d8', 'h6f5', 'd8e8', 'b7e7'] },
  { fen: '5b2/8/8/8/k7/3r4/8/1K6 b - - 0 1', solutions: ['a4b3'], line: ['a4b3', 'b1c1', 'f8g7', 'c1b1', 'd3d1'] },
];
