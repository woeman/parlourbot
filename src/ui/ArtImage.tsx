import { useState } from 'preact/hooks';

/** Optional supplied artwork. Renders nothing until the file exists, so placeholders show through. */
export function ArtImage({ src, class: cls = '', alt = '' }: { src: string; class?: string; alt?: string }) {
  const [ok, setOk] = useState(true);
  if (!ok) return null;
  return <img src={src} alt={alt} class={`art-image ${cls}`} onError={() => setOk(false)} loading="lazy" />;
}
