import { COLOURS } from './engine';

/** A small etched mark on every marble, so colours are told apart by shape too (colour-blind friendly). */
function Mark({ mark, ink }: { mark: string; ink: string }) {
  switch (mark) {
    case 'circle':
      return <circle cx="20" cy="20" r="5.2" fill={ink} />;
    case 'triangle':
      return <path d="M20 13.5l6.5 11.3h-13z" fill={ink} />;
    case 'square':
      return <rect x="15" y="15" width="10" height="10" fill={ink} />;
    case 'diamond':
      return <path d="M20 12.8l7 7.2-7 7.2-7-7.2z" fill={ink} />;
    case 'star':
      return <path d="M20 12.5l2.1 4.9 5.3.4-4 3.5 1.2 5.2-4.6-2.8-4.6 2.8 1.2-5.2-4-3.5 5.3-.4z" fill={ink} />;
    case 'cross':
      return <path d="M17.9 13.5h4.2v4.4h4.4v4.2h-4.4v4.4h-4.2v-4.4h-4.4v-4.2h4.4z" fill={ink} />;
    case 'moon':
      return <path d="M23 13.2a7 7 0 1 0 0 13.6 5.6 5.6 0 0 1 0-13.6z" fill={ink} />;
    case 'bar':
      return <g fill={ink}><rect x="13.5" y="15.2" width="13" height="3.2" rx="1" /><rect x="13.5" y="21.6" width="13" height="3.2" rx="1" /></g>;
    default:
      return null;
  }
}

/** A glass marble in the house palette, with a gloss and its mark. */
export function Marble({ colour, class: cls = '' }: { colour: number; class?: string }) {
  const c = COLOURS[colour];
  const id = `lm-g${colour}`;
  return (
    <svg class={`lm-marble ${cls}`} viewBox="0 0 40 40" aria-hidden="true">
      <defs>
        <radialGradient id={id} cx="38%" cy="32%" r="70%">
          <stop offset="0" stop-color="#fff8e6" stop-opacity="0.55" />
          <stop offset="0.28" stop-color={c.fill} stop-opacity="0.95" />
          <stop offset="1" stop-color={c.fill} />
        </radialGradient>
      </defs>
      <ellipse cx="20" cy="33.5" rx="12" ry="3.2" fill="rgba(15,10,6,0.35)" />
      <circle cx="20" cy="20" r="15" fill={`url(#${id})`} stroke="#221c18" stroke-width="1.5" />
      <circle cx="20" cy="20" r="15" fill="none" stroke="rgba(0,0,0,0.28)" stroke-width="3" stroke-dasharray="0 22 40 100" transform="rotate(20 20 20)" />
      <Mark mark={c.mark} ink={c.ink} />
      <path d="M10.5 15a10.5 10.5 0 0 1 8-6.6" stroke="rgba(255,255,255,0.6)" stroke-width="2.2" fill="none" stroke-linecap="round" />
    </svg>
  );
}
