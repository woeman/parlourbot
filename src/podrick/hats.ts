/**
 * Podrick's hats, drawn in the house pen-and-ink manner. Pure strings, so the same drawing goes on the drawn
 * Podrick (inline SVG) and is composited onto the painted PNG poses (see dress.ts).
 *
 * Coordinates: the brim's centre sits at (0, 0), the head is 100 units wide, and up is negative y.
 * Every id is prefixed with `uid` so several Podricks on one page never share a pattern.
 */
export type HatId = 'tophat' | 'bowler' | 'nightcap' | 'deerstalker' | 'souwester' | 'crown' | 'witch' | 'party' | 'boater';

export interface HatOpts {
  /** band or ribbon colour */
  band?: string;
  /** main colour (felt, straw, paper) */
  fill?: string;
  /** trailing mourning crape on a top hat */
  weeper?: boolean;
  /** a flower tucked in the band */
  flower?: string;
}

export const INK = '#2b2320';
const ink = `stroke="${INK}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"`;
const line = `stroke="${INK}" stroke-width="1.2" stroke-linecap="round"`;
/** a fine unfilled pen line */
const thin = `${line} fill="none"`;

/** Hats lean a little, as if put on in a hurry by someone who has given up. Degrees, around the brim centre. */
export const HAT_TILT: Record<HatId, number> = {
  tophat: -5, bowler: -4, nightcap: 3, deerstalker: -3, souwester: 4, crown: -9, witch: -4, party: 11, boater: -6,
};

/** Fine diagonal hatching for shade, clipped to a shape. */
function hatch(uid: string, name: string, clip: string, angle = 40, gap = 3.2, opacity = 0.35): string {
  const id = `${uid}-${name}`;
  return (
    `<defs><pattern id="${id}-p" width="${gap}" height="${gap}" patternUnits="userSpaceOnUse" patternTransform="rotate(${angle})">` +
    `<path d="M0 0 V${gap}" stroke="${INK}" stroke-width="0.9"/></pattern>` +
    `<clipPath id="${id}-c"><path d="${clip}"/></clipPath></defs>` +
    `<rect x="-90" y="-130" width="180" height="170" fill="url(#${id}-p)" opacity="${opacity}" clip-path="url(#${id}-c)"/>`
  );
}

function flowerAt(x: number, y: number, colour: string): string {
  let petals = '';
  for (let i = 0; i < 5; i++) {
    const a = (i * 72 * Math.PI) / 180;
    petals += `<ellipse cx="${(x + Math.cos(a) * 5).toFixed(1)}" cy="${(y + Math.sin(a) * 5).toFixed(1)}" rx="4.6" ry="3.4" transform="rotate(${i * 72} ${(x + Math.cos(a) * 5).toFixed(1)} ${(y + Math.sin(a) * 5).toFixed(1)})" fill="${colour}" ${line}/>`;
  }
  // a drooping leaf, because nothing in this house stands up straight
  return `<path d="M${x + 2} ${y + 3} q8 6 6 15 q-8 -4 -6 -15z" fill="#5f6b45" ${line}/>${petals}<circle cx="${x}" cy="${y}" r="2.6" fill="#c8a24a" ${line}/>`;
}

const DRAW: Record<HatId, (uid: string, o: HatOpts) => string> = {
  tophat(uid, o) {
    const crown = 'M-31 -6 L-35 -80 Q0 -88 35 -80 L31 -6 Z';
    const felt = o.fill ?? '#2f2a2b';
    const band = o.band ?? '#4a3236';
    const weeper = o.weeper
      ? `<path d="M26 -16 Q52 -16 60 8 Q64 22 70 40 L62 44 Q58 30 54 22 Q48 6 28 -6 Z" fill="#1f1b1c" ${ink}/>` +
        `<path d="M58 18 q4 10 8 18 M52 10 q5 9 6 22" ${thin} opacity="0.6"/>`
      : '';
    return (
      weeper +
      `<path d="${crown}" fill="${felt}" ${ink}/>` +
      hatch(uid, 'th', crown, 40, 3, 0.45) +
      `<path d="M-22 -74 Q-24 -40 -21 -12" stroke="#8a8488" stroke-width="3" fill="none" opacity="0.45" stroke-linecap="round"/>` +
      `<ellipse cx="0" cy="-81" rx="35" ry="6" fill="${felt}" ${ink}/>` +
      `<path d="M-32 -22 Q0 -28 32 -22 L31 -7 Q0 -12 -31 -7 Z" fill="${band}" ${ink}/>` +
      `<path d="M-54 2 Q-52 -10 -36 -7 Q0 -13 36 -7 Q52 -10 54 2 Q0 14 -54 2 Z" fill="${felt}" ${ink}/>` +
      `<path d="M-40 3 Q0 10 40 3" ${thin} opacity="0.5"/>`
    );
  },
  bowler(uid, o) {
    const dome = 'M-34 -4 C-37 -56 37 -56 34 -4 Z';
    const felt = o.fill ?? '#4a3a2e';
    return (
      `<path d="${dome}" fill="${felt}" ${ink}/>` +
      hatch(uid, 'bw', dome, 35, 3, 0.4) +
      `<path d="M-20 -38 Q-12 -46 0 -46" stroke="#a7988a" stroke-width="3" fill="none" opacity="0.5" stroke-linecap="round"/>` +
      `<path d="M-34 -16 Q0 -22 34 -16 L34 -5 Q0 -10 -34 -5 Z" fill="${o.band ?? '#2b2320'}" ${ink}/>` +
      `<path d="M-48 1 Q-48 -9 -34 -6 Q0 -11 34 -6 Q48 -9 48 1 Q0 11 -48 1 Z" fill="${felt}" ${ink}/>`
    );
  },
  nightcap(uid, o) {
    const cone = 'M-36 -4 Q-34 -52 6 -70 Q46 -84 72 -46 Q60 -56 46 -52 Q22 -44 36 -6 Z';
    const main = o.fill ?? '#c9bfa8';
    const stripe = o.band ?? '#5a6a86';
    return (
      `<path d="${cone}" fill="${main}" ${ink}/>` +
      `<defs><clipPath id="${uid}-nc"><path d="${cone}"/></clipPath></defs>` +
      `<g clip-path="url(#${uid}-nc)" fill="${stripe}" opacity="0.85">` +
      [-40, -18, 4, 26, 48].map((x) => `<path d="M${x} 10 L${x + 12} 10 L${x + 52} -90 L${x + 40} -90 Z"/>`).join('') +
      `</g>` +
      hatch(uid, 'nc', cone, -30, 3.4, 0.25) +
      `<path d="M-40 -2 Q0 -14 40 -2 Q43 6 38 9 Q0 -3 -38 9 Q-43 6 -40 -2 Z" fill="${main}" ${ink}/>` +
      `<circle cx="72" cy="-43" r="7.5" fill="${main}" ${ink}/>` +
      `<path d="M68 -38 l-2 10 M72 -36 l0 11 M76 -38 l2 10" ${thin}/>`
    );
  },
  deerstalker(uid, o) {
    const dome = 'M-35 -2 C-38 -50 38 -50 35 -2 Z';
    const tweed = o.fill ?? '#8a7350';
    return (
      `<path d="M-33 -4 Q-56 -4 -62 6 Q-44 8 -30 3 Z" fill="${tweed}" ${ink}/>` +
      `<path d="M33 -4 Q56 -4 62 6 Q44 8 30 3 Z" fill="${tweed}" ${ink}/>` +
      `<path d="${dome}" fill="${tweed}" ${ink}/>` +
      `<defs><clipPath id="${uid}-ds"><path d="${dome}"/></clipPath></defs>` +
      `<g clip-path="url(#${uid}-ds)" stroke="${o.band ?? '#4c3b2a'}" stroke-width="1.4" opacity="0.7">` +
      [-30, -18, -6, 6, 18, 30].map((x) => `<path d="M${x} 0 V-50"/>`).join('') +
      [-8, -18, -28, -38].map((y) => `<path d="M-40 ${y} H40"/>`).join('') +
      `</g>` +
      hatch(uid, 'ds', dome, 40, 3.4, 0.25) +
      // the ear flaps, tied up on top in a bow that has seen better shoots
      `<path d="M-6 -42 q-10 -8 -14 0 q4 6 14 0 z M6 -42 q10 -8 14 0 q-4 6 -14 0 z" fill="${o.band ?? '#4c3b2a'}" ${ink}/>` +
      `<circle cx="0" cy="-42" r="3" fill="${o.band ?? '#4c3b2a'}" ${ink}/>` +
      `<path d="M0 -46 V-2" ${thin} opacity="0.6"/>`
    );
  },
  souwester(uid, o) {
    const dome = 'M-31 -5 C-34 -44 32 -44 31 -5 Z';
    const oil = o.fill ?? '#c4a03e';
    return (
      `<path d="M-50 1 Q-42 -9 0 -7 Q42 -9 62 4 Q70 16 62 24 Q42 8 0 6 Q-40 8 -50 1 Z" fill="${oil}" ${ink}/>` +
      `<path d="${dome}" fill="${oil}" ${ink}/>` +
      hatch(uid, 'sw', dome, 35, 3.4, 0.3) +
      `<path d="M-16 -30 Q-6 -38 6 -37" stroke="#efe2b4" stroke-width="3" fill="none" opacity="0.7" stroke-linecap="round"/>` +
      `<path d="M-30 -10 Q0 -15 30 -10" ${thin}/>` +
      // rain, collecting, as it does
      `<path d="M58 28 q3 6 0 8 q-3 -2 0 -8 z M44 18 q3 6 0 8 q-3 -2 0 -8 z" fill="#9db4bf" ${line}/>`
    );
  },
  crown(uid, o) {
    const paper = 'M-38 0 L-40 -32 L-27 -17 L-15 -38 L-3 -19 L9 -40 L21 -19 L33 -36 L39 0 Q0 6 -38 0 Z';
    return (
      `<path d="${paper}" fill="${o.fill ?? '#d4bb5c'}" ${ink}/>` +
      hatch(uid, 'cr', paper, -35, 3.6, 0.2) +
      // creases: it came out of a cracker, and it shows
      `<path d="M-24 -4 L-20 -22 M-2 -3 L-4 -18 M18 -3 L22 -20 M-34 -10 L30 -12" ${thin} opacity="0.45"/>`
    );
  },
  witch(uid, o) {
    const cone = 'M-28 -6 Q-14 -52 4 -86 Q14 -102 36 -96 Q16 -88 16 -68 Q20 -32 28 -6 Z';
    const felt = o.fill ?? '#2a2627';
    return (
      `<path d="M-56 2 Q-50 -10 -30 -7 Q0 -12 30 -7 Q50 -10 56 2 Q0 14 -56 2 Z" fill="${felt}" ${ink}/>` +
      `<path d="${cone}" fill="${felt}" ${ink}/>` +
      hatch(uid, 'wt', cone, 40, 3, 0.45) +
      `<path d="M-27 -20 Q0 -26 27 -20 L28 -7 Q0 -12 -28 -7 Z" fill="${o.band ?? '#7a4a22'}" ${ink}/>` +
      `<rect x="-7" y="-22" width="13" height="13" fill="none" stroke="#b39550" stroke-width="2.6"/>`
    );
  },
  party(uid, o) {
    const cone = 'M-25 -2 L3 -74 L27 -2 Q0 4 -25 -2 Z';
    return (
      `<path d="${cone}" fill="${o.fill ?? '#d8cba8'}" ${ink}/>` +
      `<defs><clipPath id="${uid}-pt"><path d="${cone}"/></clipPath></defs>` +
      `<g clip-path="url(#${uid}-pt)" fill="${o.band ?? '#7a5a8a'}" opacity="0.85">` +
      [-14, -34, -54].map((y) => `<path d="M-40 ${y} L40 ${y - 14} L40 ${y - 6} L-40 ${y + 8} Z"/>`).join('') +
      `</g>` +
      `<circle cx="3" cy="-77" r="7" fill="#b9a14e" ${ink}/>` +
      `<path d="M-1 -82 l8 9 M8 -82 l-9 9" ${thin} opacity="0.6"/>`
    );
  },
  boater(uid, o) {
    const crown = 'M-32 -5 L-30 -28 Q0 -34 30 -28 L32 -5 Z';
    const straw = o.fill ?? '#cdb27a';
    return (
      `<ellipse cx="0" cy="0" rx="56" ry="10" fill="${straw}" ${ink}/>` +
      hatch(uid, 'bb', 'M-56 0 A56 10 0 1 0 56 0 A56 10 0 1 0 -56 0 Z', 70, 3.2, 0.3) +
      `<path d="${crown}" fill="${straw}" ${ink}/>` +
      hatch(uid, 'bc', crown, 70, 3.2, 0.3) +
      `<ellipse cx="0" cy="-29" rx="30" ry="5" fill="${straw}" ${ink}/>` +
      `<path d="M-31 -16 Q0 -21 31 -16 L32 -6 Q0 -11 -32 -6 Z" fill="${o.band ?? '#3c4a5c'}" ${ink}/>` +
      (o.flower ? flowerAt(-24, -12, o.flower) : '')
    );
  },
};

/** The hat's inner SVG markup, in hat units (see top). */
export function hatSvg(hat: HatId, uid: string, opts: HatOpts = {}): string {
  return `<g transform="rotate(${HAT_TILT[hat]})">${DRAW[hat](uid, opts)}</g>`;
}

/** How far each hat rises above its brim, in hat units, with a little allowance for its tilt. */
export const HAT_TOP: Record<HatId, number> = {
  tophat: 92, bowler: 50, nightcap: 88, deerstalker: 52, souwester: 44, crown: 46, witch: 106, party: 88, boater: 38,
};

/** Room around the brim centre that every hat fits inside, in hat units. */
export const HAT_BOX = { x: -90, y: -120, w: 180, h: 170 };

/** A standalone SVG document of the hat, for drawing onto a canvas. */
export function hatDocument(hat: HatId, opts: HatOpts = {}, uid = 'hat'): string {
  const b = HAT_BOX;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${b.x} ${b.y} ${b.w} ${b.h}" width="${b.w * 4}" height="${b.h * 4}">${hatSvg(hat, uid, opts)}</svg>`;
}
