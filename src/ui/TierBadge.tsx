import './tiers.css';
import { ArtSlot } from './art/Art';
import { tierAt, type TierInfo } from '@/core/tiers';

/** Optional art for each tier badge: public/art/ranks/tier-1.png (Scullery Hand) to tier-7.png (Grand Pigeon). */
export const tierArtPath = (tier: number) => `art/ranks/tier-${tierAt(tier).index + 1}.png`;

const BRASS = { rim: '#5a4a26', face: '#b39a5e', hi: '#e2cf98', dark: '#3e3218' };
const SHIELD = 'M10 8H38V24C38 34 31 40 24 44C17 40 10 34 10 24Z';
const SHIELD_IN = 'M13.5 11H34.5V24C34.5 32 29 36.8 24 40C19 36.8 13.5 32 13.5 24Z';
const CROWN = 'M17.5 15.5L18.6 9.5 21.5 12.6 24 8 26.5 12.6 29.4 9.5 30.5 15.5Z';
const WAX = 'M24 2C30 3 33 1 37 5C41 9 45 10 45 16C46 21 47 25 45 30C44 36 45 40 40 43C35 46 30 46 24 46C18 47 13 45 9 42C4 39 3 35 3 29C2 23 1 18 4 13C7 8 11 4 17 3C20 2 22 2 24 2Z';

function star(cx: number, cy: number, n: number, r1: number, r2: number): string {
  const pts: string[] = [];
  for (let i = 0; i < n * 2; i++) {
    const a = (Math.PI * i) / n - Math.PI / 2;
    const r = i % 2 ? r2 : r1;
    pts.push(`${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`);
  }
  return `M${pts.join('L')}Z`;
}

function Key({ x = 24, y = 13, rot = 0, fill = BRASS.hi, stroke = BRASS.dark }: { x?: number; y?: number; rot?: number; fill?: string; stroke?: string }) {
  return (
    <g transform={`rotate(${rot} 24 26) translate(${x - 24} ${y - 13})`} fill="none" stroke={fill} stroke-width="2.4" stroke-linecap="round">
      <circle cx="24" cy="13" r="3.6" stroke={stroke} stroke-width="4.2" />
      <circle cx="24" cy="13" r="3.6" />
      <path d="M24 17V36M24 31.5H28M24 35H27" stroke={stroke} stroke-width="4.2" />
      <path d="M24 17V36M24 31.5H28M24 35H27" />
    </g>
  );
}

/** The drawn badges, lowest to highest: tin, brass, brass shield, enamel shields, rosette, wax seal. */
function Drawn({ tier }: { tier: number }) {
  switch (tier) {
    case 0: // Scullery Hand: a dented tin roundel with a wooden spoon
      return (
        <>
          <circle cx="24" cy="25" r="19" fill="#8b867b" stroke="#4d4840" stroke-width="2" />
          <circle cx="24" cy="25" r="15" fill="none" stroke="#615b51" stroke-width="1" stroke-dasharray="1.6 1.6" />
          <path d="M11 17q4-8 12-9" stroke="#bdb7a9" stroke-width="1.4" fill="none" stroke-linecap="round" opacity="0.7" />
          <ellipse cx="24" cy="17" rx="4.2" ry="5.6" fill="#7a5a3a" stroke="#3e2c1c" stroke-width="1.2" />
          <path d="M24 22.5V36" stroke="#3e2c1c" stroke-width="4" stroke-linecap="round" />
          <path d="M24 22.5V36" stroke="#7a5a3a" stroke-width="2.2" stroke-linecap="round" />
        </>
      );
    case 1: // Footman: a livery button, one chevron
      return (
        <>
          <circle cx="24" cy="25" r="19" fill={BRASS.face} stroke={BRASS.rim} stroke-width="2.2" />
          <circle cx="24" cy="25" r="14.5" fill="none" stroke={BRASS.rim} stroke-width="1.2" />
          <circle cx="24" cy="25" r="16.8" fill="none" stroke={BRASS.hi} stroke-width="0.8" stroke-dasharray="0.8 2" />
          <path d="M16 30L24 22.5 32 30" fill="none" stroke={BRASS.dark} stroke-width="3.4" stroke-linejoin="round" stroke-linecap="round" />
          <circle cx="24" cy="15.5" r="1.8" fill={BRASS.dark} />
          <path d="M12 18q4-9 13-10" stroke={BRASS.hi} stroke-width="1.6" fill="none" stroke-linecap="round" opacity="0.8" />
        </>
      );
    case 2: // Under-Butler: a brass shield, two chevrons
      return (
        <>
          <path d={SHIELD} fill={BRASS.face} stroke={BRASS.rim} stroke-width="2.2" stroke-linejoin="round" />
          <path d={SHIELD_IN} fill="none" stroke={BRASS.rim} stroke-width="1" />
          <path d="M16 23L24 17 32 23M16 31L24 25 32 31" fill="none" stroke={BRASS.dark} stroke-width="3.2" stroke-linejoin="round" stroke-linecap="round" />
          <path d="M13 12h9" stroke={BRASS.hi} stroke-width="1.6" stroke-linecap="round" opacity="0.8" />
        </>
      );
    case 3: // Butler: ink-blue enamel in brass, one key
      return (
        <>
          <path d={SHIELD} fill={BRASS.face} stroke={BRASS.rim} stroke-width="2.2" stroke-linejoin="round" />
          <path d={SHIELD_IN} fill="#2c3550" stroke={BRASS.dark} stroke-width="1" />
          <path d="M15 13h7" stroke="#5c6a92" stroke-width="1.4" stroke-linecap="round" />
          <Key y={14} />
        </>
      );
    case 4: // Head Butler: claret enamel, crossed keys
      return (
        <>
          <path d={SHIELD} fill={BRASS.face} stroke={BRASS.rim} stroke-width="2.2" stroke-linejoin="round" />
          <path d={SHIELD_IN} fill="#5e2630" stroke={BRASS.dark} stroke-width="1" />
          <path d="M15 13h7" stroke="#94505c" stroke-width="1.4" stroke-linecap="round" />
          <Key y={13} rot={-32} />
          <Key y={13} rot={32} />
        </>
      );
    case 5: // Majordomo: a brass rosette, bottle-green enamel, a crown
      return (
        <>
          <path d={star(24, 25, 12, 21, 16.5)} fill={BRASS.face} stroke={BRASS.rim} stroke-width="1.6" stroke-linejoin="round" />
          <circle cx="24" cy="25" r="12.5" fill="#2f5446" stroke={BRASS.dark} stroke-width="1.4" />
          <circle cx="24" cy="25" r="10.4" fill="none" stroke={BRASS.hi} stroke-width="0.8" stroke-dasharray="1 1.6" />
          <g transform="translate(0 9)">
            <path d={CROWN} fill={BRASS.hi} stroke={BRASS.dark} stroke-width="1" stroke-linejoin="round" />
            <path d="M17.5 17.5H30.5" stroke={BRASS.hi} stroke-width="2" />
          </g>
        </>
      );
    default: // Grand Pigeon of the House: a wax seal, a crowned pigeon, ribbons
      return (
        <>
          <path d="M17 37L12 47 17 44.5 19.5 48 23 39M31 37L36 47 31 44.5 28.5 48 25 39" fill="#2c3550" stroke="#1a2036" stroke-width="1" stroke-linejoin="round" />
          <path d={WAX} transform="translate(2.4 2.4) scale(0.9)" fill="#6a2430" stroke="#3a1218" stroke-width="1.2" />
          <circle cx="24" cy="24" r="14.5" fill="#7d2d3a" stroke={BRASS.face} stroke-width="1.6" />
          <circle cx="24" cy="24" r="12.4" fill="none" stroke="#a5505e" stroke-width="0.8" stroke-dasharray="1.4 1.4" />
          <path d="M14.5 29.5C14.5 25 18 22.5 23 23.2 23.6 19.6 26.2 17.8 29 18.4 30.8 18.8 31.8 20 32.6 21L35 21.6 32.3 22.6C32.2 25 31.2 27 29.6 28.6 27.4 31 23 32.2 19 31.4L13 33.6Z" fill={BRASS.hi} stroke="#4a1a22" stroke-width="0.9" stroke-linejoin="round" />
          <circle cx="29.3" cy="20.6" r="0.9" fill="#4a1a22" />
          <path d="M19 27.4q4 1.6 7.6-.8" stroke="#8a6a2e" stroke-width="0.9" fill="none" />
          <g transform="translate(5.2 4.6) scale(0.62)">
            <path d={CROWN} fill={BRASS.hi} stroke="#4a1a22" stroke-width="1.4" stroke-linejoin="round" />
          </g>
          <path d="M11 14q5-7 13-8" stroke="#b86a76" stroke-width="1.4" fill="none" stroke-linecap="round" opacity="0.6" />
        </>
      );
  }
}

/** A tier badge: art/ranks/tier-N.png when supplied, else the drawn badge. */
export function TierBadge({ tier, size = 32, label, class: cls = '' }: { tier: number; size?: number; label?: string | false; class?: string }) {
  const t = tierAt(tier);
  const px = `${size}px`;
  const name = label === false ? undefined : label ?? t.name;
  return (
    <span class={`tier-badge tier-badge--${t.id} ${cls}`} style={{ width: px, height: px }}
      role={name ? 'img' : undefined} aria-label={name} aria-hidden={name ? undefined : true} title={name}>
      <ArtSlot paths={tierArtPath(tier)} fallback={<svg viewBox="0 0 48 48" class="tier-badge__svg"><Drawn tier={t.index} /></svg>} />
    </span>
  );
}

/** Badge and name on one line. */
export function TierChip({ tier, size = 22, class: cls = '' }: { tier: number; size?: number; class?: string }) {
  return (
    <span class={`tier-chip ${cls}`}>
      <TierBadge tier={tier} size={size} label={false} />
      <span class="tier-chip__name">{tierAt(tier).name}</span>
    </span>
  );
}

/** A thin brass bar towards the next tier, with what it still takes. */
export function TierProgress({ info, compact = false }: { info: TierInfo; compact?: boolean }) {
  if (info.next == null) return <p class="tier-prog__note">The top of the stairs. There is no further up. Only down.</p>;
  const pct = Math.round(info.progress * 100);
  const nextName = tierAt(info.next).name;
  const needs = [info.toGo, info.gate].filter(Boolean).join(', and ');
  return (
    <div class={`tier-prog ${compact ? 'tier-prog--compact' : ''}`}>
      <span class="tier-prog__bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}
        aria-label={`${pct}% of the way to ${nextName}`}>
        <span style={{ width: `${pct}%` }} />
      </span>
      <span class="tier-prog__note">
        {needs ? <>Next: <strong>{nextName}</strong>. Needs {needs}.</> : <>Next: <strong>{nextName}</strong>.</>}
      </span>
    </div>
  );
}
