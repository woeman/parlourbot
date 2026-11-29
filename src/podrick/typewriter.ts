/**
 * Typewriter timing for speech bubbles, pure. Characters appear at a steady pace with short pauses after
 * punctuation, so a line reads like it is being said; `charsAt` says how much of the text shows after `ms`.
 */
export const CHAR_MS = 26;
const PAUSE: Record<string, number> = { '.': 220, '!': 220, '?': 220, ',': 110, ';': 140, ':': 140, '\n': 180, '…': 260 };

/** ms at which each character (by index) has appeared; the last entry is when the whole line is out */
export function revealTimes(text: string, charMs = CHAR_MS): number[] {
  const out: number[] = [];
  let t = 0;
  for (let i = 0; i < text.length; i++) {
    t += charMs;
    out.push(t);
    const c = text[i];
    // pause after punctuation only when more words follow (not inside "..." runs or at the very end)
    if (PAUSE[c] && i + 1 < text.length && !PAUSE[text[i + 1]]) t += PAUSE[c];
  }
  return out;
}

export function revealDuration(text: string, charMs = CHAR_MS): number {
  const r = revealTimes(text, charMs);
  return r.length ? r[r.length - 1] : 0;
}

/** how many characters show `ms` into the reveal */
export function charsAt(text: string, ms: number, charMs = CHAR_MS): number {
  if (ms <= 0) return 0;
  const r = revealTimes(text, charMs);
  // binary search for the count of times <= ms
  let lo = 0, hi = r.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (r[mid] <= ms) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
