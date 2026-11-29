import { COLOURS } from './engine';

/** Shape marks so every colour is also told apart by its symbol (colour-blind friendly). */
export function Mark({ mark, ink }: { mark: string; ink: string }) {
  switch (mark) {
    case 'circle':
      return <circle cx="20" cy="20" r="6" fill={ink} />;
    case 'triangle':
      return <path d="M20 12.5l7.5 13h-15z" fill={ink} />;
    case 'square':
      return <rect x="14" y="14" width="12" height="12" fill={ink} />;
    case 'diamond':
      return <path d="M20 11.5l8 8.5-8 8.5-8-8.5z" fill={ink} />;
    case 'star':
      return <path d="M20 11.5l2.4 5.6 6 .5-4.6 4 1.4 6-5.2-3.2-5.2 3.2 1.4-6-4.6-4 6-.5z" fill={ink} />;
    case 'cross':
      return <path d="M17.6 12.5h4.8v5.1h5.1v4.8h-5.1v5.1h-4.8v-5.1h-5.1v-4.8h5.1z" fill={ink} />;
    case 'moon':
      return <path d="M23.5 12.2a8 8 0 1 0 0 15.6 6.4 6.4 0 0 1 0-15.6z" fill={ink} />;
    case 'bar':
      return <g fill={ink}><rect x="12.5" y="14.5" width="15" height="3.6" rx="1" /><rect x="12.5" y="21.9" width="15" height="3.6" rx="1" /></g>;
    default:
      return null;
  }
}

export function Peg({ colour, size, ghost }: { colour: number | null; size?: string; ghost?: boolean }) {
  if (colour == null) {
    return (
      <svg class="cb-peg cb-peg--hole" viewBox="0 0 40 40" style={size ? { width: size, height: size } : undefined} aria-hidden="true">
        <circle cx="20" cy="20" r="8.5" fill="#1d1510" stroke="rgba(233,220,190,0.28)" stroke-width="1.2" />
        <circle cx="20" cy="21.5" r="6" fill="rgba(0,0,0,0.45)" />
      </svg>
    );
  }
  const c = COLOURS[colour];
  return (
    <svg class={`cb-peg ${ghost ? 'is-ghost' : ''}`} viewBox="0 0 40 40" style={size ? { width: size, height: size } : undefined} aria-hidden="true">
      <circle cx="20" cy="21.5" r="16.5" fill="rgba(20,14,10,0.35)" />
      <circle cx="20" cy="20" r="16.5" fill={c.fill} stroke="#221c18" stroke-width="1.6" />
      <path d="M8.5 16a12.5 12.5 0 0 1 17-8.5" stroke="rgba(255,255,255,0.35)" stroke-width="2.6" fill="none" stroke-linecap="round" />
      <Mark mark={c.mark} ink={c.ink} />
    </svg>
  );
}

export function KeyPegs({ exact, misplaced, pegs }: { exact: number; misplaced: number; pegs: number }) {
  const cells: ('e' | 'm' | null)[] = [];
  for (let i = 0; i < pegs; i++) cells.push(i < exact ? 'e' : i < exact + misplaced ? 'm' : null);
  const cols = Math.ceil(pegs / 2);
  return (
    <div class="cb-keys" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }} role="img" aria-label={`${exact} exact, ${misplaced} misplaced`}>
      {cells.map((k) => (
        <span class={`cb-key ${k === 'e' ? 'is-exact' : k === 'm' ? 'is-mis' : ''}`} />
      ))}
    </div>
  );
}
