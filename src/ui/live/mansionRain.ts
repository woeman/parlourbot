/**
 * Live rain over Will's crooked-mansion painting (art/scenes/splash.jpg, art/scenes/night.jpg, art/almanac/cover.jpg).
 *
 * A <canvas> laid exactly over the <img> (both object-fit: cover). Everything is placed in the painting's own
 * pixel space (the 1672x941 original), so it lines up whatever the crop or screen size:
 *   - three depth layers of rain, angled like the painted streaks (falling down and to the left, ~14 degrees)
 *   - small ring splashes on the puddles in the lane
 *   - a guttering flicker in the lit dormer window
 *   - the weathervane pigeon blinking now and then
 *   - a rare, distant lightning glow
 * Light on phones: drop count scales with area, DPR capped at 1.5, ~30fps on small screens, pauses when the tab is
 * hidden or the element is off screen. prefers-reduced-motion: draws nothing (the painting stays as it is).
 */

export interface MansionVariant {
  /** the part of the 1672x941 original this image file shows: [x, y, w, h] */
  crop: [number, number, number, number];
  /** keep rain inside the painted frame (framed variant only): inset in original px */
  rainClip?: [number, number, number, number];
}

/** art/scenes/splash.jpg and art/almanac/cover.jpg: the whole picture, brass border included */
export const MANSION_FRAMED: MansionVariant = { crop: [0, 0, 1672, 941], rainClip: [62, 46, 1548, 846] };
/** art/scenes/night.jpg: border cropped off */
export const MANSION_NIGHT: MansionVariant = { crop: [142, 52, 1388, 809] };

// landmarks in original-image pixels
const WINDOW = { x: 851, y: 441, rx: 16, ry: 26 };
const EYES = [
  { x: 1003.2, y: 68.8, rx: 5.6, ry: 3.2 },
  { x: 1019.8, y: 69.5, rx: 4.6, ry: 3.2 },
];
const PUDDLES = [
  { x: 385, y: 806, rx: 44, ry: 9 },
  { x: 470, y: 845, rx: 76, ry: 10 },
  { x: 660, y: 860, rx: 58, ry: 8 },
  { x: 1060, y: 864, rx: 34, ry: 6 },
];
const ANGLE = (14 * Math.PI) / 180; // painted streaks lean this far from vertical, falling to the left
const DX = -Math.sin(ANGLE);
const DY = Math.cos(ANGLE);

interface Drop { x: number; y: number; len: number; speed: number; layer: number }
interface Ring { x: number; y: number; t: number; max: number }

const LAYERS = [
  // far, mid, near: [length px, speed px/s, line width, alpha, share of drops]
  { len: 22, speed: 760, w: 0.7, a: 0.26, share: 0.5 },
  { len: 40, speed: 1150, w: 1.0, a: 0.34, share: 0.33 },
  { len: 70, speed: 1700, w: 1.5, a: 0.42, share: 0.17 },
];

export function startMansionRain(canvas: HTMLCanvasElement, variant: MansionVariant): () => void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};
  if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};

  let W = 0, H = 0, dpr = 1;
  // image-space -> canvas-space transform for object-fit: cover
  let s = 1, ox = 0, oy = 0;
  let drops: Drop[] = [];
  let rings: Ring[] = [];
  let raf = 0, last = 0, running = false, visible = true;
  let nextBlink = 2 + Math.random() * 4, blinkT = -1;
  let nextFlash = 8 + Math.random() * 14, flashT = -1;
  let flick = 0;
  const small = () => W * H < 500 * 500;

  const [cx, cy, cw, ch] = variant.crop;
  const map = (x: number, y: number) => [(x - cx) * s + ox, (y - cy) * s + oy] as const;

  function resize() {
    const r = canvas.getBoundingClientRect();
    W = Math.max(1, Math.round(r.width));
    H = Math.max(1, Math.round(r.height));
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    s = Math.max(W / cw, H / ch);
    ox = (W - cw * s) / 2;
    oy = (H - ch * s) / 2;
    // a proper downpour, but capped lower on small screens so phones stay cool
    const count = Math.round(Math.min(small() ? 300 : 750, Math.max(160, (W * H) / 1300)));
    drops = [];
    for (let i = 0; i < count; i++) drops.push(spawn(true));
  }

  function spawn(anywhere: boolean): Drop {
    const r = Math.random();
    const layer = r < LAYERS[0].share ? 0 : r < LAYERS[0].share + LAYERS[1].share ? 1 : 2;
    const k = Math.max(0.6, Math.min(1.4, s * 1.6)); // scale streaks a little with picture size
    return {
      x: Math.random() * (W + H * 0.3),
      y: anywhere ? Math.random() * H : -Math.random() * 60,
      len: LAYERS[layer].len * k * (0.7 + Math.random() * 0.6),
      speed: LAYERS[layer].speed * k * (0.85 + Math.random() * 0.3),
      layer,
    };
  }

  function clip() {
    if (!variant.rainClip) return;
    const [x, y, w, h] = variant.rainClip;
    const [a, b] = map(x, y);
    ctx!.beginPath();
    ctx!.rect(a, b, w * s, h * s);
    ctx!.clip();
  }

  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    const minStep = small() ? 1000 / 30 : 0;
    if (last && now - last < minStep) return;
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
    last = now;
    const c = ctx!;
    c.clearRect(0, 0, W, H);
    c.save();
    clip();

    // distant lightning: a soft cool glow high in the sky, two quick pulses
    nextFlash -= dt;
    if (nextFlash <= 0 && flashT < 0) { flashT = 0; nextFlash = 14 + Math.random() * 22; }
    if (flashT >= 0) {
      flashT += dt;
      const p = flashT < 0.12 ? flashT / 0.12 : flashT < 0.22 ? 1 - (flashT - 0.12) / 0.1 : flashT < 0.3 ? (flashT - 0.22) / 0.08 * 0.7 : Math.max(0, 0.7 - (flashT - 0.3) / 0.6);
      if (flashT > 0.9) flashT = -1;
      const [lx, ly] = map(cx + cw * 0.3, cy);
      const g = c.createRadialGradient(lx, ly, 0, lx, ly, Math.max(W, H) * 0.9);
      g.addColorStop(0, `rgba(225,232,240,${0.22 * p})`);
      g.addColorStop(1, 'rgba(225,232,240,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
    }

    // window: a candle guttering behind the glass
    flick += (Math.random() - 0.5) * dt * 6;
    flick = Math.max(-0.5, Math.min(0.5, flick * 0.96));
    {
      const [wx, wy] = map(WINDOW.x, WINDOW.y);
      const r = WINDOW.ry * s * 2.2;
      const a = 0.22 + flick * 0.2 + (Math.random() < 0.02 ? -0.08 : 0);
      const g = c.createRadialGradient(wx, wy, 0, wx, wy, r);
      g.addColorStop(0, `rgba(255,200,110,${Math.max(0, a)})`);
      g.addColorStop(1, 'rgba(255,200,110,0)');
      c.globalCompositeOperation = 'lighter';
      c.fillStyle = g;
      c.fillRect(wx - r, wy - r, r * 2, r * 2);
      c.globalCompositeOperation = 'source-over';
    }

    // rain
    for (const L of [0, 1, 2]) {
      const cfg = LAYERS[L];
      c.strokeStyle = `rgba(236,228,212,${cfg.a})`;
      c.lineWidth = cfg.w;
      c.lineCap = 'round';
      c.beginPath();
      for (const d of drops) {
        if (d.layer !== L) continue;
        d.x += DX * d.speed * dt;
        d.y += DY * d.speed * dt;
        if (d.y - d.len > H || d.x + d.len < 0) Object.assign(d, spawn(false));
        c.moveTo(d.x, d.y);
        c.lineTo(d.x - DX * d.len, d.y - DY * d.len);
      }
      c.stroke();
    }

    // puddle splashes: little rings that widen and fade
    if (rings.length < (small() ? 16 : 28) && Math.random() < dt * 40) {
      const p = PUDDLES[(Math.random() * PUDDLES.length) | 0];
      const ang = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random());
      rings.push({ x: p.x + Math.cos(ang) * p.rx * rr, y: p.y + Math.sin(ang) * p.ry * rr, t: 0, max: 5 + Math.random() * 6 });
    }
    c.lineWidth = Math.max(0.6, s * 1.1);
    rings = rings.filter((r) => {
      r.t += dt / 0.6;
      if (r.t >= 1) return false;
      const [x, y] = map(r.x, r.y);
      const rad = r.max * s * (0.3 + r.t);
      c.strokeStyle = `rgba(245,232,215,${0.75 * (1 - r.t)})`;
      c.beginPath();
      c.ellipse(x, y, rad, rad * 0.32, 0, 0, Math.PI * 2);
      c.stroke();
      return true;
    });
    c.restore();

    // the weathervane pigeon blinks (drawn outside the rain clip)
    nextBlink -= dt;
    if (nextBlink <= 0 && blinkT < 0) { blinkT = 0; nextBlink = 3 + Math.random() * 6; }
    if (blinkT >= 0) {
      blinkT += dt;
      if (blinkT > 0.16) blinkT = -1;
      else if (s * EYES[0].rx > 1.2) {
        for (const e of EYES) {
          const [x, y] = map(e.x, e.y);
          c.fillStyle = 'rgb(122,110,108)';
          c.beginPath();
          c.ellipse(x, y, e.rx * s * 0.95, e.ry * s * 0.95, 0, 0, Math.PI * 2);
          c.fill();
          c.strokeStyle = 'rgba(52,38,32,0.9)';
          c.lineWidth = Math.max(0.6, s * 1.1);
          c.beginPath();
          c.moveTo(x - e.rx * s * 0.9, y + e.ry * s * 0.1);
          c.quadraticCurveTo(x, y + e.ry * s * 0.7, x + e.rx * s * 0.9, y + e.ry * s * 0.1);
          c.stroke();
        }
      }
    }
  }

  function play() {
    if (running || !visible || document.hidden) return;
    running = true; last = 0; raf = requestAnimationFrame(frame);
  }
  function pause() {
    running = false; cancelAnimationFrame(raf);
  }
  const onVis = () => (document.hidden ? pause() : play());
  const ro = new ResizeObserver(() => resize());
  const io = new IntersectionObserver((es) => { visible = es[0]?.isIntersecting ?? true; visible ? play() : pause(); });

  resize();
  ro.observe(canvas);
  io.observe(canvas);
  document.addEventListener('visibilitychange', onVis);
  play();

  return () => {
    pause();
    ro.disconnect();
    io.disconnect();
    document.removeEventListener('visibilitychange', onVis);
  };
}
