/**
 * King and pawn v king positions, chosen offline from the exact table in kpk.ts: 'opp' White wins with exactly
 * one winning first move; 'hold' and 'square' Black draws with one or two drawing moves. data.test.ts re-checks.
 */
export const KPK_DATA: Record<'opp' | 'hold' | 'square', string[]> = {
  opp: [
    '8/8/8/3K4/8/3kP3/8/8 w - - 0 1',
    '8/8/3K4/8/kP6/8/8/8 w - - 0 1',
    '8/K7/8/2Pk4/8/8/8/8 w - - 0 1',
    '8/8/8/3kP3/6K1/8/8/8 w - - 0 1',
    '8/8/8/3k4/8/K1P5/8/8 w - - 0 1',
    '8/8/8/4k3/8/6K1/5P2/8 w - - 0 1',
    '8/8/5k2/8/8/3KP3/8/8 w - - 0 1',
    '8/8/7k/8/8/5P1K/8/8 w - - 0 1',
    '8/8/8/2k5/8/8/2KP4/8 w - - 0 1',
    '8/8/8/7k/8/8/5P1K/8 w - - 0 1',
  ],
  hold: [
    '1K6/8/1P6/2k5/8/8/8/8 b - - 0 1',
    '1k6/8/8/1K1P4/8/8/8/8 b - - 0 1',
    '8/8/8/4k3/8/2PK4/8/8 b - - 0 1',
    '8/8/8/1P1K4/k7/8/8/8 b - - 0 1',
    '6k1/8/8/3K1P2/8/8/8/8 b - - 0 1',
    '8/8/8/8/3P2k1/8/3K4/8 b - - 0 1',
    '8/8/1K6/8/2Pk4/8/8/8 b - - 0 1',
    '8/2k5/5P2/8/3K4/8/8/8 b - - 0 1',
  ],
  square: [
    '3K4/8/8/8/8/5k2/1P6/8 b - - 0 1',
    '8/8/1k2P3/8/8/8/8/1K6 b - - 0 1',
    'K7/8/8/8/8/8/3P2k1/8 b - - 0 1',
    '8/1K6/8/8/8/k7/3P4/8 b - - 0 1',
    '1K6/8/8/8/8/8/k4P2/8 b - - 0 1',
    '1K6/8/8/8/3P2k1/8/8/8 b - - 0 1',
    '1K6/8/8/7k/8/3P4/8/8 b - - 0 1',
    '4K3/8/6k1/8/3P4/8/8/8 b - - 0 1',
  ],
};
