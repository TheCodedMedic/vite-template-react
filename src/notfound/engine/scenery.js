import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const rand = (a, b) => a + Math.random() * (b - a);

/** Bakes a colour into a geometry so many parts can share one material. */
export function paint(geometry, color) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.deleteAttribute('uv');
  const pos = g.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    c.set(typeof color === 'function' ? color(pos.getX(i), pos.getY(i), pos.getZ(i)) : color);
    c.toArray(colors, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

function bumps(x, z) {
  return Math.sin(x * 0.7 + z * 0.4) * 0.09 + Math.sin(x * 1.9 - z * 1.1 + 2) * 0.05 + Math.sin(x * 4.1 + z * 2.7) * 0.018;
}

function sandTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  const img = g.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const n = Math.random();
    const v = 0.86 + n * 0.16 - (n > 0.985 ? 0.4 : 0);
    img.data.set([232 * v, 205 * v, 160 * v, 255], i * 4);
  }
  g.putImageData(img, 0, 0);
  for (let i = 0; i < 260; i++) {
    g.fillStyle = ['#8f7452', '#fff3d8', '#b99870', '#6d5a48'][i % 4];
    g.globalAlpha = rand(0.4, 0.9);
    g.beginPath();
    g.ellipse(rand(0, size), rand(0, size), rand(1, 3.6), rand(1, 2.4), rand(0, 3), 0, 7);
    g.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function sand(width, floor) {
  const w = width * 1.4;
  const geometry = new THREE.PlaneGeometry(w, 7, Math.ceil(w * 5), 30);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, 0, -1.7);
  const pos = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, floor - 0.1 + bumps(x, z) + Math.max(0, -z - 1.5) * 0.12);
    uv.setXY(i, x / 4, z / 4);
  }
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map: sandTexture(), roughness: 1 }));
  mesh.receiveShadow = true;

  // The cut face of the sand, pressed up against the glass.
  const face = new THREE.PlaneGeometry(w, 2, Math.ceil(w * 5), 1);
  const edge = face.attributes.position;
  for (let i = 0; i < edge.count; i++) {
    const x = edge.getX(i);
    edge.setXYZ(i, x, edge.getY(i) > 0 ? floor - 0.1 + bumps(x, 1.8) : floor - 2, 1.8);
    face.attributes.uv.setXY(i, x / 4, edge.getY(i) / 4);
  }
  const front = new THREE.Mesh(face, mesh.material.clone());
  front.material.color.set('#b8a184');
  front.receiveShadow = true;
  mesh.add(front);
  return mesh;
}

function rocks(width, floor, scale) {
  const parts = [];
  const place = (x, z, r) => {
    const g = new THREE.SphereGeometry(r, 40, 28);
    const pos = g.attributes.position;
    const seed = rand(0, 50);
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const n = v.clone().normalize();
      const k = 1 + 0.17 * Math.sin(n.x * 3.1 + seed) * Math.cos(n.y * 2.7 + seed * 2) + 0.09 * Math.sin(n.z * 6 + n.x * 5 + seed)
        + 0.03 * Math.sin(n.x * 17 + n.y * 13 + seed);
      pos.setXYZ(i, v.x * k * 1.35, v.y * k * 0.72, v.z * k);
    }
    g.computeVertexNormals();
    g.translate(x, floor + r * 0.18, z);
    parts.push(paint(g, (px, py) => new THREE.Color('#47545c').lerp(new THREE.Color('#5f7a63'), Math.max(0, Math.min(1, (py - floor) / r)) * 0.7)));
  };
  place(width * -0.25, -2.8, 1.15 * scale);
  place(width * -0.33, -2.2, 0.62 * scale);
  place(width * 0.3, -3, 1.35 * scale);
  place(width * 0.2, -2.3, 0.55 * scale);
  place(width * 0.02, -3.4, 0.8 * scale);
  place(width * 0.43, -1.6, 0.4 * scale);
  const mesh = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

function coral(width, floor, scale) {
  const parts = [];
  const branch = (from, dir, length, radius, depth, color) => {
    const to = from.clone().addScaledVector(dir, length);
    const g = new THREE.CapsuleGeometry(radius, length, 5, 9);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
    const mid = from.clone().add(to).multiplyScalar(0.5);
    g.translate(mid.x, mid.y, mid.z);
    const base = new THREE.Color(color);
    parts.push(paint(g, () => base.clone().lerp(new THREE.Color('#ffd9c4'), (4 - depth) * 0.13)));
    if (depth <= 0) return;
    for (let i = 0; i < 2 + (Math.random() > 0.6 ? 1 : 0); i++) {
      const next = dir.clone().add(new THREE.Vector3(rand(-0.8, 0.8), rand(0, 0.4), rand(-0.6, 0.6))).normalize();
      branch(to, next, length * rand(0.68, 0.85), radius * 0.74, depth - 1, color);
    }
  };
  const colony = (x, z, size, color) => {
    for (let i = 0; i < 3; i++) {
      branch(new THREE.Vector3(x + rand(-0.15, 0.15) * size, floor - 0.1, z), new THREE.Vector3(rand(-0.6, 0.6), 1, rand(-0.3, 0.3)).normalize(), 0.42 * size, 0.1 * size, 3, color);
    }
  };
  colony(width * -0.2, -1.7, scale, '#e2566f');
  colony(width * 0.37, -2, scale * 1.1, '#e98a3c');
  if (width > 9) colony(width * 0.1, -2.7, scale * 0.8, '#b65bd0');
  const mesh = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
  mesh.castShadow = true;
  return mesh;
}

/** Seagrass and kelp in one mesh, swayed by the vertex shader. */
function plants(width, floor, scale, uniforms) {
  const position = [];
  const color = [];
  const sway = [];
  const index = [];
  const c = new THREE.Color();
  const strip = (points, w, phase, from, to, t0 = 0, t1 = 1, normalTurn = 0) => {
    const base = position.length / 3;
    const n = points.length;
    points.forEach(([x, y, z], i) => {
      const t = i / (n - 1);
      const half = w * Math.sin(Math.PI * Math.min(0.97, 0.22 + t * 0.78)) * 0.5;
      for (const side of [-1, 1]) {
        position.push(x + side * half * Math.cos(normalTurn), y, z + side * half * Math.sin(normalTurn));
        c.set(from).lerp(new THREE.Color(to), t).multiplyScalar(side < 0 ? 0.82 : 1.08);
        color.push(c.r, c.g, c.b);
        sway.push(t0 + (t1 - t0) * t, phase);
      }
      if (i < n - 1) {
        const k = base + i * 2;
        index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    });
  };
  const grass = (x, z, height, count) => {
    for (let i = 0; i < count; i++) {
      const bx = x + rand(-0.6, 0.6) * scale;
      const h = height * rand(0.5, 1.1);
      const curl = rand(-0.35, 0.35) * h * 0.5;
      const pts = [];
      for (let k = 0; k <= 12; k++) {
        const t = k / 12;
        pts.push([bx + curl * t * t, floor - 0.12 + h * t, z + rand(0, 0.001) + (i % 5) * 0.09]);
      }
      strip(pts, rand(0.13, 0.24) * scale, x + rand(0, 1.2), '#0b4a2a', i % 3 ? '#5fd46a' : '#a6e85a', 0, h / 4, rand(-0.7, 0.7));
    }
  };
  const kelp = (x, z, height) => {
    const phase = rand(0, 6);
    const pts = [];
    for (let k = 0; k <= 16; k++) pts.push([x, floor - 0.12 + (height * k) / 16, z]);
    strip(pts, 0.08 * scale, phase, '#4a3d12', '#a58a2c', 0, height / 4);
    for (let k = 2; k < 17; k++) {
      const y = floor + (height * k) / 17;
      const dir = k % 2 ? 1 : -1;
      const len = (0.75 - Math.abs(k / 17 - 0.45) * 0.6) * scale;
      const leaf = [];
      for (let i = 0; i <= 6; i++) {
        const t = i / 6;
        leaf.push([x + dir * len * t, y + 0.25 * scale * Math.sin(t * 2.4), z + 0.02 * k * dir]);
      }
      // A leaf runs sideways, so widen it vertically.
      const base = position.length / 3;
      const t0 = ((k / 17) * height) / 4;
      strip(leaf, 0, phase, '#7c6a1c', '#d3b545', t0, t0 + 0.06);
      for (let i = 0; i <= 6; i++) {
        const w = Math.sin(Math.PI * Math.min(0.98, 0.1 + i / 6.6)) * 0.12 * scale;
        position[(base + i * 2) * 3 + 1] -= w;
        position[(base + i * 2 + 1) * 3 + 1] += w;
      }
    }
  };
  const tall = Math.max(scale, 0.62);
  grass(width * -0.455, -0.9, 2.9 * tall, 16);
  grass(width * -0.4, -2.2, 2.2 * tall, 12);
  grass(width * 0.465, -1.1, 3.4 * tall, 18);
  grass(width * 0.4, -2.6, 2.4 * tall, 12);
  grass(width * 0.13, -3.2, 1.5 * tall, 10);
  kelp(width * 0.425, -1.9, 2.9 * tall);
  kelp(width * -0.485, -2.4, 2.7 * tall);
  if (width > 9) {
    kelp(width * -0.13, -3.6, 2.5);
    kelp(width * 0.335, -3.3, 2.6);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  geometry.setAttribute('aSway', new THREE.Float32BufferAttribute(sway, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.6 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `attribute vec2 aSway; uniform float uSwayTime, uFlow, uStill;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      float bend = aSway.x * aSway.x + aSway.x * 0.25;
      transformed.x += bend * (uFlow + uStill * (0.30 * sin(uSwayTime * 1.1 + aSway.y - aSway.x * 2.2) + 0.12 * sin(uSwayTime * 2.3 + aSway.y * 2.0)));
      transformed.z += bend * uStill * 0.14 * sin(uSwayTime * 0.9 + aSway.y * 1.7);
      transformed.y -= bend * abs(uFlow) * 0.35;`
    );
  };
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}

export class Scenery {
  constructor(scene, width, floor, scale) {
    this.scene = scene;
    this.uniforms = { uSwayTime: { value: 0 }, uFlow: { value: 0 }, uStill: { value: 1 } };
    this.group = new THREE.Group();
    this.group.add(
      sand(width, floor), rocks(width, floor, scale), coral(width, floor, scale), plants(width, floor, scale, this.uniforms)
    );
    scene.add(this.group);
  }

  update(dt, flow, freeze) {
    const u = this.uniforms;
    const live = 1 - freeze;
    u.uSwayTime.value += dt * live;
    u.uStill.value += (live - u.uStill.value) * Math.min(1, dt * 2);
    const lean = Math.max(-1.3, Math.min(1.3, flow * 0.42)) * live;
    u.uFlow.value += (lean - u.uFlow.value) * Math.min(1, dt * 3.5);
  }
}
