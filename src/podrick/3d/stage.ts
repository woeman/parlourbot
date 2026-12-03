/**
 * One WebGL context and one copy of the model for every 3D Podrick on screen (home hero, tutor in the bubble).
 * The renderer draws into its own hidden canvas; each view owns a plain 2D canvas, and every frame the stage
 * poses the shared model for a view, renders it into a corner of the hidden canvas and copies that onto the
 * view's canvas. Views come and go freely; the stage tears itself down a few seconds after the last one leaves.
 * Only ever loaded through a dynamic import.
 */
import {
  AnimationMixer,
  DirectionalLight,
  Group,
  HemisphereLight,
  LoopOnce,
  LoopRepeat,
  Mesh,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  Texture,
  WebGLRenderer,
  type AnimationAction,
  type AnimationClip,
  type Material,
  type Object3D,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { loadPodrickModel } from './b64';
import { isOneShot, resolveClips, type Gesture, type Pose3 } from './gestures';
import { dressModel, undressModel } from './outfit3d';
import { outfitStore } from '@/core/wardrobe';
import { outfitById } from '../outfits';

export interface ViewDriver {
  /** called once per drawn frame with seconds since the last one; returns the body pose */
  frame(dt: number): Pose3;
  /** frame him tighter (>1) or looser (<1) than the home screen does */
  zoom?: number;
}

export interface StageView {
  /** crossfade to the clip for a gesture; false when the model has no clip for it (use procedural motion) */
  playClip(g: Gesture): boolean;
  hasClip(g: Gesture): boolean;
  /** draw once now (e.g. after a resize) */
  draw(): void;
  /** keep the loop running (call when something starts moving) */
  wake(): void;
  dispose(): void;
}

interface ViewRec {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  driver: ViewDriver;
  mixer: AnimationMixer | null;
  actions: Map<Gesture, AnimationAction>;
  current: AnimationAction | null;
  onScreen: boolean;
  io: IntersectionObserver | null;
  onLost?: () => void;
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

const GRACE_MS = 4000;
const CROSSFADE = 0.25;

class Stage {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(30, 1, 0.1, 50);
  private spin = new Group();
  private tilt = new Group();
  private model: Object3D;
  private clips: AnimationClip[];
  private clipFor: Partial<Record<Gesture, string>>;
  private views = new Set<ViewRec>();
  private raf = 0;
  private prev = 0;
  private bufW = 0;
  private bufH = 0;
  private dead = false;
  private idleTimer: ReturnType<typeof setTimeout> | undefined;
  private onVis = () => (this.running() ? this.wake() : this.pause());
  private offOutfit: () => void;

  constructor(model: Object3D, clips: AnimationClip[]) {
    this.model = model;
    this.clips = clips;
    this.clipFor = resolveClips(clips.map((c) => c.name));
    const canvas = document.createElement('canvas');
    this.renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.setPixelRatio(1); // we size the buffer in device pixels ourselves
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lose();
    });
    this.scene.add(new HemisphereLight(0xfff4e0, 0x302820, 2.2));
    const sun = new DirectionalLight(0xffffff, 2);
    sun.position.set(1, 2, 3);
    this.scene.add(sun);
    this.camera.position.set(0, 0, 4.2);
    this.tilt.add(model);
    this.spin.add(this.tilt);
    this.scene.add(this.spin);
    document.addEventListener('visibilitychange', this.onVis);
    // his waistcoat follows today's outfit (src/podrick/outfits.ts)
    dressModel(model, outfitById(outfitStore.get()));
    this.offOutfit = outfitStore.subscribe((id) => {
dressModel(this.model, outfitById(id));
      for (const v of this.views) this.drawView(v, 0);
    });
  }

  get alive() {
    return !this.dead;
  }

  addView(canvas: HTMLCanvasElement, driver: ViewDriver, onLost?: () => void): StageView {
    if (this.dead) throw new Error('stage is gone');
    clearTimeout(this.idleTimer);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no 2d context');
    const rec: ViewRec = { canvas, ctx, driver, mixer: null, actions: new Map(), current: null, onScreen: true, io: null, onLost };
    if (this.clips.length) rec.mixer = new AnimationMixer(this.model);
    if (typeof IntersectionObserver !== 'undefined') {
      rec.io = new IntersectionObserver((es) => {
        rec.onScreen = es.some((x) => x.isIntersecting);
        if (rec.onScreen) this.wake();
      });
      rec.io.observe(canvas);
    }
    this.views.add(rec);
    // first frame now, so the caller can swap out the 2D Podrick without a blank moment
    this.drawView(rec, 0);
    this.wake();
    const self = this;
    return {
      playClip(g) {
        return self.playClip(rec, g);
      },
      hasClip(g) {
        return !!self.clipFor[g];
      },
      draw() {
        self.drawView(rec, 0);
      },
      wake() {
        self.wake();
      },
      dispose() {
        self.removeView(rec);
      },
    };
  }

  private playClip(rec: ViewRec, g: Gesture): boolean {
    const name = this.clipFor[g];
    if (!rec.mixer || !name) return false;
    let a = rec.actions.get(g);
    if (!a) {
      const clip = this.clips.find((c) => c.name === name)!;
      a = rec.mixer.clipAction(clip);
      if (isOneShot(g) || g === 'point') {
        a.setLoop(LoopOnce, 1);
        a.clampWhenFinished = true;
      } else a.setLoop(LoopRepeat, Infinity);
      rec.actions.set(g, a);
    }
    if (rec.current === a) {
      if (isOneShot(g)) a.reset().play();
      return true;
    }
    a.reset().setEffectiveWeight(1).play();
    if (rec.current) rec.current.crossFadeTo(a, CROSSFADE, false);
    else a.fadeIn(CROSSFADE);
    rec.current = a;
    return true;
  }

  private removeView(rec: ViewRec) {
    if (!this.views.delete(rec)) return;
    rec.io?.disconnect();
    rec.mixer?.stopAllAction();
    if (rec.mixer) rec.mixer.uncacheRoot(this.model);
    if (!this.views.size) {
      this.pause();
      this.idleTimer = setTimeout(() => this.destroy(), GRACE_MS);
    }
  }

  private running() {
    return !this.dead && document.visibilityState !== 'hidden' && [...this.views].some((v) => v.onScreen);
  }
  wake() {
    if (!this.raf && this.running()) {
      this.prev = 0;
      this.raf = requestAnimationFrame(this.loop);
    }
  }
  private pause() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }
  private loop = (t: number) => {
    this.raf = 0;
    if (this.dead) return;
    const dt = this.prev ? Math.min(0.05, (t - this.prev) / 1000) : 0;
    this.prev = t;
    for (const v of this.views) if (v.onScreen) this.drawView(v, dt);
    if (this.running()) this.raf = requestAnimationFrame(this.loop);
  };

  private drawView(v: ViewRec, dt: number) {
    if (this.dead) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = v.canvas.clientWidth || 1;
    const ch = v.canvas.clientHeight || 1;
    const w = Math.max(1, Math.round(cw * dpr));
    const h = Math.max(1, Math.round(ch * dpr));
    if (v.canvas.width !== w || v.canvas.height !== h) {
      v.canvas.width = w;
      v.canvas.height = h;
    }
    // the shared buffer only ever grows, so views of different sizes do not reallocate it every frame
    if (w > this.bufW || h > this.bufH) {
      this.bufW = Math.max(this.bufW, w);
      this.bufH = Math.max(this.bufH, h);
      this.renderer.setSize(this.bufW, this.bufH, false);
    }
    const p = v.driver.frame(dt);
    v.mixer?.update(dt);
    this.spin.rotation.y = p.yaw;
    this.tilt.rotation.x = p.pitch;
    this.tilt.rotation.z = p.roll;
    this.tilt.position.y = p.lift;
    this.tilt.scale.set(p.sx, p.sy, p.sx);
    this.camera.position.z = 4.2 / (v.driver.zoom ?? 1);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    // render into the bottom-left w x h corner, then copy that corner across (WebGL's origin is bottom-left)
    this.renderer.setViewport(0, 0, w, h);
    this.renderer.setScissor(0, 0, w, h);
    this.renderer.setScissorTest(true);
    this.renderer.render(this.scene, this.camera);
    v.ctx.clearRect(0, 0, w, h);
    v.ctx.drawImage(this.renderer.domElement, 0, this.bufH - h, w, h, 0, 0, w, h);
  }

  private lose() {
    const lost = [...this.views];
    this.destroy();
    for (const v of lost) v.onLost?.();
  }

  destroy() {
    if (this.dead) return;
    this.dead = true;
    this.pause();
    clearTimeout(this.idleTimer);
    document.removeEventListener('visibilitychange', this.onVis);
    this.offOutfit();
    undressModel(this.model);
    for (const v of this.views) {
      v.io?.disconnect();
      v.mixer?.stopAllAction();
    }
    this.views.clear();
    disposeTree(this.scene);
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    if (stageP && current === this) {
      stageP = null;
      current = null;
    }
  }
}

function parse(buf: ArrayBuffer): Promise<{ scene: Object3D; animations: AnimationClip[] }> {
  return new Promise((resolve, reject) => {
    new GLTFLoader().parse(buf, '', (g) => resolve({ scene: g.scene, animations: g.animations ?? [] }), reject);
  });
}

let stageP: Promise<Stage> | null = null;
let current: Stage | null = null;

/** The shared stage, loading three.js's renderer and the model once. Rejects when WebGL or the model fails. */
export function getStage(model?: ArrayBuffer): Promise<Stage> {
  if (current && !current.alive) {
    current = null;
    stageP = null;
  }
  if (!stageP) {
    stageP = (model ? Promise.resolve(model) : loadPodrickModel())
      .then(parse)
      .then(({ scene, animations }) => {
        try {
          current = new Stage(scene, animations);
          return current;
        } catch (e) {
          disposeTree(scene);
          throw e;
        }
      })
      .catch((e) => {
        stageP = null;
        current = null;
        throw e;
      });
  }
  return stageP;
}

/** the stage if it is already up (lets a new view draw synchronously, with no 2D flash) */
export function stageNow(): Stage | null {
  return current && current.alive ? current : null;
}

export type { Stage };
