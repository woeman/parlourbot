import { ArtImage } from '@/ui/ArtImage';
import { RADIO_ART, STATIONS, dialImageIndex } from './stations';

/** Small Bakelite set for the corner button. viewBox 60 x 44: speaker on the left, dial and knob on the right. */
export function MiniRadio({ on, dial }: { on: boolean; dial: number }) {
  const needle = 35 + dial * 18;
  return (
    <svg class={`radio-mini ${on ? 'is-on' : ''}`} viewBox="0 0 60 44" aria-hidden="true">
      <defs>
        <linearGradient id="rm-bak" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#8a4f2b" /><stop offset="0.55" stop-color="#5a2f19" /><stop offset="1" stop-color="#341a0d" />
        </linearGradient>
        <pattern id="rm-weave" width="2" height="2" patternUnits="userSpaceOnUse">
          <rect width="2" height="2" fill="#cdb98e" /><path d="M0 0h1v1H0zM1 1h1v1H1z" fill="#b29d71" />
        </pattern>
        <radialGradient id="rm-glow" cx="0.5" cy="0.6" r="0.7">
          <stop offset="0" stop-color="#ffe1a0" /><stop offset="0.6" stop-color="#f0a845" /><stop offset="1" stop-color="#b0601e" />
        </radialGradient>
        <radialGradient id="rm-valve" cx="0.5" cy="0.6" r="0.6">
          <stop offset="0" stop-color="#ffb35c" stop-opacity="0.85" /><stop offset="1" stop-color="#ff8a2a" stop-opacity="0" />
        </radialGradient>
      </defs>
      {/* cabinet with a rounded shoulder */}
      <path d="M3 40V15Q3 4 15 4H45Q57 4 57 15V40Z" fill="url(#rm-bak)" stroke="#1c0d06" stroke-width="1.2" />
      <path d="M6 14Q6 7 15 7H45" fill="none" stroke="#c98a5a" stroke-opacity="0.45" stroke-width="1.2" stroke-linecap="round" />
      {/* speaker: fabric behind three Bakelite bars, lit from behind by the valves */}
      <rect x="7" y="11" width="21" height="25" rx="3" fill="url(#rm-weave)" stroke="#2a150a" />
      <rect class="radio-mini__valve" x="7" y="11" width="21" height="25" rx="3" fill="url(#rm-valve)" />
      {[12.5, 17.5, 22.5].map((x) => <rect x={x - 1} y="11" width="2" height="25" fill="#4a250f" />)}
      {/* dial window */}
      <rect x="32" y="11" width="22" height="11" rx="2.5" fill="#2b2016" stroke="#1c0d06" />
      <rect class="radio-mini__dial" x="32.5" y="11.5" width="21" height="10" rx="2" fill="url(#rm-glow)" />
      {[35, 41, 47, 53].map((x) => <path d={`M${x} 13v2`} stroke="#5a3a1c" stroke-width="0.8" />)}
      <path class="radio-mini__needle" d={`M${needle} 12.5v8`} stroke="#7a1d12" stroke-width="1.3" />
      {/* tuning knob */}
      <g transform={`rotate(${-120 + dial * 240} 43 31)`}>
        <circle cx="43" cy="31" r="6" fill="#2d160a" stroke="#120804" />
        <circle cx="43" cy="31" r="4.2" fill="#6b3a1d" />
        <path d="M43 26.2v3" stroke="#e9d8b0" stroke-width="1.2" stroke-linecap="round" />
      </g>
      <rect x="9" y="40" width="8" height="2.5" rx="1" fill="#1c0d06" /><rect x="43" y="40" width="8" height="2.5" rx="1" fill="#1c0d06" />
    </svg>
  );
}

/**
 * The full set in the radio panel: a cathedral wireless with gothic fretwork over the speaker cloth, a magic-eye
 * valve, a backlit dial with every station on it, and a needle that sweeps across. Painted art (public/art/radio/)
 * sits on top when it has been delivered: off.png, dial-1..4.png by needle position, static.png while tuning.
 */
export function RadioArt({ on, dial, tuning }: { on: boolean; dial: number; tuning: boolean }) {
  const x0 = 78, x1 = 282;
  const needle = x0 + dial * (x1 - x0);
  const painted = !on ? RADIO_ART.off : tuning ? [RADIO_ART.static, RADIO_ART.dial(dialImageIndex(dial))] : RADIO_ART.dial(dialImageIndex(dial));
  return (
    <div class={`radio-art ${on ? 'is-on' : ''} ${tuning ? 'is-tuning' : ''}`}>
      <svg viewBox="0 0 360 236" aria-hidden="true">
        <defs>
          <linearGradient id="ra-bak" x1="0" y1="0" x2="0.3" y2="1">
            <stop offset="0" stop-color="#93552e" /><stop offset="0.45" stop-color="#62331b" /><stop offset="1" stop-color="#2f170b" />
          </linearGradient>
          <linearGradient id="ra-sheen" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stop-color="#fff2d8" stop-opacity="0.35" /><stop offset="0.4" stop-color="#fff2d8" stop-opacity="0" />
          </linearGradient>
          <pattern id="ra-weave" width="4" height="4" patternUnits="userSpaceOnUse">
            <rect width="4" height="4" fill="#cbb68a" /><path d="M0 0h2v2H0zM2 2h2v2H2z" fill="#b39d70" /><path d="M0 3.5h4" stroke="#9c8558" stroke-width="0.4" />
          </pattern>
          <radialGradient id="ra-valves" cx="0.5" cy="0.75" r="0.65">
            <stop offset="0" stop-color="#ffb25a" stop-opacity="0.75" /><stop offset="0.5" stop-color="#e87a2a" stop-opacity="0.3" /><stop offset="1" stop-color="#e87a2a" stop-opacity="0" />
          </radialGradient>
          <linearGradient id="ra-glass" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#ffe7b0" /><stop offset="1" stop-color="#f1b765" />
          </linearGradient>
          <radialGradient id="ra-knob" cx="0.35" cy="0.3" r="0.8">
            <stop offset="0" stop-color="#8c5432" /><stop offset="1" stop-color="#2a1309" />
          </radialGradient>
          <radialGradient id="ra-eye" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stop-color="#d9ffcf" /><stop offset="0.55" stop-color="#5fe07a" /><stop offset="1" stop-color="#1d5a2a" />
          </radialGradient>
          <clipPath id="ra-grille"><path d="M64 128V70Q64 30 180 26Q296 30 296 70V128Z" /></clipPath>
        </defs>

        {/* shadow and cabinet: a cathedral set with a pointed crown */}
        <ellipse cx="180" cy="228" rx="160" ry="6" fill="#000" opacity="0.35" />
        <path d="M26 222V92Q26 38 120 16Q180 2 240 16Q334 38 334 92V222Z" fill="url(#ra-bak)" stroke="#150904" stroke-width="2.5" />
        <path d="M36 214V94Q36 46 122 26Q180 13 238 26Q324 46 324 94V214Z" fill="none" stroke="#b8784a" stroke-opacity="0.35" stroke-width="1.5" />
        <path d="M26 222V92Q26 38 120 16Q180 2 240 16Q334 38 334 92V222Z" fill="url(#ra-sheen)" />

        {/* speaker cloth with the valves glowing through it */}
        <g clip-path="url(#ra-grille)">
          <rect x="60" y="20" width="240" height="112" fill="url(#ra-weave)" />
          <rect class="radio-art__valves" x="60" y="20" width="240" height="112" fill="url(#ra-valves)" />
        </g>
        {/* gothic fretwork: three pointed arches and tracery */}
        <g fill="none" stroke="#3a1c0c" stroke-width="7" stroke-linejoin="round">
          <path d="M64 128V70Q64 30 180 26Q296 30 296 70V128Z" />
          <path d="M120 128V78Q120 52 140 40" /><path d="M240 128V78Q240 52 220 40" />
          <path d="M180 128V60" />
          <path d="M120 78Q150 60 180 74Q210 60 240 78" />
          <path d="M92 128V92Q92 72 120 64M268 128V92Q268 72 240 64" stroke-width="5" />
        </g>
        <g fill="#5e2f16" stroke="#2a1309" stroke-width="1.5">
          <circle cx="180" cy="98" r="7" /><circle cx="150" cy="104" r="4" /><circle cx="210" cy="104" r="4" />
        </g>

        {/* magic-eye tuning valve: glows green, the shadow wedge closes when a station is tuned */}
        <g transform="translate(180 44)">
          <circle r="11" fill="#1a1a12" stroke="#c9a45c" stroke-width="2.5" />
          <circle class="radio-art__eye" r="8" fill="url(#ra-eye)" />
          <path class="radio-art__wedge" d="M0 0L-7 -8A10.6 10.6 0 0 1 7 -8Z" fill="#0d140c" />
          <circle r="2.4" fill="#0d140c" />
        </g>

        {/* the dial: backlit ivory glass */}
        <rect x="60" y="140" width="240" height="44" rx="8" fill="#22180f" stroke="#c9a45c" stroke-width="2.5" />
        <rect x="64" y="144" width="232" height="36" rx="6" fill="#d9c69a" />
        <rect class="radio-art__glass" x="64" y="144" width="232" height="36" rx="6" fill="url(#ra-glass)" />
        <g stroke="#6a4a26" stroke-width="1">
          {Array.from({ length: 31 }, (_, i) => { const x = x0 + (i * (x1 - x0)) / 30; return <path d={`M${x} 147v${i % 5 ? 4 : 7}`} />; })}
        </g>
        {STATIONS.map((s) => {
          const x = x0 + s.dial * (x1 - x0);
          const anchor = s.dial === 0 ? 'start' : s.dial === 1 ? 'end' : 'middle';
          return (
            <g>
              <text x={x + (s.dial === 0 ? -8 : s.dial === 1 ? 8 : 0)} y="166" text-anchor={anchor} class="radio-art__name">{s.dialLabel}</text>
              <text x={x + (s.dial === 0 ? -8 : s.dial === 1 ? 8 : 0)} y="176" text-anchor={anchor} class="radio-art__mark">{s.mark}</text>
            </g>
          );
        })}
        <g class="radio-art__needle" style={{ transform: `translateX(${needle}px)` }}>
          <path d="M0 145V180" stroke="#8a1c10" stroke-width="2.2" />
          <circle cy="145" r="2.2" fill="#8a1c10" />
        </g>

        {/* knobs: volume and tuning, and a brass maker's plate between them */}
        {[{ cx: 96, rot: -60 }, { cx: 264, rot: -135 + dial * 270 }].map((k) => (
          <g transform={`translate(${k.cx} 203)`}>
            <circle r="15" fill="#1a0c05" />
            {Array.from({ length: 18 }, (_, i) => <path d="M0 -15v3" stroke="#5a2f19" stroke-width="2" transform={`rotate(${i * 20})`} />)}
            <circle r="11.5" fill="url(#ra-knob)" stroke="#120804" />
            <path d="M0 -10v6" stroke="#ead9b0" stroke-width="2.2" stroke-linecap="round" transform={`rotate(${k.rot})`} class={k.cx > 180 ? 'radio-art__tuneknob' : ''} />
          </g>
        ))}
        <rect x="140" y="194" width="80" height="18" rx="3" fill="#b38a45" stroke="#5c421b" />
        <text x="180" y="207" text-anchor="middle" class="radio-art__plate">PARLOUR</text>
        <rect x="52" y="222" width="34" height="8" rx="2" fill="#140904" /><rect x="274" y="222" width="34" height="8" rx="2" fill="#140904" />
        {/* the static: a shiver of grain over the glass while tuning */}
        <rect class="radio-art__static" x="64" y="144" width="232" height="36" rx="6" fill="#fff" />
      </svg>
      <ArtImage src={painted} class="radio-art__painted" />
    </div>
  );
}
