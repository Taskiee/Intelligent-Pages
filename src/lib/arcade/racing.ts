import * as THREE from "three";
import { makeRoad, makeSparks } from "./road";
import { ease, pick, shape, solid, type Hooks, type MakeGame, type Part } from "./stage";

const LANE = 3.4;
const HALF = 5.4;
const TRAFFIC = 12; // everyone else drives at one speed, so gaps never close up
const wheels = (x: number, z: number): Part[] => [-x, x].flatMap((a) => [-z, z].map((b): Part => ({ tube: [0.36, 0.36, 0.3, 12], turn: [0, 0, Math.PI / 2], at: [a, 0.36, b], color: "#1c1e24" })));
const shade = (w: number, l: number): Part => ({ box: [w, 0.02, l], at: [0, 0.03, 0], color: "#2f323a" });
const car = (body: string): Part[] => [shade(2.1, 4.3), ...wheels(0.9, 1.3), { box: [1.9, 0.55, 4], at: [0, 0.72, 0], color: body }, { box: [1.6, 0.5, 1.9], at: [0, 1.22, 0.15], color: "#20303f" }, { box: [1.45, 0.1, 1.5], at: [0, 1.5, 0.2], color: body }, { box: [0.4, 0.16, 0.06], at: [-0.65, 0.8, 2.02], color: "#ff4a3d" }, { box: [0.4, 0.16, 0.06], at: [0.65, 0.8, 2.02], color: "#ff4a3d" }];
const racer: Part[] = [shade(2.2, 4.2), ...wheels(0.98, 1.35), { box: [1.9, 0.42, 4.1], at: [0, 0.6, 0], color: "#ff5a36" }, { box: [0.42, 0.05, 4.14], at: [0, 0.82, 0], color: "#ffffff" }, { box: [1.45, 0.42, 1.6], at: [0, 1, 0.3], color: "#1b2735" }, { box: [1.3, 0.08, 1.2], at: [0, 1.24, 0.35], color: "#ff5a36" }, { box: [2, 0.09, 0.5], at: [0, 1.22, 1.85], color: "#1b2735" }, { box: [0.1, 0.45, 0.2], at: [-0.8, 0.98, 1.85], color: "#1b2735" }, { box: [0.1, 0.45, 0.2], at: [0.8, 0.98, 1.85], color: "#1b2735" }, { box: [0.45, 0.15, 0.06], at: [-0.62, 0.66, 2.06], color: "#ff3b30" }, { box: [0.45, 0.15, 0.06], at: [0.62, 0.66, 2.06], color: "#ff3b30" }];
const van: Part[] = [shade(2.4, 5), ...wheels(1, 1.6), { box: [2.2, 1.9, 4.7], at: [0, 1.5, 0], color: "#f3f4f6" }, { box: [2.22, 0.35, 4.72], at: [0, 1.2, 0], color: "#2f9e77" }, { box: [0.3, 0.3, 0.06], at: [-0.85, 0.85, 2.37], color: "#ff4a3d" }, { box: [0.3, 0.3, 0.06], at: [0.85, 0.85, 2.37], color: "#ff4a3d" }];
const bus: Part[] = [shade(2.6, 8.4), ...wheels(1.1, 2.9), { box: [2.4, 2.5, 8], at: [0, 1.8, 0], color: "#ffc22e" }, { box: [2.44, 0.7, 7.2], at: [0, 2.2, 0], color: "#2b3a4a" }, { box: [2.42, 0.12, 8.02], at: [0, 1.3, 0], color: "#33363c" }, { box: [0.35, 0.35, 0.06], at: [-0.9, 1, 4.02], color: "#ff4a3d" }, { box: [0.35, 0.35, 0.06], at: [0.9, 1, 4.02], color: "#ff4a3d" }];

export const racing: MakeGame = (hooks: Hooks) => {
  const road = makeRoad({ half: HALF, road: "#4a4e58", edge: "#f2f2ee", grass: "#7cc46a", lines: [-LANE / 2, LANE / 2], calm: hooks.calm });
  const { scene } = road;
  const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 260);
  const sparks = makeSparks(scene);
  const me = new THREE.Group();
  me.add(solid(racer));
  scene.add(me);
  const kinds = [
    { shapes: ["#3f7ad6", "#8b5fd1", "#e4b53a", "#39a37c", "#d1547c"].map((c) => shape(car(c))), reach: 4 },
    { shapes: [shape(van)], reach: 4.5 },
    { shapes: [shape(bus)], reach: 6.1 },
  ];
  const traffic = Array.from({ length: 16 }, () => {
    const mesh = solid(kinds[0].shapes[0]);
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, reach: 4, passed: false };
  });

  let [x, vx, speed, far, score, lives] = [0, 0, 0, 0, 0, 3];
  let [gap, boost, safe, shake, finger] = [40, 0, 0, 0, null as number | null];
  let free = 0;
  let begun = false;
  const held = new Set<string>();
  const add = (n: number) => hooks.score(Math.floor((score += n)));

  function row(z = -190) {
    // The free lane is never more than one lane from the last free one, so there's always a way through.
    free = Math.max(-1, Math.min(1, free + pick([-1, 0, 1])));
    const others = [-1, 0, 1].filter((l) => l !== free);
    const blocked = Math.random() < Math.min(0.75, 0.35 + far / 6000) ? others : [pick(others)];
    for (const lane of blocked) {
      const t = traffic.find((c) => !c.mesh.visible);
      if (!t) continue;
      const kind = kinds[Math.random() < 0.65 ? 0 : Math.random() < 0.6 ? 1 : 2];
      t.mesh.geometry = pick(kind.shapes);
      t.reach = kind.reach;
      t.passed = false;
      t.mesh.visible = true;
      t.mesh.position.set(lane * LANE, 0, z);
    }
    if (Math.random() < 0.6) for (let i = 0; i < 5; i++) road.coin(free * LANE, 0.9, z + 4 - i * 4);
  }

  return {
    scene, camera,
    peek: () => ({ x, y: 0, lane: x / LANE, ahead: traffic.filter((t) => t.mesh.visible).map((t) => ({ kind: "car", lane: t.mesh.position.x / LANE, z: t.mesh.position.z })) }),
    resize(aspect) {
      // A tall phone needs a wider view to see all the lanes.
      camera.fov = aspect < 0.8 ? 76 : 60;
    },
    key(code, down) {
      const side = /^(ArrowLeft|KeyA)$/.test(code) ? "left" : /^(ArrowRight|KeyD)$/.test(code) ? "right" : null;
      if (side) held[down ? "add" : "delete"](side);
    },
    down: (px) => (finger = px),
    move: (px) => void (finger !== null && (finger = px)),
    up: () => (finger = null),
    update(dt, live) {
      const top = Math.min(54, 30 + far / 90);
      boost = Math.max(0, boost - dt);
      safe = Math.max(0, safe - dt);
      speed = ease(speed, (live ? top : 18) * (boost ? 1.4 : 1), 1.6, dt);
      const by = speed * dt;
      const curve = road.roll(by, dt);
      // The car goes where the finger is, or steers with the keys.
      const want = finger !== null ? Math.max(-11, Math.min(11, ((finger - 0.5) * 2 * HALF * 1.15 - x) * 7)) : ((held.has("right") ? 1 : 0) - (held.has("left") ? 1 : 0)) * 11;
      vx = ease(vx, live ? want : 0, 12, dt);
      x = Math.max(-HALF + 1, Math.min(HALF - 1, x + (vx - curve * speed * 9) * dt));
      me.position.set(x, 0, 0);
      me.rotation.set(0, -vx * 0.028, -vx * 0.008);
      me.visible = !(safe > 0 && !boost && Math.floor(safe * 12) % 2);
      if (boost && Math.random() < 0.7) sparks.burst(x, 0.5, 2.3, ["#ffb02e", "#ff6a3d", "#fff0b0"], 2, 5);
      sparks.update(dt);
      shake = Math.max(0, shake - dt * 2.4);
      const jolt = hooks.calm ? 0 : shake * 0.35;
      camera.position.set(x * 0.55 + (Math.random() - 0.5) * jolt, 4.3 + (Math.random() - 0.5) * jolt, 8.6 + (boost ? 0.9 : 0));
      camera.lookAt(x * 0.6, 1.1, -9);

      for (const t of traffic) {
        if (!t.mesh.visible) continue;
        t.mesh.position.z += (speed - TRAFFIC) * dt;
        if (t.mesh.position.z > 14) t.mesh.visible = false;
      }
      if (!live) return;
      if (!begun) {
        begun = true;
        [-62, -92, -122, -152].forEach((z) => row(z));
        gap = 0;
      }
      far += by;
      add(by * 0.4);
      gap -= (speed - TRAFFIC) * dt;
      if (gap <= 0) {
        row();
        gap = Math.max(26, (top - TRAFFIC) * 1.15);
      }
      for (const c of road.coins) if (c.visible && Math.abs(c.position.z) < 2 && Math.abs(c.position.x - x) < 1.6) {
        c.visible = false;
        add(10);
        hooks.sound.play("coin");
        sparks.burst(c.position.x, 1, 0, ["#ffce3a", "#fff1b0"], 5, 4);
      }
      for (const t of traffic) {
        if (!t.mesh.visible) continue;
        const across = Math.abs(t.mesh.position.x - x);
        if (Math.abs(t.mesh.position.z) < t.reach && across < 1.85) {
          if (safe > 0 || boost) {
            if (!boost) continue;
            // Boosting pushes traffic out of the way.
            sparks.burst(t.mesh.position.x, 1, -2, ["#ffffff", "#ffce3a"], 12, 9);
            t.mesh.visible = false;
            add(25);
            continue;
          }
          crash(t.mesh.position.x);
          return;
        }
        if (!t.passed && t.mesh.position.z > t.reach) {
          t.passed = true;
          if (across < 2.7) {
            add(15);
            hooks.say("Close one! +15", true);
          }
        }
      }
    },
  };

  function crash(at: number) {
    hooks.sound.play("crash");
    shake = 1;
    sparks.burst((x + at) / 2, 1, -2, ["#ffce3a", "#ff6a3d", "#ffffff"], 24, 10);
    finger = null;
    held.clear();
    hooks.ask("normal", "Crash! Answer right for a speed boost.", (right) => {
      // The road ahead is cleared, so play picks up smoothly.
      traffic.forEach((t) => t.mesh.position.z > -70 && (t.mesh.visible = false));
      speed = 14;
      safe = 2.2;
      if (right) {
        boost = 3.2;
        hooks.sound.play("boost");
        hooks.say("Boost!", true);
      } else {
        hooks.lives(--lives);
        if (lives <= 0) hooks.over();
      }
    });
  }
};
