/**
 * The home-screen Podrick, filmed: the idle loop plays forever and a gesture is crossfaded over it now and then,
 * on a tap, or when a room is pointed at. No three.js: one small WebGL quad composites the packed clips
 * (colour in the top half of each frame, alpha in the bottom half; see clips.ts) and recolours the waistcoat for
 * the current outfit, the same way the painted poses are dressed (src/podrick/dress.ts).
 *
 * Two <video> elements: the idle loop, and one for whichever gesture is playing (clips are fetched once as
 * blobs, so a gesture starts without a network trip and the whole thing works offline). Rendering stops while
 * he is off screen or the tab is hidden. Anything failing (no WebGL, autoplay refused, say in Low Power Mode)
 * rejects, and the caller falls back to the 3D or the drawn Podrick.
 */
import { outfitStore } from '@/core/wardrobe';
import { outfitById } from '../outfits';
import { greetingContext, onPodrickCue } from '../3d/cues';
import { FADE_OUT, GESTURES, ROOM_GESTURE, DOZE, clipPath, gapAfter, gestureMix, nextGesture, openingGesture, tapGesture, type ClipId } from './clips';

export interface VideoPodrick {
  dispose(): void;
}

const VS = `attribute vec2 p; varying vec2 uv;
void main(){ uv = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5); gl_Position = vec4(p, 0.0, 1.0); }`;

// colour in v 0..0.5, alpha in v 0.5..1; uv.y runs 0 (top) to 1 (bottom) over the visible half
const FS = `precision mediump float;
varying vec2 uv;
uniform sampler2D tA; uniform sampler2D tB; uniform float mixB;
uniform float dress; uniform vec3 coat; uniform float halfTexel;
vec3 rgb2hsl(vec3 c){
  float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)); float l = (mx + mn) * 0.5;
  if (mx - mn < 1e-4) return vec3(0.0, 0.0, l);
  float d = mx - mn; float s = l > 0.5 ? d / (2.0 - mx - mn) : d / (mx + mn); float h;
  if (mx == c.r) h = (c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0); else if (mx == c.g) h = (c.b - c.r) / d + 2.0; else h = (c.r - c.g) / d + 4.0;
  return vec3(h * 60.0, s, l);
}
vec3 hsl2rgb(vec3 hsl){
  vec3 k = mod(vec3(0.0, 8.0, 4.0) + hsl.x / 30.0, 12.0); float a = hsl.y * min(hsl.z, 1.0 - hsl.z);
  return hsl.z - a * max(vec3(-1.0), min(k - 3.0, min(9.0 - k, vec3(1.0))));
}
vec4 px(sampler2D t){
  vec3 c = texture2D(t, vec2(uv.x, min(uv.y * 0.5, 0.5 - halfTexel))).rgb;
  float a = texture2D(t, vec2(uv.x, max(0.5 + uv.y * 0.5, 0.5 + halfTexel))).g;
  a = clamp((a - 0.04) / 0.92, 0.0, 1.0);
  return vec4(min(c, vec3(a)), a);
}
void main(){
  vec4 o = mix(px(tA), px(tB), mixB);
  if (dress > 0.5 && o.a > 0.04) {
    vec3 c = o.rgb / o.a; vec3 hsl = rgb2hsl(c);
    float dh = min(abs(hsl.x - 350.0), 360.0 - abs(hsl.x - 350.0));
    float fy = (uv.y - 0.04) / 0.92;
    float band = smoothstep(0.12, 0.2, fy) * (1.0 - smoothstep(0.82, 0.88, fy));
    float w = (1.0 - smoothstep(12.0, 22.0, dh)) * smoothstep(0.14, 0.26, hsl.y) * (1.0 - smoothstep(0.5, 0.62, hsl.z)) * band;
    vec3 n = hsl2rgb(vec3(coat.x, min(1.0, hsl.y * coat.y / 0.42), min(1.0, hsl.z * coat.z / 0.33)));
    o.rgb = mix(c, n, w) * o.a;
  }
  gl_FragColor = o;
}`;

function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`shader: ${gl.getShaderInfoLog(s)}`);
  return s;
}

const blobs = new Map<ClipId, Promise<string>>();
/** a clip as a blob URL, fetched once per page (the service worker or the single-file shim serves it offline) */
function clipUrl(c: ClipId): Promise<string> {
  let p = blobs.get(c);
  if (!p) {
    p = fetch(clipPath(c))
      .then((r) => {
        if (!r.ok) throw new Error(`${c}: ${r.status}`);
        return r.blob();
      })
      .then((b) => URL.createObjectURL(b.type ? b : new Blob([b], { type: 'video/mp4' })));
    p.catch(() => blobs.delete(c));
    blobs.set(c, p);
  }
  return p;
}

function makeVideo(loop: boolean): HTMLVideoElement {
  const v = document.createElement('video');
  v.muted = true;
  v.defaultMuted = true;
  v.playsInline = true;
  v.setAttribute('playsinline', '');
  v.setAttribute('muted', '');
  v.loop = loop;
  v.preload = 'auto';
  v.disablePictureInPicture = true;
  return v;
}

const until = (v: HTMLVideoElement, ev: string, ms = 8000) =>
  new Promise<void>((res, rej) => {
    const t = setTimeout(() => { off(); rej(new Error(`timed out waiting for ${ev}`)); }, ms);
    const ok = () => { off(); res(); };
    const bad = () => { off(); rej(new Error(`video error ${v.error?.code ?? ''}`)); };
    const off = () => { clearTimeout(t); v.removeEventListener(ev, ok); v.removeEventListener('error', bad); };
    v.addEventListener(ev, ok);
    v.addEventListener('error', bad);
  });

const TAP_MOVE = 8;
const TAP_MS = 350;

export async function mountVideoPodrick(canvas: HTMLCanvasElement): Promise<VideoPodrick> {
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'low-power' }) as WebGLRenderingContext | null;
  if (!gl) throw new Error('no WebGL');
  const prog = gl.createProgram()!;
  gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VS));
  gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('link failed');
  gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const tex = [0, 1].map((unit) => {
    const t = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    return t;
  });
  const U = (n: string) => gl.getUniformLocation(prog, n);
  gl.uniform1i(U('tA'), 0);
  gl.uniform1i(U('tB'), 1);
  const uMix = U('mixB'), uDress = U('dress'), uCoat = U('coat'), uHalf = U('halfTexel');
  const setOutfit = (id: string | null) => {
    const o = outfitById(id);
    gl.uniform1f(uDress, o.coat ? 1 : 0);
    if (o.coat) gl.uniform3f(uCoat, o.coat.h, o.coat.s, o.coat.l);
  };
  setOutfit(outfitStore.get());

  const idle = makeVideo(true);
  const gest = makeVideo(false);
  try {
    idle.src = await clipUrl('idle');
    await until(idle, 'loadeddata');
    await idle.play(); // rejects when autoplay is refused (Low Power Mode, say): the caller falls back
  } catch (e) {
    idle.removeAttribute('src');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    throw e;
  }
  canvas.width = idle.videoWidth;
  canvas.height = idle.videoHeight / 2;
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.uniform1f(uHalf, 0.5 / idle.videoHeight);

  let disposed = false;
  let have: ClipId[] = [];
  let playing: ClipId | null = null;
  let prev: ClipId | null = null;
  let gestReady = false;
  let idleResumed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lastTouch = performance.now();
  let dozedThisStretch = false;
  let lastRoom = 0;
  let visible = true;
  let raf = 0;
  let lastIdleT = -1, lastGestT = -1;
  let gen = 0;

  const upload = (unit: number, v: HTMLVideoElement) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex[unit]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, v);
  };
  // Only touch the GPU when there is something new to show. A video's currentTime moves on every animation
  // frame, not just when a new picture is decoded, so watching it re-uploaded each 24 fps frame two or three
  // times and redrew 60 times a second. requestVideoFrameCallback says when a frame really arrived.
  type VfcVideo = HTMLVideoElement & { requestVideoFrameCallback?(cb: () => void): number };
  // (Trusted only once it has actually fired, in case a browser never calls it for a video that isn't in the page.)
  const fresh = [true, true];
  let vfc = false;
  const watchFrames = (unit: number, v: VfcVideo) => {
    if (!v.requestVideoFrameCallback) return;
    const on = () => { vfc = true; fresh[unit] = true; if (!disposed) v.requestVideoFrameCallback!(on); };
    v.requestVideoFrameCallback(on);
  };
  watchFrames(0, idle);
  watchFrames(1, gest);
  let lastMix = -1;
  let redraw = true;
  const newFrame = (unit: number, v: HTMLVideoElement, lastT: number) => {
    if (v.readyState < 2) return false;
    if (vfc) { const f = fresh[unit]; fresh[unit] = false; return f; }
    return v.currentTime !== lastT;
  };
  const draw = () => {
    raf = 0;
    if (disposed || !visible) return;
    let m = 0;
    let changed = redraw;
    redraw = false;
    if (playing && gestReady) {
      const dur = gest.duration;
      m = gestureMix(gest.currentTime, dur);
      // near the end, restart the idle loop: its first frames are the gesture's last ones
      if (!idleResumed && dur - gest.currentTime <= FADE_OUT + 0.06) {
        idleResumed = true;
        idle.currentTime = 0;
        idle.play().catch(() => {});
      }
      if (m >= 1 && !idle.paused && !idleResumed) idle.pause(); // save decoding while he gestures
      if (newFrame(1, gest, lastGestT)) { upload(1, gest); lastGestT = gest.currentTime; changed = true; }
      if (gest.ended) finish();
    }
    if (m < 1 && newFrame(0, idle, lastIdleT)) { upload(0, idle); lastIdleT = idle.currentTime; changed = true; }
    if (m !== lastMix) { lastMix = m; changed = true; }
    if (changed) {
      gl.uniform1f(uMix, m);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    raf = requestAnimationFrame(draw);
  };
  const kick = () => { if (!raf && visible && !disposed) raf = requestAnimationFrame(draw); };

  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const quietFor = (performance.now() - lastTouch) / 1000;
      const c = nextGesture({ have, prev, quietFor, dozedThisStretch }, Math.random);
      if (c) perform(c); else schedule();
    }, gapAfter(Math.random) * 1000);
  };
  const finish = () => {
    playing = null;
    gestReady = false;
    gest.pause();
    if (idle.paused) idle.play().catch(() => {});
    const q = queued;
    queued = null;
    if (q && have.includes(q)) setTimeout(() => { if (!playing) perform(q); }, 120);
    else schedule();
  };
  /** asked for during another gesture: done next, rather than cutting the current one off */
  let queued: ClipId | null = null;
  const ask = (c: ClipId | null) => {
    if (!c) return;
    if (busy()) { if (playing !== c) queued = c; }
    else perform(c);
  };
  const perform = async (c: ClipId) => {
    if (disposed || !have.includes(c)) return;
    clearTimeout(timer);
    const my = ++gen;
    playing = c;
    prev = c;
    gestReady = false;
    idleResumed = false;
    if (c === DOZE) dozedThisStretch = true;
    try {
      const url = await clipUrl(c);
      if (my !== gen || disposed) return;
      if (gest.src !== url) { gest.src = url; await until(gest, 'loadeddata'); }
      else gest.currentTime = 0;
      if (my !== gen || disposed) return;
      if (idle.paused) idle.play().catch(() => {});
      await gest.play();
      if (my !== gen || disposed) return;
      lastGestT = -1;
      gestReady = true;
      kick();
    } catch {
      if (my === gen) { have = have.filter((x) => x !== c); finish(); }
    }
  };
  /** interrupt politely: only start a new gesture once the current one has nearly finished fading in */
  const busy = () => playing !== null;
  const touched = () => { lastTouch = performance.now(); dozedThisStretch = false; };

  // fetch the gestures in the background, one at a time, so the idle loop gets the bandwidth first
  (async () => {
    for (const c of GESTURES) {
      if (disposed) return;
      try { await clipUrl(c); have = [...have, c]; } catch { /* a missing clip is simply never played */ }
      if (have.length === 1 && !playing) {
        const g = greetingContext();
        const open = openingGesture({ ...g, now: Date.now() });
        setTimeout(() => { if (!playing) { if (have.includes(open)) perform(open); else schedule(); } }, 600);
      }
    }
  })();

  const offCue = onPodrickCue((cue) => {
    touched();
    const now = performance.now();
    if (cue === 'room' && now - lastRoom > 2500 && have.includes(ROOM_GESTURE) && playing !== ROOM_GESTURE) {
      lastRoom = now;
      ask(ROOM_GESTURE);
    }
  });
  const offOutfit = outfitStore.subscribe((id) => { setOutfit(id); lastIdleT = -1; redraw = true; kick(); });

  let downX = 0, downY = 0, downT = 0, pid: number | null = null;
  const onDown = (e: PointerEvent) => { pid = e.pointerId; downX = e.clientX; downY = e.clientY; downT = performance.now(); };
  const onUp = (e: PointerEvent) => {
    if (e.pointerId !== pid) return;
    pid = null;
    touched();
    if (Math.hypot(e.clientX - downX, e.clientY - downY) < TAP_MOVE && performance.now() - downT < TAP_MS && !queued) {
      ask(tapGesture(have, prev, Math.random));
    }
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointerup', onUp);

  const setVisible = (v: boolean) => {
    visible = v && document.visibilityState === 'visible';
    if (!visible) {
      idle.pause();
      gest.pause();
      clearTimeout(timer);
    } else {
      if (playing && gestReady) gest.play().catch(() => finish());
      if (!playing || idleResumed || gestureMix(gest.currentTime, gest.duration) < 1) idle.play().catch(() => {});
      if (!playing) schedule();
      kick();
    }
  };
  let onScreen = true;
  const io = typeof IntersectionObserver !== 'undefined'
    ? new IntersectionObserver((es) => { onScreen = es[es.length - 1].isIntersecting; setVisible(onScreen); })
    : null;
  io?.observe(canvas);
  const onVis = () => setVisible(onScreen);
  document.addEventListener('visibilitychange', onVis);
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());

  // first frame on screen before the caller swaps the drawn Podrick out
  await new Promise<void>((res) => {
    const first = () => { draw(); res(); };
    let done = false;
    const once = () => { if (!done) { done = true; first(); } };
    if ('requestVideoFrameCallback' in idle) (idle as HTMLVideoElement & { requestVideoFrameCallback(cb: () => void): number }).requestVideoFrameCallback(once);
    else requestAnimationFrame(once);
    setTimeout(once, 500);
  });

  return {
    dispose() {
      if (disposed) return;
      disposed = true;
      gen++;
      clearTimeout(timer);
      cancelAnimationFrame(raf);
      offCue();
      offOutfit();
      io?.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointerup', onUp);
      for (const v of [idle, gest]) { v.pause(); v.removeAttribute('src'); v.load(); }
      for (const t of tex) gl.deleteTexture(t);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
