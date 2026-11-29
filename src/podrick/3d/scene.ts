/**
 * The three.js side of the 3D Podrick. Only ever loaded through a dynamic import, after first paint.
 */
import {
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  Texture,
  WebGLRenderer,
  type Material,
  type Object3D,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { HOP_TIME, IDLE_SPIN, hopHeight, relaxSpin } from './decide';

export interface Podrick3D {
  dispose(): void;
}

const TAP_MOVE = 6; // px
const TAP_MS = 300;

function parse(buf: ArrayBuffer): Promise<Object3D> {
  return new Promise((resolve, reject) => {
    new GLTFLoader().parse(buf, '', (g) => resolve(g.scene), reject);
  });
}

function disposeTree(root: Object3D) {
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry?.dispose();
    const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as Material[];
    for (const m of mats) {
      if (!m) continue;
      for (const v of Object.values(m)) if (v instanceof Texture) v.dispose();
      m.dispose();
    }
  });
}

/**
 * Parse the model, render it into `canvas` and wire up dragging. Resolves once the first frame is drawn,
 * so the caller can swap the 2D Podrick out without a blank moment.
 */
export async function mountPodrick3D(canvas: HTMLCanvasElement, model: ArrayBuffer, onTap?: () => void): Promise<Podrick3D> {
  const root = await parse(model);

  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  } catch (e) {
    disposeTree(root);
    throw e;
  }
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const scene = new Scene();
  scene.add(new HemisphereLight(0xfff4e0, 0x302820, 2.2));
  const sun = new DirectionalLight(0xffffff, 2);
  sun.position.set(1, 2, 3);
  scene.add(sun);

  const camera = new PerspectiveCamera(30, 1, 0.1, 50);
  camera.position.set(0, 0, 4.2);

  const spin = new Group(); // yaw
  const tilt = new Group(); // pitch nudge and the hop
  tilt.add(root);
  spin.add(tilt);
  scene.add(spin);

  const resize = () => {
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  resize();

  // ---- motion state ----
  let yaw = -0.35;
  let vel = IDLE_SPIN;
  let pitch = 0;
  let hopT = -1;
  let dragging = false;
  let lastX = 0, lastY = 0, lastT = 0, downX = 0, downY = 0, downT = 0;
  let pointerId: number | null = null;

  const onDown = (e: PointerEvent) => {
    if (pointerId !== null) return;
    pointerId = e.pointerId;
    canvas.setPointerCapture?.(e.pointerId);
    dragging = true;
    lastX = downX = e.clientX;
    lastY = downY = e.clientY;
    lastT = downT = performance.now();
    vel = 0;
    wake();
  };
  const onMove = (e: PointerEvent) => {
    if (!dragging || e.pointerId !== pointerId) return;
    const now = performance.now();
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    const dt = Math.max(1, now - lastT) / 1000;
    const k = 0.012; // radians per px
    yaw += dx * k;
    pitch = Math.max(-0.35, Math.min(0.35, pitch + dy * k * 0.5));
    vel = vel * 0.6 + ((dx * k) / dt) * 0.4; // smoothed fling speed
    lastX = e.clientX;
    lastY = e.clientY;
    lastT = now;
  };
  const onUp = (e: PointerEvent) => {
    if (e.pointerId !== pointerId) return;
    pointerId = null;
    dragging = false;
    if (performance.now() - lastT > 80) vel = 0; // held still before letting go: no fling
    vel = Math.max(-12, Math.min(12, vel));
    const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
    if (e.type === 'pointerup' && moved < TAP_MOVE && performance.now() - downT < TAP_MS) {
      hopT = 0;
      onTap?.();
    }
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);

  // ---- render loop, paused when hidden or off-screen ----
  let raf = 0;
  let prev = 0;
  let onScreen = true;
  let disposed = false;
  const frame = (t: number) => {
    raf = 0;
    if (disposed) return;
    const dt = prev ? Math.min(0.05, (t - prev) / 1000) : 0;
    prev = t;
    if (!dragging) {
      vel = relaxSpin(vel, dt);
      yaw += vel * dt;
      pitch *= Math.exp(-4 * dt);
    }
    let lift = 0, nod = 0;
    if (hopT >= 0) {
      hopT += dt;
      lift = hopHeight(hopT);
      nod = Math.sin((Math.PI * Math.min(hopT, HOP_TIME)) / HOP_TIME) * 0.12;
      if (hopT >= HOP_TIME) hopT = -1;
    }
    spin.rotation.y = yaw;
    tilt.rotation.x = pitch;
    tilt.rotation.z = nod;
    tilt.position.y = lift;
    renderer.render(scene, camera);
    schedule();
  };
  const running = () => !disposed && onScreen && document.visibilityState !== 'hidden';
  const schedule = () => {
    if (!raf && running()) raf = requestAnimationFrame(frame);
  };
  function wake() {
    prev = 0;
    schedule();
  }
  const onVis = () => (running() ? wake() : (cancelAnimationFrame(raf), (raf = 0)));
  document.addEventListener('visibilitychange', onVis);
  const io = typeof IntersectionObserver !== 'undefined'
    ? new IntersectionObserver((es) => {
        onScreen = es.some((x) => x.isIntersecting);
        onVis();
      })
    : null;
  io?.observe(canvas);
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { resize(); if (!raf) renderer.render(scene, camera); }) : null;
  ro?.observe(canvas);

  // the first frame, synchronously, so the caller can reveal the canvas straight away
  spin.rotation.y = yaw;
  renderer.render(scene, camera);
  schedule();

  return {
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(raf);
      raf = 0;
      document.removeEventListener('visibilitychange', onVis);
      io?.disconnect();
      ro?.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      disposeTree(scene);
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
