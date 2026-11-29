/**
 * Dotted cage outlines, drawn inset inside the squares (grid units: one square = 1).
 * Each boundary side of a cage square becomes a segment; at each end it stops short at a convex corner,
 * runs to the square's edge when the outline carries straight on, and pokes into the next square at a
 * concave corner, so the dotted lines join up like a printed killer grid.
 */
export function cagePath(cells: number[], inset = 0.1): string {
  const set = new Set(cells);
  const has = (r: number, c: number) => r >= 0 && r < 9 && c >= 0 && c < 9 && set.has(r * 9 + c);
  const d = inset;
  const parts: string[] = [];
  const f = (n: number) => +n.toFixed(3);
  for (const cell of cells) {
    const r = (cell / 9) | 0, c = cell % 9;
    // top side
    if (!has(r - 1, c)) {
      const y = r + d;
      const x0 = !has(r, c - 1) ? c + d : has(r - 1, c - 1) ? c - d : c;
      const x1 = !has(r, c + 1) ? c + 1 - d : has(r - 1, c + 1) ? c + 1 + d : c + 1;
      parts.push(`M${f(x0)} ${f(y)}H${f(x1)}`);
    }
    // bottom side
    if (!has(r + 1, c)) {
      const y = r + 1 - d;
      const x0 = !has(r, c - 1) ? c + d : has(r + 1, c - 1) ? c - d : c;
      const x1 = !has(r, c + 1) ? c + 1 - d : has(r + 1, c + 1) ? c + 1 + d : c + 1;
      parts.push(`M${f(x0)} ${f(y)}H${f(x1)}`);
    }
    // left side
    if (!has(r, c - 1)) {
      const x = c + d;
      const y0 = !has(r - 1, c) ? r + d : has(r - 1, c - 1) ? r - d : r;
      const y1 = !has(r + 1, c) ? r + 1 - d : has(r + 1, c - 1) ? r + 1 + d : r + 1;
      parts.push(`M${f(x)} ${f(y0)}V${f(y1)}`);
    }
    // right side
    if (!has(r, c + 1)) {
      const x = c + 1 - d;
      const y0 = !has(r - 1, c) ? r + d : has(r - 1, c + 1) ? r - d : r;
      const y1 = !has(r + 1, c) ? r + 1 - d : has(r + 1, c + 1) ? r + 1 + d : r + 1;
      parts.push(`M${f(x)} ${f(y0)}V${f(y1)}`);
    }
  }
  return parts.join('');
}
