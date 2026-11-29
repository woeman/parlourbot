/**
 * Podrick's moods: the home greeting reacts to the hour, the day of the week, imaginary weather
 * (no network: it is always roughly raining), a losing streak and a long absence.
 * Pure: give it the facts, it gives you a line. Stable for a given hour so it doesn't flicker.
 */
import { load, save } from '@/core/storage';
import { hashString, mulberry32, pick, todayKey } from '@/core/rng';
import type { PodrickPose } from './Podrick';

export type TimeBand = 'small-hours' | 'dawn' | 'morning' | 'afternoon' | 'evening' | 'late';

export function timeBand(hour: number): TimeBand {
  if (hour < 5) return 'small-hours';
  if (hour < 8) return 'dawn';
  if (hour < 12) return 'morning';
  if (hour < 18) return 'afternoon';
  if (hour < 22) return 'evening';
  return 'late';
}

export const GREETS: Record<TimeBand, string> = {
  'small-hours': 'Good grief',
  dawn: 'Good morning, technically',
  morning: 'Good morning',
  afternoon: 'Good afternoon',
  evening: 'Good evening',
  late: 'Good evening',
};

export const TIME_LINES: Record<TimeBand, string[]> = {
  'small-hours': [
    'It is the small hours. Go to bed.',
    'Even the ghosts have gone to bed. Take the hint.',
    'At this hour only owls and regret are awake.',
    'The clock says three. The clock is disappointed.',
  ],
  dawn: [
    'Dawn. Grey, damp and early. My favourite three things.',
    'The sun is up. Reluctantly. I know the feeling.',
    'Up before the milk. Commendable. Alarming.',
    'The birds are singing. Not me. I have standards.',
  ],
  morning: [
    'I have lit the lamp and lowered my expectations.',
    'The tea is cold. The games are not.',
    'A fresh morning. Already going stale.',
    'The post brought only bills. Perhaps a game instead.',
  ],
  afternoon: [
    'The portrait disapproves of you. Ignore him.',
    'The afternoon drags on. Like a dull uncle.',
    'Elevenses has been and gone. So has hope.',
    'Another afternoon, much like the last.',
  ],
  evening: [
    'The lamps are lit. The shadows are winning.',
    'Evening. The house creaks like an old knee.',
    'Supper was soup. It is always soup.',
    'The fire is lit. It is doing its best. As am I.',
  ],
  late: [
    'Go to bed.',
    'It is very late. Sensible people are asleep.',
    'One more game, you say. They all say that.',
    'The candle is a stub. Much like my patience.',
  ],
};

/** Sunday = 0 */
export const DAY_LINES: Record<number, string[]> = {
  0: ['Sunday. The bells are ringing. For someone else.', 'Sunday. A day of rest. You have chosen games.'],
  1: ['Monday. Need I say more.', 'Monday again. They keep making them.'],
  2: ['Tuesday. Nothing has ever happened on a Tuesday.', 'Tuesday. Monday, but with less excuse.'],
  3: ['Wednesday. Halfway through. Through what, nobody knows.', 'Wednesday. The week has a hump. So do I.'],
  4: ['Thursday. Nearly Friday. Do not get excited.', 'Thursday. Friday’s dreary understudy.'],
  5: ['Friday. The weekend looms, damply.', 'Friday. Merriment is scheduled. I shall not attend.'],
  6: ['Saturday. Errands avoided. Games chosen. Wise.', 'Saturday. The neighbours are mowing. In the rain.'],
};

export const WEATHER_LINES = [
  'It is raining. It is always raining.',
  'A fog has come in. It may stay for the century.',
  'Drizzle, falling sideways. The fancy kind.',
  'The wind is trying the windows. Like a burglar.',
  'Sleet. Neither one thing nor the other. Like Tuesday.',
  'Thunder in the distance. Or the boiler.',
  'A brief glimpse of sun. Gone now. Do not mourn.',
  'Hail on the glass. The sky is throwing gravel.',
  'Damp. Not raining. Just damp. Everywhere.',
  'The gutters are overflowing with enthusiasm. Unlike me.',
];

export const LOSING_LINES = [
  'A few losses lately. The cards are cruel. So is life.',
  'Losing streak noted. I have not told anyone. Yet.',
  'Defeat builds character. You must have plenty by now.',
  'Chin up. It can only get worse. Then better. Possibly.',
  'Losing is just winning, delayed. Indefinitely.',
];

export const ABSENCE_LINES = [
  'You’re back. The cards didn’t miss you.',
  'Ah. You returned. The dust had settled nicely.',
  'Back so soon? It has only been ages.',
  'Welcome back. Nothing changed. Nothing ever does.',
  'You were away. The portrait asked after you. Rudely.',
];

export const LONG_ABSENCE_LINES = [
  'You’ve been gone weeks. I kept your chair. It got damp.',
  'Weeks away. I assumed the worst. Pleasantly mistaken.',
  'A long absence. The pieces forgot your face.',
];

export const FIRST_VISIT_LINES = [
  'Welcome to the house. Mind the stairs. And the ghosts.',
  'A new face. How unsettling. Do come in.',
];

export interface MoodInput {
  now?: Date;
  name?: string;
  /** losses in a row at the end of the log */
  losingRun?: number;
  /** days since this profile last visited; null = first visit */
  daysAway?: number | null;
}

export interface Mood {
  greet: string;
  line: string;
  pose: PodrickPose;
  /** which rule chose the line (for tests and debugging) */
  reason: 'absence' | 'long-absence' | 'first' | 'losing' | 'late' | 'small-hours' | 'dawn' | 'day' | 'weather' | 'time';
}

/** Today's (imaginary) weather, the same all day for everyone. */
export function weatherLine(dateKey = todayKey()): string {
  return WEATHER_LINES[hashString('weather:' + dateKey) % WEATHER_LINES.length];
}

export function mood(input: MoodInput = {}): Mood {
  const now = input.now ?? new Date();
  const hour = now.getHours();
  const band = timeBand(hour);
  const rng = mulberry32(hashString(`${todayKey(now)}:${hour}:${input.name ?? ''}`));
  const greet = GREETS[band];
  const away = input.daysAway;
  if (away === null) return { greet, line: pick(FIRST_VISIT_LINES, rng), pose: 'bow', reason: 'first' };
  if (away != null && away >= 14) return { greet, line: pick(LONG_ABSENCE_LINES, rng), pose: 'wave', reason: 'long-absence' };
  if (away != null && away >= 4) return { greet, line: pick(ABSENCE_LINES, rng), pose: 'wave', reason: 'absence' };
  if ((input.losingRun ?? 0) >= 3) return { greet, line: pick(LOSING_LINES, rng), pose: (input.losingRun ?? 0) >= 5 ? 'weep' : 'sigh', reason: 'losing' };
  if (band === 'late') return { greet, line: hour >= 23 || rng() < 0.4 ? 'Go to bed.' : pick(TIME_LINES.late, rng), pose: 'candle', reason: 'late' };
  if (band === 'small-hours') return { greet, line: pick(TIME_LINES['small-hours'], rng), pose: 'candle', reason: 'small-hours' };
  if (band === 'dawn') return { greet, line: pick(TIME_LINES.dawn, rng), pose: 'tea', reason: 'dawn' };
  const r = rng();
  if (r < 0.3) return { greet, line: pick(DAY_LINES[now.getDay()], rng), pose: 'bow', reason: 'day' };
  if (r < 0.6) return { greet, line: weatherLine(todayKey(now)), pose: 'idle', reason: 'weather' };
  return { greet, line: pick(TIME_LINES[band], rng), pose: 'bow', reason: 'time' };
}

/** Every line Podrick might say here (for tests: count and length). */
export function allMoodLines(): string[] {
  return [
    ...Object.values(TIME_LINES).flat(), ...Object.values(DAY_LINES).flat(), ...WEATHER_LINES,
    ...LOSING_LINES, ...ABSENCE_LINES, ...LONG_ABSENCE_LINES, ...FIRST_VISIT_LINES,
  ];
}

// ---- visit tracking ----
const VISITS = 'visits';
/**
 * Days since this profile's previous visit (null for the first), then marks now as a visit.
 * The answer is cached per page load so re-renders don't reset it.
 */
const cache = new Map<string, number | null>();
export function daysAwayAndMark(profileId: string, fallbackLast?: number, now = Date.now()): number | null {
  if (cache.has(profileId)) return cache.get(profileId)!;
  const v = load<Record<string, number>>(VISITS, {});
  const prev = v[profileId] ?? (fallbackLast || undefined);
  const days = prev == null ? null : Math.floor((now - prev) / 864e5);
  cache.set(profileId, days);
  save(VISITS, { ...v, [profileId]: now });
  return days;
}
