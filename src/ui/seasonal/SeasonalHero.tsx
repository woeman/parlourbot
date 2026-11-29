import { useEffect, useRef } from 'preact/hooks';
import { useStore } from '@/core/store';
import { settingsStore } from '@/core/settings';
import { useArtChain } from '@/ui/art/probe';
import { SEASONS, garlandPath, seasonFor, seasonOverride, seasonalPodrickPath, type SeasonId } from './seasons';
import './seasonal.css';

/** The season showing now: the address override (for testing) wins, then the Settings toggle, then the date. */
export function useSeason(): SeasonId | null {
  const s = useStore(settingsStore);
  const o = typeof location === 'undefined' ? undefined : seasonOverride(location.search, location.hash);
  if (o !== undefined) return o;
  return s.seasonal === false ? null : seasonFor(new Date());
}

/**
 * Home-screen seasonal decorations, mounted once inside .home-hero:
 * - a garland across the top of the hero (art/seasonal/<season>-garland.png, or a small drawn string);
 * - the seasonal 2D Podrick (art/seasonal/<season>-podrick.png) in place of his mood pose, only once that file
 *   exists and only while the 2D Podrick is showing (the 3D one is left alone);
 * - Podrick's seasonal line, added to the hero bubble.
 * The hero's own markup belongs to Home and HeroPodrick, so the Podrick and the line are attached to their
 * elements from here (and removed again) rather than by editing those components.
 */
export function SeasonalHero() {
  const season = useSeason();
  if (!season) return null;
  return <Decorations season={season} key={season} />;
}

function Decorations({ season }: { season: SeasonId }) {
  const info = SEASONS[season];
  const garland = useArtChain([garlandPath(season)]);
  const podrick = useArtChain([seasonalPodrickPath(season)]);
  const root = useRef<HTMLDivElement>(null);

  // The seasonal line, appended to Podrick's bubble.
  useEffect(() => {
    const hero = root.current?.closest('.home-hero');
    const bubble = hero?.querySelector('.home-hero__bubble');
    if (!bubble) return;
    const line = document.createElement('span');
    line.className = 'seasonal-greet';
    line.textContent = info.greeting;
    bubble.appendChild(line);
    return () => line.remove();
  }, [season]);

  // The seasonal Podrick, put into the 2D slot; CSS hides the mood pose beside it and hides him when 3D is up.
  useEffect(() => {
    const hero = root.current?.closest('.home-hero');
    if (!hero || !podrick) return;
    const img = document.createElement('img');
    img.className = 'seasonal-podrick';
    img.src = podrick;
    img.alt = `Podrick, dressed for ${info.name}`;
    img.decoding = 'async';
    const place = () => {
      const slot = hero.querySelector<HTMLElement>('.home-hero__podrick');
      if (!slot || img.parentElement === slot) return;
      const pose = slot.querySelector<HTMLElement>('.podrick');
      img.width = Number(pose?.getAttribute('width')) || 116;
      img.height = Number(pose?.getAttribute('height')) || 128;
      slot.setAttribute('data-seasonal-podrick', season);
      slot.appendChild(img);
    };
    place();
    const mo = new MutationObserver(place);
    mo.observe(hero, { childList: true, subtree: true });
    img.onerror = () => { mo.disconnect(); unplace(); };
    function unplace() {
      img.parentElement?.removeAttribute('data-seasonal-podrick');
      img.remove();
    }
    return () => { mo.disconnect(); unplace(); };
  }, [season, podrick]);

  return (
    <div class={`seasonal-garland seasonal-garland--${season}`} ref={root} aria-hidden="true">
      {garland ? <img class="seasonal-garland__art" src={garland} alt="" decoding="async" /> : <DrawnGarland season={season} />}
    </div>
  );
}

/** A tiny drawn garland: a sagging string of bunting, holly or paper lanterns in muted colours. */
export function DrawnGarland({ season }: { season: SeasonId }) {
  const { colours, garland } = SEASONS[season];
  const n = 13;
  const W = 600;
  const sag = (x: number) => 6 + 16 * Math.sin((Math.PI * x) / W);
  const string = `M0 6 Q ${W / 2} 38 ${W} 6`;
  const items = Array.from({ length: n }, (_, i) => {
    const x = ((i + 0.5) * W) / n;
    const y = sag(x);
    const c = colours[i % colours.length];
    if (garland === 'holly') {
      return (
        <g transform={`translate(${x} ${y})`}>
          <path d="M0 0 C -9 2 -14 8 -18 4 C -14 12 -6 12 0 4 Z" fill={colours[0]} />
          <path d="M0 0 C 9 2 14 8 18 4 C 14 12 6 12 0 4 Z" fill={colours[0]} />
          <circle cx="-2" cy="3" r="2.6" fill={colours[1]} /><circle cx="2.5" cy="4.5" r="2.6" fill={colours[1]} />
        </g>
      );
    }
    if (garland === 'lanterns') {
      return (
        <g transform={`translate(${x} ${y})`}>
          <line x1="0" y1="0" x2="0" y2="4" stroke="#2b2422" stroke-width="1" />
          <ellipse cx="0" cy="11" rx="7" ry="7.5" fill={colours[i % 2 ? 1 : 0]} opacity="0.9" />
          <path d="M-4 10 l2 -2 l2 2 M1 10 l2 -2 l2 2" stroke="#e8c98a" stroke-width="1" fill="none" opacity={i % 2 ? 0.6 : 0.9} />
        </g>
      );
    }
    return <path d={`M${x - 10} ${y} L${x + 10} ${y} L${x} ${y + 22} Z`} fill={c} opacity="0.92" />;
  });
  return (
    <svg class="seasonal-garland__drawn" viewBox={`0 0 ${W} 48`} preserveAspectRatio="none" role="presentation">
      <path d={string} stroke="#2b2422" stroke-width="1.2" fill="none" opacity="0.8" />
      {items}
    </svg>
  );
}
