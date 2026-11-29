import './art.css';
import { MansionRainOverlay, mansionVariantFor } from '@/ui/live/LiveMansion';
import type { ComponentChildren } from 'preact';
import { useRef, useState } from 'preact/hooks';
import type { GameDef } from '@/core/registry';
import { markArt, useArtChain } from './probe';
import { almanacPlatePath, scenePath, vignettePath, type AlmanacPlateId, type SceneId } from './paths';
import { FrameRect, FrameWide } from './Ornaments';

const list = (p: string | string[]) => (Array.isArray(p) ? p : [p]);

/**
 * An optional picture laid over a drawn fallback. The fallback shows until the file is known to exist;
 * a missing file is remembered for the session and the next candidate in `paths` is tried.
 */
export function ArtSlot({ paths, fallback, class: cls = '', lazy = true, alt = '' }: {
  paths: string | string[]; fallback?: ComponentChildren; class?: string; lazy?: boolean; alt?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [, bump] = useState(0);
  const path = useArtChain(list(paths), { lazy, ref });
  return (
    <span ref={ref} class={`art-slot ${path ? 'art-slot--art' : 'art-slot--drawn'} ${cls}`}>
      {fallback != null && <span class="art-slot__fallback" aria-hidden={path ? true : undefined}>{fallback}</span>}
      {path && (
        <img class="art-slot__img" src={path} alt={alt} decoding="async"
          onError={() => { markArt(path, 'missing'); bump((n) => n + 1); }} />
      )}
    </span>
  );
}

/** A game's square vignette (games/<id>.png), over its drawn icon. */
export function GameVignette({ game, class: cls = '' }: { game: Pick<GameDef, 'id' | 'icon'>; class?: string }) {
  return (
    <ArtSlot class={`vignette ${cls}`} paths={vignettePath(game.id)}
      fallback={<span class="vignette__icon" dangerouslySetInnerHTML={{ __html: `<svg viewBox="0 0 64 64">${game.icon}</svg>` }} />} />
  );
}

/**
 * A 16:9 scene with a calm centre. With the file present the children sit over the picture;
 * without it the children render on their own (the screen's usual drawn layout), so nothing looks empty.
 */
export function Scene({ id, paths, children, class: cls = '', framed = false, lazy = false, label }: {
  id?: SceneId; paths?: string[]; children?: ComponentChildren; class?: string; framed?: boolean; lazy?: boolean; label?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [, bump] = useState(0);
  const chain = paths ?? (id ? [scenePath(id)] : []);
  const path = useArtChain(chain, { lazy, ref });
  if (!path) return <div ref={ref} class={`scene scene--plain ${cls}`}>{children}</div>;
  return (
    <div ref={ref} class={`scene scene--art ${cls}`}>
      <img class="scene__img" src={path} alt={label ?? ''} aria-hidden={label ? undefined : true} decoding="async"
        onError={() => { markArt(path, 'missing'); bump((n) => n + 1); }} />
      {mansionVariantFor(path) && <MansionRainOverlay variant={mansionVariantFor(path)!} class="scene__rain" />}
      {framed && <FrameWide />}
      {children != null && <div class="scene__front">{children}</div>}
    </div>
  );
}

/** A 4:3 Almanac plate. Absent until supplied, unless a drawn fallback is given. */
export function Plate({ id, caption, alt, fallback, class: cls = '' }: { id: AlmanacPlateId | string; caption?: string; alt?: string; fallback?: ComponentChildren; class?: string }) {
  const ref = useRef<HTMLElement>(null);
  const [, bump] = useState(0);
  const path = useArtChain([almanacPlatePath(id)], { lazy: true, ref });
  if (!path && fallback == null) return <span ref={ref as never} class="plate-probe" aria-hidden="true" />;
  return (
    <figure ref={ref} class={`plate ${path ? 'plate--art' : 'plate--drawn'} ${cls}`}>
      <div class="plate__pic">
        {path ? <img src={path} alt={alt ?? caption ?? ''} decoding="async" onError={() => { markArt(path, 'missing'); bump((n) => n + 1); }} /> : fallback}
        <FrameRect />
      </div>
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}

/** A game's vignette only when its file exists (for places that look complete without one, like the header). */
export function VignetteIfAny({ gameId, class: cls = '' }: { gameId: string; class?: string }) {
  const path = useArtChain([vignettePath(gameId)]);
  return path ? <img class={`vignette-only ${cls}`} src={path} alt="" aria-hidden="true" decoding="async" /> : null;
}
