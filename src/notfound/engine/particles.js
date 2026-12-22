import * as THREE from 'three';
import { bubbleFrag, bubbleVert, dropFrag, dropVert, snowFrag, snowVert } from './shaders';

const rand = (a, b) => a + Math.random() * (b - a);

const points = (max, vert, frag, uniforms, blending) => {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(max * 3), 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(max), 1));
  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: vert, fragmentShader: frag, uniforms,
    transparent: true, depthWrite: false, ...blending,
  });
  const object = new THREE.Points(geometry, material);
  object.frustumCulled = false;
  return object;
};

/** Airborne water. Lives in its own scene, drawn as merging blobs. */
export class Drops {
  constructor(max = 700) {
    this.max = max;
    this.items = [];
    this.uniforms = { uScale: { value: 1 } };
    this.object = points(max, dropVert, dropFrag, this.uniforms, {
      depthTest: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    });
    this.object.geometry.setAttribute('aVel', new THREE.BufferAttribute(new Float32Array(max * 2), 2));
  }

  spawn(x, y, vx, vy, size) {
    if (this.items.length < this.max) this.items.push({ x, y, vx, vy, size, age: 0 });
  }

  /** A ragged sheet of water thrown from one spot. */
  burst(x, y, power, scale, count) {
    const lean = rand(-0.5, 0.5);
    for (let i = 0; i < count; i++) {
      const t = i / count;
      const spread = rand(-1, 1);
      this.spawn(
        x + spread * 0.28 * scale, y + rand(-0.05, 0.1),
        (spread * 0.5 + lean) * power * (0.4 + t * 0.5),
        power * (0.35 + 0.75 * Math.random() * (1 - Math.abs(spread) * 0.4)),
        rand(0.035, 0.125) * (1.15 - t * 0.6) * Math.max(scale, 0.6)
      );
    }
  }

  step(dt, water, g, ax, onLand) {
    const edge = water.width / 2;
    const keep = [];
    for (const p of this.items) {
      p.age += dt;
      p.vx += ax * dt * 0.5;
      p.vy -= g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (Math.abs(p.x) > edge - 0.02) {
        // Hit the glass: lose speed and run down it.
        p.x = Math.sign(p.x) * (edge - 0.02);
        p.vx *= -0.12;
        p.vy *= 0.9;
      }
      if (p.vy < 0 && p.y < water.heightAt(p.x)) onLand(p);
      else if (p.age < 6 && p.y > 0) keep.push(p);
    }
    this.items = keep;
  }

  sync() {
    const { position, aSize, aVel } = this.object.geometry.attributes;
    this.items.forEach((p, i) => {
      position.setXYZ(i, p.x, p.y, 0);
      aSize.setX(i, p.size * Math.min(1, 0.4 + p.age * 8));
      aVel.setXY(i, p.vx, p.vy);
    });
    this.object.geometry.setDrawRange(0, this.items.length);
    position.needsUpdate = aSize.needsUpdate = aVel.needsUpdate = true;
  }
}

export class Bubbles {
  constructor(scene, max = 220) {
    this.max = max;
    this.items = [];
    this.uniforms = { uScale: { value: 1 } };
    this.object = points(max, bubbleVert, bubbleFrag, this.uniforms, { blending: THREE.NormalBlending });
    this.object.renderOrder = 5;
    scene.add(this.object);
  }

  spawn(x, y, z = 0, size = rand(0.03, 0.11)) {
    if (this.items.length < this.max) this.items.push({ x, y, z, size, phase: rand(0, 6), v: 0 });
  }

  step(dt, water, freeze, onPop) {
    const keep = [];
    for (const b of this.items) {
      const h = water.heightAt(b.x);
      b.phase += dt * 5;
      b.v += (1.1 + b.size * 9 - b.v) * Math.min(1, dt * 3);
      b.y += b.v * dt * (1 - freeze * 0.93);
      b.x += (Math.sin(b.phase) * 0.22 + water.flowAt(b.x) * 0.7) * dt * (1 - freeze);
      if (b.y < h - 0.05) keep.push(b);
      else onPop(b);
    }
    this.items = keep;
    const { position, aSize } = this.object.geometry.attributes;
    keep.forEach((b, i) => {
      position.setXYZ(i, b.x, b.y, b.z);
      aSize.setX(i, b.size);
    });
    this.object.geometry.setDrawRange(0, keep.length);
    position.needsUpdate = aSize.needsUpdate = true;
  }
}

export function createSnow(shared, count = 420) {
  const uniforms = {
    ...shared, uScale: { value: 1 }, uAmount: { value: 0 }, uWind: { value: 0 },
  };
  const object = points(count, snowVert, snowFrag, uniforms, {
    depthTest: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const seeds = new Float32Array(count * 3).map(() => Math.random());
  object.geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));
  return { object, uniforms };
}
