import * as THREE from "three";
import { makeSparks } from "./road";
import { ease, light, mix, pick, solid, type Hooks, type MakeGame, type Part } from "./stage";

const GOAL_Z = -17;
const WIDE = 3.66;
const HIGH = 2.44;
const BALL = 0.22;

export const football: MakeGame = (hooks: Hooks) => {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#8cc9f2");
  scene.fog = new THREE.Fog("#8cc9f2", 45, 95);
  light(scene, "#ffffff", "#6f9b5c");
  const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 140);
  const sparks = makeSparks(scene, 60);

  const line = (w: number, d: number, x: number, z: number): Part => ({ box: [w, 0.012, d], at: [x, 0.012, z], color: "#f4fbef" });
  scene.add(solid([
    ...Array.from({ length: 14 }, (_, i): Part => ({ box: [70, 0.1, 4], at: [0, -0.05, 14 - i * 4], color: i % 2 ? "#4ea64f" : "#58b358" })),
    line(26, 0.12, 0, GOAL_Z), line(16, 0.12, 0, -3), line(0.12, 14, -8, -10), line(0.12, 14, 8, -10), line(9.5, 0.12, 0, -12), line(0.12, 5, -4.75, -14.5), line(0.12, 5, 4.75, -14.5),
    { box: [80, 5, 1], at: [0, 2.5, -31], color: "#33415c" }, { box: [80, 1.1, 0.3], at: [0, 0.55, -27], color: "#24324a" },
  ]));
  // The crowd: rows of coloured heads that bob when there's a goal.
  const people = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.36, 0), new THREE.MeshLambertMaterial(), 330);
  const spot = new THREE.Object3D();
  const seats = Array.from({ length: 330 }, (_, i) => ({ x: ((i % 66) - 32.5) * 0.95 + (Math.random() - 0.5) * 0.3, y: 1.5 + Math.floor(i / 66) * 0.95, z: -28 - Math.floor(i / 66) * 0.6, beat: Math.random() * 6 }));
  seats.forEach((s, i) => people.setColorAt(i, new THREE.Color(pick(["#f05a4f", "#ffce3a", "#f4f4f4", "#4b86d9", "#ff9f5a", "#46a078", "#c98a5e"]))));
  people.frustumCulled = false;
  scene.add(people);

  const white = "#ffffff";
  scene.add(solid([{ tube: [0.07, 0.07, HIGH, 10], at: [-WIDE, HIGH / 2, GOAL_Z], color: white }, { tube: [0.07, 0.07, HIGH, 10], at: [WIDE, HIGH / 2, GOAL_Z], color: white }, { tube: [0.07, 0.07, WIDE * 2 + 0.14, 10], turn: [0, 0, Math.PI / 2], at: [0, HIGH, GOAL_Z], color: white }]));
  const net = new THREE.PlaneGeometry(WIDE * 2, 3.2, 26, 12);
  const flat = Float32Array.from(net.attributes.position.array);
  const mesh = new THREE.Mesh(net, new THREE.MeshBasicMaterial({ color: "#f2f6fa", wireframe: true, transparent: true, opacity: 0.55 }));
  mesh.position.set(0, 1.2, GOAL_Z - 1.1);
  mesh.rotation.x = -0.32;
  scene.add(mesh);

  const ball = solid([{ ball: BALL, color: "#ffffff" }, ...[[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map(([a, b, c]): Part => ({ ball: BALL * 0.42, at: [a * BALL * 0.68, b * BALL * 0.68, c * BALL * 0.68], color: "#22262e" }))]);
  const shade = solid([{ tube: [0.24, 0.24, 0.01, 16], color: "#2f7a35" }]);
  scene.add(ball, shade);

  const keeper = new THREE.Group();
  const kit = "#ffb02e";
  keeper.add(solid([{ box: [0.56, 0.78, 0.3], at: [0, 1.18, 0], color: kit }, { box: [0.34, 0.36, 0.34], at: [0, 1.78, 0], color: "#c98a5e" }, { box: [0.38, 0.14, 0.38], at: [0, 1.98, 0], color: "#2c2320" }, { box: [0.22, 0.82, 0.24], at: [-0.16, 0.41, 0], color: "#26324a" }, { box: [0.22, 0.82, 0.24], at: [0.16, 0.41, 0], color: "#26324a" }]));
  const arm = (side: number) => {
    const g = new THREE.Group();
    g.position.set(side * 0.34, 1.46, 0);
    g.add(solid([{ box: [0.17, 0.62, 0.19], at: [0, -0.28, 0], color: kit }, { box: [0.24, 0.24, 0.24], at: [0, -0.68, 0], color: "#f4f4f4" }]));
    keeper.add(g);
    return g;
  };
  const arms = [arm(-1), arm(1)];
  scene.add(keeper);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.06, 8, 28), new THREE.MeshBasicMaterial({ color: "#ffce3a" }));
  scene.add(ring);
  const mark = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.24, 24), new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.9, depthTest: false }));
  mark.visible = false;
  scene.add(mark);
  const trail = Array.from({ length: 16 }, () => {
    const d = new THREE.Mesh(new THREE.CircleGeometry(0.02, 10), new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, depthTest: false }));
    d.visible = false;
    scene.add(d);
    return d;
  });

  let [score, lives, goals, run] = [0, 3, 0, 0];
  let clock = 0;
  let mood: "aim" | "fly" | "after" = "aim";
  let shot = { x: 0, y: 0, curl: 0, t: 0, time: 0.8, power: 1 };
  let dive = { to: 0, high: 0, at: 0, speed: 0 };
  let [wait, result, roar] = [0, "" as "goal" | "save" | "post" | "wide", 0];
  const loose = new THREE.Vector3();
  let kick = { x: 0, y: 0, t: 9 };
  let swipe: { x: number; y: number; at: number }[] = [];
  let aim = { x: 0, y: 1.2 };
  const held = new Set<string>();
  const ray = new THREE.Raycaster();
  const wall = new THREE.Plane(new THREE.Vector3(0, 0, 1), -GOAL_Z);
  const hit = new THREE.Vector3();

  function ready() {
    mood = "aim";
    ball.position.set(0, BALL, 0);
    ball.rotation.set(0.3, 0.4, 0);
    ring.position.set(pick([-1, 1]) * mix(1.7, 2.95, Math.random()), mix(0.75, 1.85, Math.random()), GOAL_Z + 0.05);
    ring.visible = true;
  }
  ready();

  function shoot(tx: number, ty: number, curl: number, power: number) {
    mood = "fly";
    mark.visible = false;
    shot = { x: tx, y: ty, curl, t: 0, time: mix(0.98, 0.64, power), power };
    hooks.sound.play("kick");
    sparks.burst(0, 0.1, 0.2, ["#58b358", "#3f8f42", "#a8dd98"], 8, 4);
    // The keeper reads some shots, misjudges others, and gets quicker as goals go in.
    const skill = Math.min(1, goals / 14);
    const guess = Math.random() < mix(0.62, 0.86, skill) ? tx + (Math.random() - 0.5) * mix(1.9, 0.9, skill) : -Math.sign(tx || 1) * 1.8;
    dive = { to: Math.max(-3, Math.min(3, guess)), high: Math.min(1.7, Math.max(0.2, ty + (Math.random() - 0.5) * 0.7)), at: mix(0.3, 0.18, skill), speed: mix(4.4, 6.6, skill) };
  }

  /** A flick: its direction aims, its length lifts, its bend curls. */
  function flick() {
    const [a, b] = [swipe[0], swipe[swipe.length - 1]];
    if (!a || !b) return;
    const up = a.y - b.y;
    if (up < 0.05) return;
    const seconds = Math.max(0.04, (b.at - a.at) / 1000);
    const from = new THREE.Vector3(0, BALL, 0).project(camera);
    // Carry the flick on to the height of the goal on screen and see where that points.
    const goal = new THREE.Vector3(0, 1.1, GOAL_Z).project(camera);
    const slope = ((b.x - a.x) * 2) / (up * 2);
    ray.setFromCamera(new THREE.Vector2(from.x + slope * (goal.y - from.y), goal.y), camera);
    ray.ray.intersectPlane(wall, hit);
    const mid = swipe[Math.floor(swipe.length / 2)];
    const straight = a.x + (b.x - a.x) * ((a.y - mid.y) / up);
    const curl = Math.max(-1.6, Math.min(1.6, (mid.x - straight) * camera.aspect * 14));
    const power = Math.min(1, up / seconds / 2.6);
    shoot(Math.max(-7, Math.min(7, hit.x)), Math.max(BALL, 0.15 + (up - 0.05) * 5.4 + power * 0.25), curl, power);
  }

  function land() {
    const { x, y } = shot;
    const near = Math.abs(Math.abs(x) - WIDE);
    const bar = Math.abs(x) < WIDE && Math.abs(y - HIGH) < 0.13;
    const inside = Math.abs(x) < WIDE - 0.08 && y < HIGH - 0.08;
    const reach = keeper.position.x;
    const saved = inside && Math.abs(x - reach) < 0.72 && y < 2.15 && Math.abs(y - (keeper.position.y + 1.1)) < 1.15;
    mood = "after";
    wait = 1.15;
    if ((near < 0.12 && y < HIGH) || bar) {
      result = "post";
      loose.set(-Math.sign(x || 1) * 2.5, 2.5, 9);
      hooks.sound.play("post");
      hooks.say("Off the post!");
    } else if (saved) {
      result = "save";
      loose.set((x - reach) * 5 + (Math.random() - 0.5) * 3, 2.8, 7);
      hooks.sound.play("miss");
      hooks.say("Saved!");
    } else if (inside) {
      result = "goal";
      loose.set(x * 0.2, -0.5, -2.2);
      kick = { x, y, t: 0 };
      goals++;
      run++;
      roar = 1.6;
      const bonus = Math.hypot(x - ring.position.x, y - ring.position.y) < 0.62;
      score += (bonus ? 150 : 100) + Math.min(5, run - 1) * 20;
      hooks.score(score);
      hooks.sound.play("goal");
      hooks.say(bonus ? "Through the ring! +50" : run > 2 ? `Goal! ${run} in a row` : "Goal!", true);
      sparks.burst(x, y, GOAL_Z, ["#ffce3a", "#ffffff", "#f05a4f", "#4b86d9"], 40, 11);
      ring.visible = false;
    } else {
      result = "wide";
      loose.set(x * 0.9, 1, -14);
      hooks.sound.play("miss");
      hooks.say(y > HIGH && Math.abs(x) < WIDE ? "Over the bar!" : "Wide!");
    }
  }

  function question() {
    const scored = result === "goal";
    if (!scored) run = 0;
    hooks.ask(scored ? "normal" : "hard", scored ? "Goal! Answer right for 50 more." : "No goal. Get this hard one right to keep your life.", (right) => {
      if (scored) {
        if (right) hooks.score((score += 50));
      } else if (!right) {
        hooks.lives(--lives);
        if (lives <= 0) return hooks.over();
      }
      ready();
    });
  }

  return {
    scene, camera,
    resize(aspect) {
      // On a tall phone, step back until the whole goal fits.
      camera.fov = aspect < 1 ? Math.min(60, 34 / Math.sqrt(aspect) + 8) : 35;
    },
    down(x, y) {
      if (mood === "aim") swipe = [{ x, y, at: performance.now() }];
    },
    move(x, y) {
      if (!swipe.length || mood !== "aim") return;
      swipe.push({ x, y, at: performance.now() });
      if (swipe[0].y - y > 0.42) {
        flick();
        swipe = [];
      }
    },
    up() {
      if (mood === "aim" && swipe.length > 1) flick();
      swipe = [];
    },
    key(code, down) {
      held[down ? "add" : "delete"](code);
      if (down && mood === "aim" && /^(Space|Enter)$/.test(code)) {
        const off = 0.5;
        shoot(aim.x + (Math.random() - 0.5) * off, Math.max(BALL, aim.y + (Math.random() - 0.5) * off), 0, 0.75);
      } else if (down && mood === "aim" && code.startsWith("Arrow")) mark.visible = true;
    },
    update(dt, live) {
      clock += dt;
      camera.position.set(0, 1.75, 6.4);
      camera.lookAt(0, 1.05, GOAL_Z);
      roar = Math.max(0, roar - dt);
      seats.forEach((s, i) => {
        spot.position.set(s.x, s.y + Math.abs(Math.sin(clock * (roar ? 9 : 1.6) + s.beat)) * (roar ? 0.55 : 0.07), s.z);
        spot.updateMatrix();
        people.setMatrixAt(i, spot.matrix);
      });
      people.instanceMatrix.needsUpdate = true;
      sparks.update(dt);
      ring.rotation.y = Math.sin(clock * 2.2) * 0.35;
      ring.scale.setScalar(1 + Math.sin(clock * 4) * 0.05);

      // The finger's path, drawn just in front of the camera.
      trail.forEach((d, i) => {
        const s = swipe[swipe.length - 1 - i * 2];
        d.visible = !!s && live;
        if (!s) return;
        ray.setFromCamera(new THREE.Vector2(s.x * 2 - 1, 1 - s.y * 2), camera);
        d.position.copy(camera.position).addScaledVector(ray.ray.direction, 2);
        d.quaternion.copy(camera.quaternion);
        d.scale.setScalar(1 - i / 18);
        (d.material as THREE.MeshBasicMaterial).opacity = 0.85 - i / 20;
      });

      if (mood === "aim") {
        const skill = Math.min(1, goals / 14);
        keeper.position.set(Math.sin(clock * mix(1.3, 2.4, skill)) * mix(0.6, 1.5, skill), Math.abs(Math.sin(clock * 5)) * 0.05, GOAL_Z + 0.35);
        keeper.rotation.z = 0;
        arms.forEach((a, i) => (a.rotation.z = (i ? 1 : -1) * 0.7));
        const go = (k: string) => (held.has(k) ? 1 : 0);
        aim = { x: Math.max(-3.9, Math.min(3.9, aim.x + (go("ArrowRight") - go("ArrowLeft")) * 4.2 * dt)), y: Math.max(0.25, Math.min(2.7, aim.y + (go("ArrowUp") - go("ArrowDown")) * 2.6 * dt)) };
        mark.position.set(aim.x, aim.y, GOAL_Z + 0.3);
      }
      if (mood === "fly") {
        shot.t += dt;
        const t = Math.min(1, shot.t / shot.time);
        const arc = Math.sin(t * Math.PI);
        ball.position.set(shot.x * t + shot.curl * arc, mix(BALL, shot.y, t) + arc * mix(0.55, 0.2, shot.power), GOAL_Z * t);
        ball.rotation.x -= dt * 16;
        ball.rotation.y += shot.curl * dt * 10;
        if (shot.t > dive.at) {
          const left = dive.to - keeper.position.x;
          keeper.position.x += Math.sign(left) * Math.min(Math.abs(left), dive.speed * dt);
          const lean = Math.max(-1, Math.min(1, left * 0.8));
          keeper.rotation.z = ease(keeper.rotation.z, -Math.sign(dive.to - keeper.position.x || lean) * Math.min(1.15, Math.abs(dive.to) * 0.42), 9, dt);
          keeper.position.y = ease(keeper.position.y, Math.max(0, dive.high - 0.9) * 0.8, 7, dt);
          arms.forEach((a, i) => (a.rotation.z = ease(a.rotation.z, (i ? 1 : -1) * 2.6, 12, dt)));
        }
        if (t >= 1) land();
      }
      if (mood === "after") {
        loose.y -= 9.8 * dt;
        ball.position.addScaledVector(loose, dt);
        if (result === "goal") ball.position.z = Math.max(GOAL_Z - 0.95, ball.position.z);
        if (ball.position.y < BALL) {
          ball.position.y = BALL;
          loose.y = Math.abs(loose.y) * 0.45;
          loose.multiplyScalar(0.8);
        }
        ball.rotation.x -= dt * 6;
        keeper.position.y = ease(keeper.position.y, 0, 5, dt);
        wait -= dt;
        if (wait <= 0 && live) {
          wait = 99;
          question();
        }
      }
      shade.position.set(ball.position.x, 0.022, ball.position.z);
      shade.scale.setScalar(Math.max(0.35, 1 - ball.position.y * 0.22));
      if (kick.t < 1.5) {
        kick.t += dt;
        const p = net.attributes.position as THREE.BufferAttribute;
        const wave = Math.sin(kick.t * 13) * Math.exp(-kick.t * 3.2);
        for (let i = 0; i < p.count; i++) {
          const d = Math.hypot(flat[i * 3] - kick.x, flat[i * 3 + 1] + 1.2 - kick.y);
          p.setZ(i, -Math.exp(-d * d * 0.55) * Math.max(0, 0.95 * Math.exp(-kick.t * 1.8)) + wave * 0.12 * Math.exp(-d * 0.6));
        }
        p.needsUpdate = true;
      }
    },
  };
};
