import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { paint } from './scenery';

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/* ---------- fish ---------- */

const SPECIES = {
  tang: {
    size: 0.78, tall: 0.31, thick: 0.1, speed: 1.0,
    skin: (x, y) => {
      if (x < -0.3) return '#ffd23f';
      if (Math.abs(x - 0.05 + y * 0.35) < 0.055 || Math.abs(x + 0.17 + y * 0.2) < 0.03) return '#101a4a';
      return y < -0.12 ? '#5fb4ff' : '#2468f2';
    },
    fin: '#ffd23f',
  },
  clown: {
    size: 0.6, tall: 0.2, thick: 0.12, speed: 1.15,
    skin: (x) => (Math.abs(x - 0.2) < 0.05 || Math.abs(x + 0.06) < 0.055 || Math.abs(x + 0.33) < 0.03 ? '#fff6e8' : '#ff6a1f'),
    fin: '#ff7d2b',
  },
  minnow: {
    size: 0.36, tall: 0.13, thick: 0.07, speed: 1.6,
    skin: (x, y) => (y > 0.03 ? '#6f8fa8' : y > -0.015 ? '#ff5d73' : '#e6f4fb'),
    fin: '#c8dfea',
  },
};

function fishGeometry({ tall, thick, skin, fin }) {
  const rings = 30;
  const sides = 18;
  const position = [];
  const index = [];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const x = 0.5 - t * 0.92;
    const profile = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.62) * 0.94 + 0.03), 0.8) + 0.05;
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * Math.PI * 2;
      position.push(x, Math.sin(a) * tall * profile, Math.cos(a) * thick * profile * (1 - t * 0.4));
      if (i < rings && k < sides) {
        const p = i * (sides + 1) + k;
        index.push(p, p + 1, p + sides + 1, p + 1, p + sides + 2, p + sides + 1);
      }
    }
  }
  const body = new THREE.BufferGeometry();
  body.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  body.setIndex(index);
  body.computeVertexNormals();
  body.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((position.length / 3) * 2), 2));

  const flat = (points, z = 0, tilt = 0) => {
    const g = new THREE.ShapeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), 6);
    if (tilt) g.rotateX(tilt);
    g.translate(0, 0, z);
    return paint(g, fin);
  };
  const h = tall;
  const eye = (z) => {
    const white = new THREE.SphereGeometry(0.042, 12, 10);
    white.translate(0.35, h * 0.22, z * thick * 0.68);
    const pupil = new THREE.SphereGeometry(0.029, 12, 10);
    pupil.translate(0.357, h * 0.23, z * (thick * 0.68 + 0.021));
    return [paint(white, '#ffffff'), paint(pupil, '#0a0d18')];
  };
  return mergeGeometries([
    paint(body, skin),
    flat([[-0.36, 0], [-0.62, h * 0.95], [-0.7, h * 0.85], [-0.56, 0], [-0.7, -h * 0.85], [-0.62, -h * 0.95]]),
    flat([[0.18, h * 0.85], [0.02, h * 1.4], [-0.2, h * 1.3], [-0.34, h * 0.55], [-0.2, h * 0.5]]),
    flat([[0.05, -h * 0.85], [-0.1, -h * 1.35], [-0.3, -h * 0.95], [-0.3, -h * 0.4]]),
    flat([[0.14, -h * 0.1], [-0.06, h * 0.12], [-0.12, -h * 0.35]], thick * 1.02, 0.35),
    flat([[0.14, -h * 0.1], [-0.06, h * 0.12], [-0.12, -h * 0.35]], -thick * 1.02, -0.35),
    ...eye(1), ...eye(-1),
  ]);
}

class Fish {
  constructor(kind, geometry, scale) {
    const spec = SPECIES[kind];
    this.kind = kind;
    this.speed = spec.speed;
    this.size = spec.size * scale * rand(0.85, 1.15);
    this.phase = rand(0, 9);
    this.swim = { value: this.phase };
    this.wag = { value: 0.1 };
    const material = new THREE.MeshPhysicalMaterial({
      vertexColors: true, roughness: 0.35, side: THREE.DoubleSide, clearcoat: 0.5, iridescence: 0.25,
    });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uSwim = this.swim;
      shader.uniforms.uWag = this.wag;
      shader.vertexShader = `uniform float uSwim, uWag;\n${shader.vertexShader}`.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float tail = clamp(0.42 - transformed.x, 0.0, 1.2);
        transformed.z += sin(uSwim + transformed.x * 4.5) * uWag * tail * tail;`
      );
    };
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.scale.setScalar(this.size);
    this.mesh.castShadow = true;
    this.pos = this.mesh.position;
    this.vel = new THREE.Vector3(rand(-1, 1), 0, 0);
    this.goal = new THREE.Vector3();
    this.wait = 0;
    this.yaw = this.vel.x > 0 ? 0 : Math.PI;
    this.pitch = 0;
    this.scare = 0;
  }
}

/* ---------- jellyfish ---------- */

function jellyfish(scale, color) {
  const group = new THREE.Group();
  const glow = new THREE.Color(color);
  const skin = (opacity) => new THREE.MeshStandardMaterial({
    color, emissive: glow, emissiveIntensity: 0.55, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false, roughness: 0.3,
  });
  const profile = [];
  for (let i = 0; i <= 16; i++) {
    const a = (i / 16) * 1.75;
    profile.push(new THREE.Vector2(Math.sin(a) * 0.5, Math.cos(a) * 0.42));
  }
  const bell = new THREE.Mesh(new THREE.LatheGeometry(profile, 36), skin(0.5));
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.24, 20, 14), skin(0.7));
  core.scale.y = 0.6;
  core.position.y = 0.12;
  group.add(bell, core);

  const position = [];
  const along = [];
  const index = [];
  for (let k = 0; k < 11; k++) {
    const a = (k / 11) * Math.PI * 2;
    const inner = k % 3 === 0;
    const r = inner ? 0.14 : 0.42;
    const length = inner ? 0.95 : rand(1.2, 1.8);
    const w = inner ? 0.055 : 0.016;
    const base = position.length / 3;
    for (let i = 0; i <= 18; i++) {
      const t = i / 18;
      for (const side of [-1, 1]) {
        position.push(Math.cos(a) * r * (1 - t * 0.4) + side * w * (1 - t * 0.7), -0.05 - t * length, Math.sin(a) * r);
        along.push(t, k * 1.7);
      }
      if (i < 18) {
        const p = base + i * 2;
        index.push(p, p + 1, p + 2, p + 1, p + 3, p + 2);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('aAlong', new THREE.Float32BufferAttribute(along, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  const time = { value: 0 };
  const material = skin(0.6);
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uJelly = time;
    shader.vertexShader = `attribute vec2 aAlong; uniform float uJelly;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      transformed.x += sin(uJelly * 2.0 - aAlong.x * 5.0 + aAlong.y) * 0.13 * aAlong.x;
      transformed.z += cos(uJelly * 1.6 - aAlong.x * 4.0 + aAlong.y) * 0.10 * aAlong.x;`
    );
  };
  group.add(new THREE.Mesh(g, material));
  group.scale.setScalar(scale);
  return { group, bell, time, vel: new THREE.Vector2(), phase: rand(0, 6), size: scale };
}

/* ---------- crab ---------- */

function crab(scale) {
  const group = new THREE.Group();
  const shell = new THREE.MeshPhysicalMaterial({ color: '#e4572e', roughness: 0.45, clearcoat: 0.5 });
  const dark = new THREE.MeshStandardMaterial({ color: '#a8331a', roughness: 0.6 });
  const mesh = (geometry, material, parent, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  const body = new THREE.Group();
  body.position.y = 0.42;
  group.add(body);
  const carapace = mesh(new THREE.SphereGeometry(0.42, 32, 22), shell, body);
  carapace.scale.set(1.25, 0.62, 0.85);
  const belly = mesh(new THREE.SphereGeometry(0.39, 24, 16), new THREE.MeshStandardMaterial({ color: '#f6c9a0', roughness: 0.7 }), body, 0, -0.06);
  belly.scale.set(1.2, 0.5, 0.84);
  for (const [x, y, r] of [[-0.24, 0.17, 0.05], [0.2, 0.2, 0.06], [0.02, 0.235, 0.045]]) {
    mesh(new THREE.SphereGeometry(r, 12, 8), dark, body, x, y, 0.16).scale.y = 0.5;
  }
  const eyes = [-1, 1].map((side) => {
    const stalk = new THREE.Group();
    stalk.position.set(side * 0.16, 0.2, 0.22);
    body.add(stalk);
    mesh(new THREE.CapsuleGeometry(0.025, 0.14, 4, 8), shell, stalk, 0, 0.08);
    mesh(new THREE.SphereGeometry(0.075, 16, 12), new THREE.MeshStandardMaterial({ color: '#fff', roughness: 0.2 }), stalk, 0, 0.21);
    mesh(new THREE.SphereGeometry(0.042, 12, 10), new THREE.MeshStandardMaterial({ color: '#10131c', roughness: 0.1 }), stalk, 0, 0.215, 0.048);
    return stalk;
  });
  const legs = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const hip = new THREE.Group();
      hip.position.set(side * 0.4, -0.04, 0.2 - i * 0.14);
      body.add(hip);
      const upper = mesh(new THREE.CapsuleGeometry(0.045, 0.3, 4, 8), shell, hip, side * 0.14, 0.09);
      upper.rotation.z = side * -1.0;
      const knee = new THREE.Group();
      knee.position.set(side * 0.29, 0.17, 0);
      hip.add(knee);
      const lower = mesh(new THREE.ConeGeometry(0.045, 0.56, 8), dark, knee, side * 0.1, -0.24);
      lower.rotation.z = Math.PI + side * 0.38;
      legs.push({ hip, knee, side, i });
    }
  }
  const claws = [-1, 1].map((side) => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.44, 0.02, 0.24);
    body.add(arm);
    mesh(new THREE.CapsuleGeometry(0.065, 0.24, 4, 10), shell, arm, side * 0.12, 0.1).rotation.z = side * -0.85;
    const wrist = new THREE.Group();
    wrist.position.set(side * 0.24, 0.22, 0.04);
    arm.add(wrist);
    const palm = mesh(new THREE.SphereGeometry(0.17, 20, 14), shell, wrist, 0, 0.12);
    palm.scale.set(0.8, 1.05, 0.6);
    const finger = (dir, parent) => {
      const f = mesh(new THREE.ConeGeometry(0.07, 0.3, 12), shell, parent, dir * 0.07, 0.13);
      f.rotation.z = dir * -0.12;
      return f;
    };
    const fixed = new THREE.Group();
    fixed.position.y = 0.2;
    wrist.add(fixed);
    finger(side, fixed);
    const moving = new THREE.Group();
    moving.position.y = 0.2;
    wrist.add(moving);
    finger(-side, moving);
    return { arm, moving, side };
  });
  group.scale.setScalar(scale);
  return { group, body, eyes, legs, claws, goal: 0, wait: 1, walk: 0, alarm: 0, speed: 0 };
}

/* ---------- everyone ---------- */

export class Creatures {
  constructor(scene, water, floor, scale) {
    this.water = water;
    this.floor = floor;
    this.scale = scale;
    this.time = 0;
    this.group = new THREE.Group();
    scene.add(this.group);
    const size = Math.max(scale, 0.55);
    const wide = water.width;

    this.fish = [];
    const counts = wide > 9 ? { tang: 4, clown: 3, minnow: 11 } : { tang: 2, clown: 2, minnow: 6 };
    for (const [kind, count] of Object.entries(counts)) {
      const geometry = fishGeometry(SPECIES[kind]);
      for (let i = 0; i < count; i++) {
        const fish = new Fish(kind, geometry, size);
        fish.pos.set(rand(-0.4, 0.4) * wide, rand(floor + 0.6, water.level - 0.6), rand(-1.4, 1));
        this.#newGoal(fish);
        this.fish.push(fish);
        this.group.add(fish.mesh);
      }
    }
    this.school = new THREE.Vector3(wide * 0.2, floor + 1.4, -0.6);
    this.schoolWait = 0;

    this.jellies = [jellyfish(0.95 * size, '#ff8fc7')];
    if (wide > 9) this.jellies.push(jellyfish(0.62 * size, '#b79bff'));
    this.jellies.forEach((jelly, i) => {
      jelly.group.position.set(wide * (i ? 0.33 : -0.12), water.level * 0.72, -1.7 - i * 0.6);
      this.group.add(jelly.group);
    });

    this.crab = crab(0.95 * size);
    this.crab.group.position.set(wide * -0.3, floor - 0.04, 0.75);
    this.crab.goal = wide * -0.26;
    this.group.add(this.crab.group);
  }

  #newGoal(fish) {
    const { water, floor } = this;
    fish.goal.set(rand(-0.44, 0.44) * water.width, rand(floor + 0.5, Math.max(floor + 0.7, water.level - 0.6)), rand(-1.6, 1.1));
    fish.wait = rand(2.5, 7);
  }

  /** Anything alarming nearby: a hand in the tank, a splash, a crack. */
  startle(x, y, radius = 2.4, strength = 1) {
    for (const fish of this.fish) {
      const dx = fish.pos.x - x;
      const dy = fish.pos.y - y;
      const d = Math.hypot(dx, dy) || 0.01;
      if (d > radius) continue;
      const k = (1 - d / radius) * 4.5 * strength;
      fish.vel.x += (dx / d) * k;
      fish.vel.y += (dy / d) * k * 0.6;
      fish.scare = 1;
      this.#newGoal(fish);
    }
    if (Math.abs(this.crab.group.position.x - x) < radius && y < this.floor + 2.5) this.crab.alarm = 2.2;
  }

  update(dt, freeze, pointer) {
    this.time += dt;
    const pace = 1 - freeze * 0.72;
    if (pointer?.active && pointer.y < this.water.heightAt(pointer.x)) {
      this.startle(pointer.x, pointer.y, 1.3, dt * 5);
    }
    this.#moveFish(dt, pace);
    this.#moveJellies(dt, pace);
    this.#moveCrab(dt, pace);
  }

  #moveFish(dt, pace) {
    const { water, floor, fish, school } = this;
    this.schoolWait -= dt * pace;
    if (this.schoolWait < 0) {
      this.schoolWait = rand(4, 9);
      school.set(rand(-0.4, 0.4) * water.width, rand(floor + 0.8, Math.max(floor + 0.9, water.level - 0.8)), rand(-1.5, 0.4));
    }
    const steer = new THREE.Vector3();
    for (const f of fish) {
      f.wait -= dt * pace;
      if (f.wait < 0) this.#newGoal(f);
      if (f.kind === 'minnow') {
        const spread = 1.1 * this.scale;
        steer.set(
          school.x + Math.cos(f.phase * 7) * spread * 1.4 - f.pos.x,
          school.y + Math.sin(f.phase * 5) * spread * 0.6 - f.pos.y,
          school.z + Math.sin(f.phase * 3) * 0.7 - f.pos.z
        );
      } else {
        steer.copy(f.goal).sub(f.pos);
      }
      const far = steer.length();
      const cruise = f.speed * (0.35 + Math.min(1, far * 0.35)) * pace;
      if (far > 0.01) steer.multiplyScalar(cruise / far);
      for (const other of fish) {
        if (other === f) continue;
        const dx = f.pos.x - other.pos.x;
        const dy = f.pos.y - other.pos.y;
        const dz = f.pos.z - other.pos.z;
        const gap = (f.size + other.size) * 0.5;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < gap * gap && d2 > 1e-5) {
          const k = 0.7 / Math.sqrt(d2);
          steer.x += dx * k * 0.6;
          steer.y += dy * k;
          steer.z += dz * k;
        }
      }
      f.vel.x += (steer.x + water.flowAt(f.pos.x) * 0.55 - f.vel.x) * Math.min(1, dt * 1.8);
      f.vel.y += (steer.y * 0.8 - f.vel.y) * Math.min(1, dt * 1.8);
      f.vel.z += (steer.z * 0.6 - f.vel.z) * Math.min(1, dt * 1.8);
      f.pos.addScaledVector(f.vel, dt);
      const edge = water.width / 2 - f.size * 0.6;
      f.pos.x = clamp(f.pos.x, -edge, edge);
      f.pos.z = clamp(f.pos.z, -1.9, 1.3);
      const roof = water.heightAt(f.pos.x) - f.size * 0.45;
      if (f.pos.y > roof) f.pos.y += (roof - f.pos.y) * Math.min(1, dt * 14);
      f.pos.y = Math.max(f.pos.y, floor + f.size * 0.4);

      f.scare = Math.max(0, f.scare - dt * 0.8);
      const speed = f.vel.length();
      f.swim.value += dt * (3 + speed * 6.5) * pace;
      f.wag.value += (0.07 + Math.min(speed, 3) * 0.05 - f.wag.value) * Math.min(1, dt * 5);
      if (Math.abs(steer.x) > 0.12) f.facing = steer.x > 0 ? 0 : Math.PI;
      if (f.scare > 0.4) f.facing = f.vel.x > 0 ? 0 : Math.PI;
      f.yaw += ((f.facing ?? f.yaw) - f.yaw) * Math.min(1, dt * 4.5);
      f.pitch += (clamp(f.vel.y * 0.45, -0.6, 0.6) - f.pitch) * Math.min(1, dt * 4);
      f.mesh.rotation.set(0, -f.yaw + Math.sin(this.time * 0.6 + f.phase) * 0.22, f.pitch, 'YXZ');
    }
  }

  #moveJellies(dt, pace) {
    const { water, floor } = this;
    for (const jelly of this.jellies) {
      jelly.phase += dt * 1.9 * pace;
      jelly.time.value += dt * pace;
      const beat = Math.sin(jelly.phase);
      const squeeze = Math.max(0, beat);
      jelly.bell.scale.set(1.06 - squeeze * 0.24, 0.94 + squeeze * 0.26, 1.06 - squeeze * 0.24);
      const at = jelly.group.position;
      const room = water.heightAt(at.x) - 0.65 * jelly.size;
      const low = floor + 1.5 * jelly.size;
      jelly.vel.y += (squeeze * 0.85 - 0.31 + (at.y < low ? 0.5 : 0)) * dt * pace;
      jelly.vel.y *= Math.exp(-dt * 1.2);
      jelly.vel.x += (Math.sin(this.time * 0.13 + jelly.size * 9) * 0.2 + water.flowAt(at.x) * 0.5 - jelly.vel.x) * Math.min(1, dt);
      at.x = clamp(at.x + jelly.vel.x * dt, -water.width * 0.45, water.width * 0.45);
      at.y += jelly.vel.y * dt;
      if (at.y > room) {
        at.y += (room - at.y) * Math.min(1, dt * 6);
        jelly.vel.y = Math.min(jelly.vel.y, -0.05);
      }
      at.y = Math.max(at.y, floor + 0.6 * jelly.size);
      jelly.group.rotation.z = clamp(-jelly.vel.x * 0.5, -0.6, 0.6);
    }
  }

  #moveCrab(dt, pace) {
    const { crab: c, water, floor } = this;
    const at = c.group.position;
    c.wait -= dt * pace;
    c.alarm = Math.max(0, c.alarm - dt);
    if (c.wait < 0) {
      c.goal = rand(-0.4, 0.4) * water.width;
      c.wait = rand(5, 12);
    }
    const away = c.goal - at.x;
    const want = c.alarm > 0 ? 0 : clamp(away * 1.4, -0.75, 0.75) * pace;
    c.speed += (want - c.speed) * Math.min(1, dt * 4);
    at.x += c.speed * dt;
    at.y = floor - 0.06;
    c.walk += c.speed * dt * 9;
    const moving = Math.min(1, Math.abs(c.speed) * 2.5);
    c.body.position.y = 0.42 + Math.abs(Math.sin(c.walk)) * 0.03 * moving + Math.sin(this.time * 1.5) * 0.008;
    c.body.rotation.z = Math.sin(c.walk) * 0.04 * moving;
    for (const { hip, knee, side, i } of c.legs) {
      const step = c.walk + i * Math.PI * 0.5 + (side > 0 ? Math.PI : 0);
      hip.rotation.z = Math.max(0, Math.sin(step)) * 0.4 * moving * side;
      knee.rotation.z = Math.cos(step) * 0.3 * moving;
    }
    const up = c.alarm > 0 ? 1 : 0;
    for (const { arm, moving: jaw, side } of c.claws) {
      const pose = up * side * 0.35 + Math.sin(this.time * 1.1 + side) * 0.07;
      arm.rotation.z += (pose - arm.rotation.z) * Math.min(1, dt * 8);
      arm.position.y += (0.02 + up * 0.12 - arm.position.y) * Math.min(1, dt * 8);
      const snap = up ? Math.abs(Math.sin(this.time * 9)) * 0.55 : Math.max(0, Math.sin(this.time * 0.9 + side * 2)) * 0.25;
      jaw.rotation.z = side * (0.1 + snap);
    }
    c.eyes.forEach((eye, i) => {
      eye.rotation.z = Math.sin(this.time * 0.8 + i) * 0.12;
      eye.scale.y = 1 + up * 0.35;
    });
  }
}
