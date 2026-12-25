import * as THREE from "three";
import { bend, ease, glow, light, mix, pick, shape, solid, type Part } from "./stage";

/** The moving world shared by the racing and running games: ground, roadside, sky and coins. */
const LENGTH = 220;
const SKIES = [["#8fd3ff", "#bfe8c8"], ["#ffb27d", "#c98f7a"], ["#3a3f7d", "#4a4f86"], ["#ffc9d9", "#c5b6d8"]] as const;
const tree = (leaf: string): Part[] => [{ tube: [0.16, 0.22, 1.2, 7], at: [0, 0.6, 0], color: "#7a5230" }, { tube: [0.01, 1.25, 2, 8], at: [0, 2, 0], color: leaf }, { tube: [0.01, 0.95, 1.7, 8], at: [0, 3, 0], color: leaf }];
function tower(color: string, wide: number, high: number): Part[] {
  const parts: Part[] = [{ box: [wide, high, wide], at: [0, high / 2, 0], color }, { box: [wide + 0.3, 0.3, wide + 0.3], at: [0, high, 0], color: "#f4efe6" }];
  for (let y = 1.4; y < high - 1; y += 1.7) for (let k = -1; k <= 1; k++) parts.push({ box: [wide * 0.18, 0.85, 0.08], at: [k * wide * 0.28, y, wide / 2], color: "#ffe9a8" }, { box: [0.08, 0.85, wide * 0.18], at: [-wide / 2, y, k * wide * 0.28], color: "#dff1ff" }, { box: [0.08, 0.85, wide * 0.18], at: [wide / 2, y, k * wide * 0.28], color: "#dff1ff" });
  return parts;
}

export function makeRoad(style: { half: number; road: string; edge: string; grass: string; lines: number[]; calm: boolean }) {
  const scene = new THREE.Scene();
  const sky = new THREE.Color(SKIES[0][0]);
  scene.background = sky;
  scene.fog = new THREE.Fog(sky, 60, 175);
  light(scene, "#ffffff", "#8a9a7a");
  const strip = (w: number, x: number, y: number, color: string) => {
    // Cut into slices, so it can bend.
    const parts: Part[] = Array.from({ length: 48 }, (_, i) => ({ box: [w, 0.1, LENGTH / 47], at: [x, y - 0.05, 14 - (i * LENGTH) / 48], color }) as Part);
    scene.add(solid(parts));
  };
  strip(160, 0, -0.06, style.grass);
  strip(style.half * 2, 0, 0, style.road);
  strip(0.45, -style.half - 0.2, 0.06, style.edge);
  strip(0.45, style.half + 0.2, 0.06, style.edge);
  const dashes = solid(style.lines.flatMap((x) => Array.from({ length: 28 }, (_, i): Part => ({ box: [0.14, 0.02, 3], at: [x, 0.02, 14 - i * 8], color: "#fdfdf5" }))));
  scene.add(dashes);

  const sides = [shape(tree("#3f9b57")), shape(tree("#5cb65a")), shape(tower("#e08f62", 5, 9)), shape(tower("#6f8fc9", 6, 13)), shape(tower("#c96f86", 5, 7))];
  const scenery = Array.from({ length: 34 }, (_, i) => {
    const mesh = solid(sides[0]);
    const place = (z: number) => {
      const kind = Math.random() < 0.68 ? (Math.random() * 2) | 0 : 2 + ((Math.random() * 3) | 0);
      mesh.geometry = sides[kind];
      mesh.position.set((i % 2 ? 1 : -1) * (style.half + (kind < 2 ? 2.6 : 7) + Math.random() * 6), 0, z);
      mesh.scale.setScalar(0.85 + Math.random() * 0.5);
    };
    place(8 - i * (LENGTH / 34));
    scene.add(mesh);
    return { mesh, place };
  });

  const coinShape = shape([{ tube: [0.42, 0.42, 0.12, 18], turn: [Math.PI / 2, 0, 0], color: "#ffce3a" }, { tube: [0.26, 0.26, 0.16, 5], turn: [Math.PI / 2, 0, 0], color: "#fff1b0" }]);
  const coins = Array.from({ length: 40 }, () => {
    const mesh = solid(coinShape, glow);
    mesh.visible = false;
    scene.add(mesh);
    return mesh;
  });
  let far = 0;
  let curve = 0;
  return {
    scene, coins,
    coin(x: number, y: number, z: number) {
      const c = coins.find((m) => !m.visible);
      if (!c) return;
      c.visible = true;
      c.position.set(x, y, z);
    },
    /** Moves the world past by a distance. */
    roll(by: number, dt: number) {
      far += by;
      dashes.position.z = far % 8;
      for (const s of scenery) {
        s.mesh.position.z += by;
        if (s.mesh.position.z > 14) s.place(s.mesh.position.z - LENGTH);
      }
      for (const c of coins) {
        if (!c.visible) continue;
        c.position.z += by;
        c.rotation.y += dt * 4;
        if (c.position.z > 8) c.visible = false;
      }
      curve = ease(curve, Math.sin(far / 210) * 0.0021 + Math.sin(far / 83) * 0.0009, 1.5, dt);
      bend.value.set(style.calm ? curve * 0.4 : curve, -0.0009);
      const at = far / 700;
      const [a, b] = [SKIES[Math.floor(at) % SKIES.length], SKIES[Math.floor(at + 1) % SKIES.length]];
      sky.set(a[0]).lerp(new THREE.Color(b[0]), Math.max(0, (at % 1) * 5 - 4));
      (scene.fog as THREE.Fog).color.copy(sky);
      return curve;
    },
  };
}

/** Sparks and dust. */
export function makeSparks(scene: THREE.Scene, count = 40) {
  const geometry = shape([{ box: [0.16, 0.16, 0.16], color: "#ffffff" }]);
  const bits = Array.from({ length: count }, () => {
    const mesh = solid(geometry, new THREE.MeshBasicMaterial({ color: "#fff" }));
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, v: new THREE.Vector3(), life: 0 };
  });
  return {
    burst(x: number, y: number, z: number, colors: string[], n = 14, power = 6) {
      for (const b of bits.filter((s) => s.life <= 0).slice(0, n)) {
        b.life = 0.45 + Math.random() * 0.4;
        b.mesh.visible = true;
        b.mesh.position.set(x, y, z);
        (b.mesh.material as THREE.MeshBasicMaterial).color.set(pick(colors));
        b.v.set((Math.random() - 0.5) * power, Math.random() * power, (Math.random() - 0.3) * power);
      }
    },
    update(dt: number) {
      for (const b of bits) {
        if (b.life <= 0) continue;
        b.life -= dt;
        b.v.y -= 14 * dt;
        b.mesh.position.addScaledVector(b.v, dt);
        b.mesh.rotation.x += dt * 9;
        b.mesh.scale.setScalar(mix(0.2, 1.2, Math.max(0, b.life)));
        b.mesh.visible = b.life > 0;
      }
    },
  };
}
