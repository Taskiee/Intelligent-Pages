import * as THREE from "three";
import { makeRoad, makeSparks } from "./road";
import { ease, pick, shape, solid, type Hooks, type MakeGame, type Part } from "./stage";

const LANE = 2.5;
const GRAVITY = 36;
const JUMP = 11.6;
const SLIDE = 0.62;
type Kind = "shelf" | "hurdle" | "banner";
// Things from a campus: bookshelves to dodge, desks to jump, banners to slide under.
const spines = ["#d9534f", "#4b86d9", "#f0b43c", "#46a078", "#8d63c9"];
const shelf: Part[] = [{ box: [2.1, 3, 0.9], at: [0, 1.5, 0], color: "#8b5a34" }, ...[0.55, 1.45, 2.35].flatMap((y) => Array.from({ length: 6 }, (_, i): Part => ({ box: [0.26, 0.66, 0.1], at: [-0.78 + i * 0.31, y, 0.46], color: spines[(i + Math.round(y * 2)) % 5] })))];
const hurdle: Part[] = [{ box: [2.1, 0.14, 1], at: [0, 0.92, 0], color: "#e9a15b" }, { box: [0.14, 0.9, 0.9], at: [-0.9, 0.45, 0], color: "#5d6675" }, { box: [0.14, 0.9, 0.9], at: [0.9, 0.45, 0], color: "#5d6675" }, { box: [0.7, 0.14, 0.5], at: [-0.3, 1.05, 0], color: "#4b86d9" }, { box: [0.6, 0.12, 0.45], at: [-0.25, 1.17, 0], color: "#d9534f" }];
const banner: Part[] = [{ box: [0.16, 3.1, 0.16], at: [-1.12, 1.55, 0], color: "#5d6675" }, { box: [0.16, 3.1, 0.16], at: [1.12, 1.55, 0], color: "#5d6675" }, { box: [2.2, 1.5, 0.14], at: [0, 2.05, 0], color: "#7a5cff" }, { box: [2.2, 0.22, 0.16], at: [0, 1.36, 0], color: "#ffce3a" }, { box: [1.2, 0.18, 0.17], at: [0, 2.2, 0], color: "#ffffff" }];

export const runner: MakeGame = (hooks: Hooks) => {
  const road = makeRoad({ half: 4.1, road: "#d9c7a6", edge: "#b1895c", grass: "#86c96e", lines: [-LANE / 2, LANE / 2], calm: hooks.calm });
  const { scene } = road;
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 240);
  const sparks = makeSparks(scene);

  const me = new THREE.Group();
  const body = new THREE.Group();
  const limb = (parts: Part[], px: number, y: number) => {
    const g = new THREE.Group();
    g.position.set(px, y, 0);
    g.add(solid(parts));
    body.add(g);
    return g;
  };
  body.add(solid([
    { box: [0.62, 0.72, 0.36], at: [0, 1.12, 0], color: "#ffb02e" }, { box: [0.56, 0.62, 0.26], at: [0, 1.16, 0.3], color: "#3a63c9" }, { box: [0.4, 0.2, 0.08], at: [0, 1.02, 0.46], color: "#2b4a99" },
    { box: [0.46, 0.44, 0.42], at: [0, 1.76, 0], color: "#c98a5e" }, { box: [0.52, 0.2, 0.48], at: [0, 2, 0], color: "#2c2320" }, { box: [0.52, 0.3, 0.14], at: [0, 1.84, 0.2], color: "#2c2320" }, { box: [0.58, 0.1, 0.1], at: [0, 1.98, -0.2], color: "#e8483f" },
  ]));
  const leg: Part[] = [{ box: [0.23, 0.62, 0.25], at: [0, -0.3, 0], color: "#30405f" }, { box: [0.25, 0.16, 0.42], at: [0, -0.68, -0.07], color: "#ffffff" }];
  const arm: Part[] = [{ box: [0.18, 0.36, 0.2], at: [0, -0.16, 0], color: "#ffb02e" }, { box: [0.15, 0.3, 0.17], at: [0, -0.46, 0], color: "#c98a5e" }];
  const [legL, legR, armL, armR] = [limb(leg, -0.17, 0.77), limb(leg, 0.17, 0.77), limb(arm, -0.41, 1.44), limb(arm, 0.41, 1.44)];
  me.add(body);
  const shadow = solid([{ tube: [0.5, 0.5, 0.02, 16], color: "#8f8068" }]);
  scene.add(me, shadow);

  const shapes: Record<Kind, THREE.BufferGeometry> = { shelf: shape(shelf), hurdle: shape(hurdle), banner: shape(banner) };
  const things = Array.from({ length: 30 }, () => {
    const mesh = solid(shapes.shelf);
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, kind: "shelf" as Kind, lane: 0 };
  });

  let [lane, x, y, vy, slide, wantJump] = [0, 0, 0, 0, 0, 0];
  let [speed, far, score, lives, gap, safe, shake, stride] = [0, 0, 0, 3, 34, 0, 0, 0];
  let begun = false;
  let press: { x: number; y: number } | null = null;
  const add = (n: number) => hooks.score(Math.floor((score += n)));

  function step(by: number) {
    const to = Math.max(-1, Math.min(1, lane + by));
    if (to !== lane) hooks.sound.play("slide");
    lane = to;
  }
  function jump() {
    // Pressed a moment before landing still counts.
    wantJump = 0.16;
    slide = 0;
  }
  function duck() {
    if (y > 0) vy = -18;
    if (slide <= 0) hooks.sound.play("slide");
    slide = SLIDE;
  }
  function row(z = -150) {
    const easy = far < 120;
    const kinds = [-1, 0, 1].map((): Kind | null => {
      const r = Math.random();
      return r < (easy ? 0.5 : 0.24) ? null : r < 0.56 ? "shelf" : r < 0.8 ? "hurdle" : "banner";
    });
    // A lane that can be passed always stays open.
    if (kinds.filter((k) => k === "shelf").length === 3) kinds[(Math.random() * 3) | 0] = pick([null, "hurdle", "banner"] as const);
    if (!kinds.some(Boolean)) kinds[(Math.random() * 3) | 0] = "shelf";
    kinds.forEach((kind, i) => {
      const t = kind && things.find((o) => !o.mesh.visible);
      if (!t) return;
      t.kind = kind;
      t.lane = i - 1;
      t.mesh.geometry = shapes[kind];
      t.mesh.position.set((i - 1) * LANE, 0, z);
      t.mesh.visible = true;
    });
    const open = kinds.flatMap((k, i) => (k === "shelf" ? [] : [{ k, lane: i - 1 }]));
    const c = pick(open);
    if (Math.random() < 0.75) for (let i = -2; i <= 2; i++) road.coin(c.lane * LANE, c.k === "hurdle" ? 2.3 - i * i * 0.28 : c.k === "banner" ? 0.55 : 0.9, z + i * 2.1);
  }

  return {
    scene, camera,
    peek: () => ({ x, y, lane, ahead: things.filter((t) => t.mesh.visible).map((t) => ({ kind: t.kind, lane: t.lane, z: t.mesh.position.z })) }),
    resize(aspect) {
      camera.fov = aspect < 0.8 ? 72 : 58;
    },
    key(code, down) {
      if (!down) return;
      if (/^(ArrowLeft|KeyA)$/.test(code)) step(-1);
      if (/^(ArrowRight|KeyD)$/.test(code)) step(1);
      if (/^(ArrowUp|KeyW|Space)$/.test(code)) jump();
      if (/^(ArrowDown|KeyS)$/.test(code)) duck();
    },
    down: (px, py) => (press = { x: px, y: py }),
    /** Acts as soon as the finger has clearly moved, without waiting for it to lift. */
    move(px, py) {
      if (!press) return;
      const dx = (px - press.x) * camera.aspect;
      const dy = py - press.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 0.045) return;
      if (Math.abs(dx) > Math.abs(dy)) step(Math.sign(dx));
      else if (dy < 0) jump();
      else duck();
      press = null;
    },
    up: () => (press = null),
    update(dt, live) {
      speed = ease(speed, live ? Math.min(30, 14.5 + far / 130) : 9, 2.2, dt);
      const by = speed * dt;
      road.roll(by, dt);
      wantJump -= dt;
      if (y === 0 && wantJump > 0) {
        vy = JUMP;
        wantJump = 0;
        hooks.sound.play("jump");
      }
      vy -= GRAVITY * dt;
      const before = y;
      y = Math.max(0, y + vy * dt);
      if (y === 0) {
        if (before > 0) sparks.burst(x, 0.1, 0, ["#e9dcc0", "#cbb68e"], 5, 3);
        vy = 0;
      }
      slide = Math.max(0, slide - dt);
      safe = Math.max(0, safe - dt);
      x = ease(x, lane * LANE, 15, dt);
      stride += by * 1.25;
      const swing = y > 0 ? 0.9 : Math.sin(stride) * 1.05;
      const low = slide > 0 && y < 0.3;
      legL.rotation.x = low ? -1.3 : swing;
      legR.rotation.x = low ? -1.1 : -swing;
      armL.rotation.x = low ? -2.6 : -swing;
      armR.rotation.x = low ? -2.6 : swing;
      body.rotation.x = ease(body.rotation.x, low ? 1.25 : -0.1, 18, dt);
      body.position.y = low ? 0.28 : Math.abs(Math.sin(stride)) * 0.07;
      me.position.set(x, y, 0);
      me.rotation.z = (x - lane * LANE) * 0.1;
      me.rotation.y = (x - lane * LANE) * 0.22;
      me.visible = !(safe > 0 && Math.floor(safe * 12) % 2);
      shadow.position.set(x, 0.015, 0);
      shadow.scale.setScalar(Math.max(0.45, 1 - y * 0.25));
      sparks.update(dt);
      shake = Math.max(0, shake - dt * 2.4);
      const jolt = hooks.calm ? 0 : shake * 0.3;
      camera.position.set(x * 0.62 + (Math.random() - 0.5) * jolt, 3.7 + y * 0.22 + (Math.random() - 0.5) * jolt, 6.6);
      camera.lookAt(x * 0.7, 1.5, -7);
      for (const t of things) {
        if (!t.mesh.visible) continue;
        t.mesh.position.z += by;
        if (t.mesh.position.z > 8) t.mesh.visible = false;
      }
      if (!live) return;
      if (!begun) {
        begun = true;
        [-45, -66, -87, -108, -129].forEach((z) => row(z));
        gap = 0;
      }
      far += by;
      add(by * 0.8);
      gap -= by;
      if (gap <= 0) {
        row();
        gap = speed * 0.98 + 3;
      }
      for (const c of road.coins) if (c.visible && Math.abs(c.position.z) < 0.9 && Math.abs(c.position.x - x) < 1 && Math.abs(c.position.y - (y + (low ? 0.5 : 1.1))) < 1.15) {
        c.visible = false;
        add(10);
        hooks.sound.play("coin");
        sparks.burst(c.position.x, c.position.y, 0, ["#ffce3a", "#fff1b0"], 4, 4);
      }
      if (safe > 0) return;
      for (const t of things) {
        if (!t.mesh.visible || Math.abs(t.mesh.position.z) > 0.65 || Math.abs(t.mesh.position.x - x) > 1.35) continue;
        if (t.kind === "hurdle" && y > 0.7) continue;
        if (t.kind === "banner" && low) continue;
        return trip(t.kind);
      }
    },
  };

  function trip(kind: Kind) {
    hooks.sound.play("crash");
    shake = 1;
    sparks.burst(x, 1.2, -0.5, kind === "shelf" ? spines : ["#ffce3a", "#ffffff", "#7a5cff"], 24, 9);
    press = null;
    hooks.ask("normal", "You tripped! Answer right to keep running.", (right) => {
      things.forEach((t) => t.mesh.position.z > -34 && (t.mesh.visible = false));
      [y, vy, slide, safe] = [0, 0, 0, 1.8];
      speed = 9;
      if (right) {
        add(50);
        hooks.say("Back on your feet! +50", true);
      } else {
        hooks.lives(--lives);
        if (lives <= 0) hooks.over();
      }
    });
  }
};
