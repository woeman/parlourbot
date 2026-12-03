/** Decode base64 text (whitespace tolerated) into a fresh ArrayBuffer. */
export function decodeBase64(text: string): ArrayBuffer {
  const bin = atob(text.replace(/\s+/g, ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

let modelP: Promise<ArrayBuffer> | null = null;
/**
 * The 3D Podrick model, shipped as base64 text because the static host will not serve .glb files.
 * Cached for the page's lifetime so returning to the home screen does not fetch and decode it again.
 */
export function loadPodrickModel(): Promise<ArrayBuffer> {
  if (!modelP) {
    modelP = fetch(new URL('./podrick-animated.b64.txt', import.meta.url))
      .then(async (r) => {
        if (!r.ok) throw new Error(`podrick model: HTTP ${r.status}`);
        return decodeBase64(await r.text());
      })
      .catch((e) => {
        modelP = null;
        throw e;
      });
  }
  return modelP;
}
