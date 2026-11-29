import './art.css';
import { useRef, useState } from 'preact/hooks';
import { markArt, useArtChain } from './probe';
import { STAFF, staffChain, type StaffId, type StaffPose } from './paths';
import { FrameOval } from './Ornaments';

/**
 * A member of the household staff: staff/<id>/<pose>.png when supplied, otherwise a drawn silhouette cameo
 * (pale profile on a dark oval, a brass rim and one telling detail each).
 */
export function StaffPortrait({ id, pose = 'idle', size = 72, class: cls = '', label }: {
  id: StaffId; pose?: StaffPose; size?: number; class?: string; label?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [, bump] = useState(0);
  const path = useArtChain(staffChain(id, pose), { lazy: true, ref });
  const name = label ?? `${STAFF[id].name}, ${STAFF[id].role.toLowerCase()}`;
  const w = `${size}px`;
  const h = `${Math.round(size * 1.2)}px`;
  return (
    <span ref={ref} class={`staff ${path ? 'staff--art' : 'staff--drawn'} staff--${pose} ${cls}`} style={{ width: w, height: h }}
      role={name ? 'img' : undefined} aria-label={name || undefined} aria-hidden={name ? undefined : true}>
      {path
        ? <img src={path} alt="" decoding="async" onError={() => { markArt(path, 'missing'); bump((n) => n + 1); }} />
        : <Cameo id={id} pose={pose} />}
      {!path && <FrameOval />}
    </span>
  );
}

const PALE = '#e6dcc6';
const INK = '#2b2320';
function Cameo({ id, pose }: { id: StaffId; pose: StaffPose }) {
  const tilt = pose === 'win' ? -6 : pose === 'lose' ? 9 : pose === 'greet' ? -3 : 0;
  return (
    <svg viewBox="0 0 80 96" class="staff__svg" aria-hidden="true">
      <ellipse cx="40" cy="48" rx="37" ry="45" fill="#6f5d34" />
      <ellipse cx="40" cy="48" rx="35" ry="43" fill="#a8894a" />
      <ellipse cx="40" cy="48" rx="31.5" ry="39.5" fill="#2c2420" stroke="#5f4c26" stroke-width="1" />
      <ellipse cx="40" cy="48" rx="28.5" ry="36.5" fill="none" stroke="#a8894a" stroke-width="0.6" stroke-dasharray="1.2 2" opacity="0.7" />
      <g clip-path="none">
        {/* shoulders */}
        <path d="M17 84 C19 70 28 64 38 62 C49 63 59 69 62 84 Q40 90 17 84 Z" fill={PALE} />
        {id === 'pip' && <g fill="#8a7a5e">{[66, 72, 78].map((y) => <circle cx="40" cy={y} r="1.3" />)}</g>}
        {id === 'thimble' && <path d="M33 62 L33 56 L45 56 L46 63 Z" fill={PALE} stroke="#8a7a5e" stroke-width="0.6" />}
        {id === 'thimble' && <path d="M46 70 q3 6 0 10 M48 70 q4 5 2 9" stroke="#a8894a" stroke-width="1" fill="none" />}
        {id === 'fennick' && <path d="M36 62 L40 70 L44 62 L40 65 Z" fill="#6e2430" />}
        {id === 'fennick' && <rect x="50" y="68" width="7" height="10" rx="1" fill={PALE} stroke="#8a7a5e" stroke-width="0.6" transform="rotate(14 53 73)" />}
        <g transform={`rotate(${tilt} 38 60)`}>
          {/* head in profile, facing right */}
          <path d="M36 22 C46 20 53 27 52 37 L56 43 L52 45 C52 50 49 54 44 55 L42 61 L33 61 L32 53 C26 49 24 41 26 33 C28 26 31 23 36 22 Z" fill={PALE} />
          {id === 'pip' && <path d="M28 25 L30 18 L45 18 L47 23 Q37 21 28 25 Z" fill={PALE} stroke="#8a7a5e" stroke-width="0.6" />}
          {id === 'thimble' && <circle cx="27" cy="25" r="6" fill={PALE} />}
          {id === 'thimble' && <path d="M27 31 C27 24 33 21 40 22" stroke="#8a7a5e" stroke-width="0.6" fill="none" />}
          {id === 'fennick' && <path d="M27 31 C27 22 37 18 47 23 C40 22 34 24 31 31 Z" fill="#8a7a5e" opacity="0.55" />}
          {id === 'mopsley' && <path d="M26 31 C24 20 34 14 46 20 C52 24 56 30 60 40 Q57 41 55 38 C50 30 44 26 30 30 Z" fill={PALE} stroke="#8a7a5e" stroke-width="0.6" />}
          {id === 'mopsley' && <circle cx="58" cy="42" r="2.6" fill={PALE} />}
          {/* a weary eye */}
          <path d="M45 34 q2 -1.4 4 0" stroke={INK} stroke-width="1.1" fill="none" stroke-linecap="round" />
        </g>
      </g>
    </svg>
  );
}
