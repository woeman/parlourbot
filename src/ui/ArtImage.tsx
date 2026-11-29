import { useState } from 'preact/hooks';
import { markArt, useArtChain } from './art/probe';

/**
 * Optional supplied artwork. Renders nothing until a file is known to exist, so drawn placeholders show through.
 * Give several paths to fall back from one picture to the next. Missing files are remembered for the session.
 */
export function ArtImage({ src, class: cls = '', alt = '' }: { src: string | string[]; class?: string; alt?: string }) {
  const [, bump] = useState(0);
  const path = useArtChain(Array.isArray(src) ? src : [src]);
  if (!path) return null;
  return <img src={path} alt={alt} class={`art-image ${cls}`} decoding="async" onError={() => { markArt(path, 'missing'); bump((n) => n + 1); }} />;
}
