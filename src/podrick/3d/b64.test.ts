import { describe, expect, it } from 'vitest';
import { decodeBase64 } from './b64';

// untyped dynamic imports: the app's tsconfig has no Node types
const fs = (await import('node:' + 'fs')) as { readFileSync(p: string, enc: string): string };
const url = (await import('node:' + 'url')) as { fileURLToPath(u: URL): string };
const toB64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));

describe('decodeBase64', () => {
  it('round-trips arbitrary bytes, including whitespace in the text', () => {
    const bytes = Uint8Array.from({ length: 1000 }, (_, i) => (i * 37 + 11) & 255);
    const text = toB64(bytes);
    const wrapped = text.replace(/(.{76})/g, '$1\n') + '\n';
    expect(new Uint8Array(decodeBase64(text))).toEqual(bytes);
    expect(new Uint8Array(decodeBase64(wrapped))).toEqual(bytes);
    expect(decodeBase64('').byteLength).toBe(0);
  });

  it('the shipped model decodes to a glTF 2.0 binary with the extensions three handles', async () => {
    const txt = fs.readFileSync(url.fileURLToPath(new URL('./podrick-animated.b64.txt', import.meta.url)), 'latin1');
    // the static host rejects .txt with control bytes: base64 alphabet only
    expect(/^[A-Za-z0-9+/=]+$/.test(txt)).toBe(true);
    const buf = decodeBase64(txt);
    const dv = new DataView(buf);
    expect(dv.getUint32(0, true)).toBe(0x46546c67); // 'glTF'
    expect(dv.getUint32(4, true)).toBe(2);
    expect(dv.getUint32(8, true)).toBe(buf.byteLength);
    const jsonLen = dv.getUint32(12, true);
    const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jsonLen)));
    const allowed = new Set(['EXT_texture_webp', 'KHR_mesh_quantization', 'KHR_materials_emissive_strength', 'KHR_texture_transform']);
    for (const ext of json.extensionsRequired ?? []) expect(allowed.has(ext)).toBe(true);
    expect(buf.byteLength).toBeLessThan(2.5 * 1024 * 1024);
    // the hand-made gestures the home Podrick and the tutor bind to by name
    const names = (json.animations ?? []).map((a: { name: string }) => a.name);
    for (const n of ['Idle_Breathe', 'Bow', 'Nod', 'Head_Shake', 'Cheer', 'Welcome', 'Wave', 'Sigh', 'Doze', 'Startle']) expect(names).toContain(n);
    // every clip the home Podrick may pick on his own is in the model
    const { IDLE_FLOURISHES, TAP_GESTURES } = await import('./life');
    for (const n of [...IDLE_FLOURISHES, ...TAP_GESTURES]) expect(names).toContain(n);
  });
});
