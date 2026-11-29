/**
 * Podrick's poses, and what to show when a pose's artwork has not been delivered yet. Pure (no DOM, no Preact).
 * Art lives at public/art/podrick/<pose>.png. A missing file walks the stand-in chain; when no file in the chain
 * exists, the drawn SVG Podrick is used, which knows only the original eight poses (SVG_POSE maps the rest).
 */
export const ORIGINAL_POSES = ['idle', 'wave', 'point', 'think', 'cheer', 'oops', 'bow', 'sleep'] as const;
export const NEW_POSES = [
  'tea', 'read', 'magnify', 'deal', 'dice', 'trophy', 'clap', 'sigh', 'weep', 'umbrella', 'candle', 'peek', 'party', 'teach', 'chess', 'pencil', 'condescending', 'radio',
] as const;
export type OriginalPose = (typeof ORIGINAL_POSES)[number];
export type PodrickPose = OriginalPose | (typeof NEW_POSES)[number];
export const PODRICK_POSES: PodrickPose[] = [...ORIGINAL_POSES, ...NEW_POSES];

/** If a pose's own art is missing, borrow the next pose in line (closest in spirit), and so on. */
export const ART_STANDIN: Partial<Record<PodrickPose, PodrickPose[]>> = {
  wave: ['point'],
  bow: ['point'],
  think: ['idle'],
  cheer: ['point'],
  oops: ['idle'],
  sleep: ['idle'],
  tea: ['idle'],
  read: ['teach', 'think'],
  magnify: ['think'],
  deal: ['point'],
  dice: ['deal', 'point'],
  trophy: ['cheer'],
  clap: ['cheer'],
  sigh: ['idle'],
  weep: ['sigh', 'oops'],
  umbrella: ['sigh'],
  candle: ['sleep'],
  peek: ['think'],
  party: ['clap', 'cheer'],
  teach: ['point'],
  chess: ['think'],
  pencil: ['think'],
  condescending: ['idle'],
  radio: ['idle'],
};

/** Which drawn pose stands in for each pose (the SVG only knows the original eight). */
export const SVG_POSE: Record<PodrickPose, OriginalPose> = {
  idle: 'idle', wave: 'wave', point: 'point', think: 'think', cheer: 'cheer', oops: 'oops', bow: 'bow', sleep: 'sleep',
  tea: 'idle', read: 'think', magnify: 'think', deal: 'point', dice: 'point', trophy: 'cheer', clap: 'cheer', sigh: 'idle',
  weep: 'oops', umbrella: 'idle', candle: 'idle', peek: 'think', party: 'cheer', teach: 'point', chess: 'think', pencil: 'think', condescending: 'idle', radio: 'idle',
};

const isOriginal = (p: PodrickPose): p is OriginalPose => (ORIGINAL_POSES as readonly string[]).includes(p);

/**
 * The art files to try for a pose, in order: the pose itself, its stand-ins (depth first), and idle last of all.
 * Never repeats a pose and always ends at an original pose, so it always terminates.
 */
export function standinChain(pose: PodrickPose): PodrickPose[] {
  const out: PodrickPose[] = [];
  const visit = (p: PodrickPose) => {
    if (out.includes(p) || (p === 'idle' && out.length)) return;
    out.push(p);
    for (const q of ART_STANDIN[p] ?? []) visit(q);
  };
  visit(pose);
  if (!out.includes('idle')) out.push('idle');
  return out;
}

export function podrickArtPath(pose: PodrickPose): string {
  return `art/podrick/${pose}.png`;
}

export { isOriginal };
