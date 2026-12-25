import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Sound } from "./sound";

/** What a game can ask of the screen around it. */
export type Hooks = {
  sound: Sound;
  /** Stops the game for a question. `done` runs when play carries on. */
  ask(kind: "normal" | "hard", why: string, done: (right: boolean) => void): void;
  score(total: number): void;
  lives(left: number): void;
  /** A short word over the game, such as "Goal!". */
  say(text: string, good?: boolean): void;
  over(): void;
  calm: boolean;
};
export type Game = {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  /** `live` is false while waiting to start: things may move, but nothing can happen. */
  update(dt: number, live: boolean): void;
  /** Where things are, so tests can check there is always a way through. */
  peek?(): { x: number; y: number; lane: number; ahead: { kind: string; lane: number; z: number }[] };
  resize?(aspect: number): void;
  key?(code: string, down: boolean): void;
  /** Places run from 0 to 1 across and down the screen. */
  down?(x: number, y: number): void;
  move?(x: number, y: number): void;
  up?(x: number, y: number): void;
};
export type MakeGame = (hooks: Hooks) => Game;

// ── Drawing kit ──────────────────────────────────────────────────────────────

/** Bends the far end of the road without moving anything the rules look at. */
export const bend = { value: new THREE.Vector2(0, 0) };
function bendy<T extends THREE.Material>(material: T): T {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uBend = bend;
    shader.vertexShader = `uniform vec2 uBend;\n${shader.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\n float far = mvPosition.z * mvPosition.z;\n mvPosition.xy += uBend * far;\n gl_Position = projectionMatrix * mvPosition;")}`;
  };
  material.customProgramCacheKey = () => "bendy";
  return material;
}
export const paint = bendy(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
export const glow = bendy(new THREE.MeshBasicMaterial({ vertexColors: true }));

export type Part = { box?: [number, number, number]; tube?: [number, number, number, number?]; ball?: number; at?: [number, number, number]; turn?: [number, number, number]; color: string | number };
/** One coloured shape made of simple pieces, drawn in a single go. */
export function shape(parts: Part[]): THREE.BufferGeometry {
  const pieces = parts.map((p) => {
    const g = p.box ? new THREE.BoxGeometry(...p.box) : p.ball ? new THREE.IcosahedronGeometry(p.ball, 2) : new THREE.CylinderGeometry(p.tube![0], p.tube![1], p.tube![2], p.tube![3] ?? 12);
    const flat = g.index ? g.toNonIndexed() : g;
    if (p.turn) flat.rotateX(p.turn[0]).rotateY(p.turn[1]).rotateZ(p.turn[2]);
    if (p.at) flat.translate(...p.at);
    const c = new THREE.Color(p.color);
    const n = flat.attributes.position.count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
    flat.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    flat.deleteAttribute("uv");
    return flat;
  });
  const out = mergeGeometries(pieces)!;
  out.computeBoundingSphere();
  return out;
}
export function solid(parts: Part[] | THREE.BufferGeometry, material: THREE.Material = paint) {
  const mesh = new THREE.Mesh(Array.isArray(parts) ? shape(parts) : parts, material);
  mesh.frustumCulled = false; // bending happens on the graphics chip, so the box test would be wrong
  return mesh;
}
export function light(scene: THREE.Scene, sky: string, ground: string) {
  scene.add(new THREE.HemisphereLight(sky, ground, 2.1));
  const sun = new THREE.DirectionalLight("#fff4e0", 2);
  sun.position.set(-4, 9, 6);
  scene.add(sun);
}
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** Moves towards a value at the same pace whatever the frame rate. */
export const ease = (from: number, to: number, speed: number, dt: number) => mix(from, to, 1 - Math.exp(-speed * dt));
export const pick = <T>(items: readonly T[]) => items[(Math.random() * items.length) | 0];

// ── The loop ─────────────────────────────────────────────────────────────────

export type Phase = "ready" | "playing" | "held";
export class Stage {
  phase: Phase = "ready";
  private renderer: THREE.WebGLRenderer;
  private game: Game;
  private frame = 0;
  private last = 0;
  /** Eases back to full speed after a stop, so nobody is thrown straight in. */
  private pace = 1;
  private slow = 0;
  private counted = 0;
  private ratio: number;
  private watcher: ResizeObserver;
  private off = new AbortController();

  constructor(private canvas: HTMLCanvasElement, make: MakeGame, hooks: Hooks) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.ratio = Math.min(2, window.devicePixelRatio || 1);
    bend.value.set(0, 0);
    this.game = make(hooks);
    this.watcher = new ResizeObserver(() => this.fit());
    this.watcher.observe(canvas.parentElement!);
    this.fit();
    const signal = this.off.signal;
    const place = (e: PointerEvent): [number, number] => {
      const r = canvas.getBoundingClientRect();
      return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
    };
    canvas.addEventListener("pointerdown", (e) => {
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // The press ended already.
      }
      if (this.phase === "playing") this.game.down?.(...place(e));
    }, { signal });
    canvas.addEventListener("pointermove", (e) => this.phase === "playing" && this.game.move?.(...place(e)), { signal });
    for (const end of ["pointerup", "pointercancel"] as const) canvas.addEventListener(end, (e) => this.game.up?.(...place(e)), { signal });
    window.addEventListener("keydown", (e) => {
      if (this.phase !== "playing" || e.repeat || e.metaKey || e.ctrlKey) return;
      if (/^(Arrow|Space)/.test(e.code)) e.preventDefault();
      this.game.key?.(e.code, true);
    }, { signal });
    window.addEventListener("keyup", (e) => this.game.key?.(e.code, false), { signal });
    this.frame = requestAnimationFrame(this.tick);
  }
  private fit() {
    const { clientWidth: w, clientHeight: h } = this.canvas.parentElement!;
    if (!w || !h) return;
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(w, h, false);
    this.game.camera.aspect = w / h;
    this.game.resize?.(w / h);
    this.game.camera.updateProjectionMatrix();
  }
  private tick = (now: number) => {
    this.frame = requestAnimationFrame(this.tick);
    const real = (now - (this.last || now)) / 1000;
    this.last = now;
    const dt = Math.min(0.05, real);
    if (this.phase === "playing") {
      this.pace = Math.min(1, this.pace + dt * 1.3);
      this.game.update(dt * this.pace, true);
      this.watch(real);
    } else if (this.phase === "ready") this.game.update(dt, false);
    this.renderer.render(this.game.scene, this.game.camera);
  };
  /** On a device that can't keep up, a slightly softer picture beats a jerky one. */
  private watch(real: number) {
    this.counted++;
    if (real > 0.024) this.slow++;
    if (this.counted < 90) return;
    if (this.slow > 45 && this.ratio > 0.8) {
      this.ratio = Math.max(0.75, this.ratio * 0.75);
      this.fit();
    }
    this.counted = this.slow = 0;
  }
  play(gently: boolean) {
    this.phase = "playing";
    this.pace = gently ? 0.15 : 1;
    this.last = 0;
  }
  hold() {
    this.phase = "held";
  }
  dispose() {
    cancelAnimationFrame(this.frame);
    this.off.abort();
    this.watcher.disconnect();
    this.game.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.geometry.dispose();
    });
    this.renderer.dispose();
  }
}
