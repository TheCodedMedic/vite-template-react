import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';

export const loadPhysics = () => RAPIER.init();

const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const q1 = new THREE.Quaternion();
const FRONT = new THREE.Vector3(0, 0, 1);
const UP = new THREE.Vector3(0, 1, 0);

const enamel = (color, roughness = 0.32) =>
  new THREE.MeshPhysicalMaterial({
    color, roughness, clearcoat: 0.7, clearcoatRoughness: 0.25,
  });

function canvasTexture(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/* ---------- shapes. Each returns { object, colliders, samples } ---------- */

function four(s) {
  const shape = new THREE.Shape(
    [[0.9, -1.3], [0.9, -0.75], [1.25, -0.75], [1.25, -0.2], [0.9, -0.2], [0.9, 1.3],
      [0.15, 1.3], [-1.1, -0.15], [-1.1, -0.75], [0.25, -0.75], [0.25, -1.3]]
      .map(([x, y]) => new THREE.Vector2(x * s, y * s))
  );
  shape.holes.push(new THREE.Path(
    [[0.25, -0.2], [0.25, 0.55], [-0.4, -0.2]].map(([x, y]) => new THREE.Vector2(x * s, y * s))
  ));
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.6 * s, bevelEnabled: true, bevelThickness: 0.09 * s, bevelSize: 0.07 * s, bevelSegments: 5,
  });
  geometry.translate(0, 0, -0.3 * s);
  const box = (hx, hy, x, y, angle = 0) => RAPIER.ColliderDesc
    .cuboid(hx * s, hy * s, 0.36 * s)
    .setTranslation(x * s, y * s, 0)
    .setRotation({ x: 0, y: 0, z: Math.sin(angle / 2), w: Math.cos(angle / 2) });
  return {
    object: new THREE.Mesh(geometry, enamel('#f6ead2')),
    colliders: [box(0.36, 1.33, 0.575, 0), box(1.22, 0.31, 0.075, -0.475), box(0.95, 0.3, -0.26, 0.39, 0.859)],
    samples: [[0.55, 1], [0.55, 0.5], [0.55, 0], [0.55, -0.5], [0.55, -1.05], [0, -0.48], [-0.75, -0.48], [-0.6, 0.05], [-0.15, 0.55], [1.05, -0.48]]
      .map(([x, y]) => new THREE.Vector3(x * s, y * s, 0)),
  };
}

// The zero is a lifebuoy, so it is the one digit that is keen to float.
function lifebuoy(s) {
  const tall = 1.2;
  const group = new THREE.Group();
  const stripes = canvasTexture(1024, 8, (g, w, h) => {
    g.fillStyle = '#f04a24';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#f8efdd';
    for (let i = 0; i < 4; i++) g.fillRect(((i + 0.5) / 4 - 0.052) * w, 0, 0.104 * w, h);
  });
  const material = enamel('#ffffff', 0.4);
  material.map = stripes;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.86 * s, 0.37 * s, 28, 120), material);
  ring.scale.y = tall;
  group.add(ring);
  const rope = new THREE.MeshStandardMaterial({ color: '#e9dcc0', roughness: 0.9 });
  for (let i = 0; i < 4; i++) {
    const points = [];
    for (let k = 0; k <= 12; k++) {
      const a = ((i + 0.5 + k / 12) / 4) * Math.PI * 2;
      const r = (1.2 + Math.sin((k / 12) * Math.PI) * 0.09) * s;
      points.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r * tall, 0.05 * s));
    }
    group.add(new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 24, 0.045 * s, 7), rope
    ));
  }
  const colliders = [];
  const samples = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const x = Math.cos(a) * 0.86 * s;
    const y = Math.sin(a) * 0.86 * s * tall;
    colliders.push(RAPIER.ColliderDesc.ball(0.38 * s).setTranslation(x, y, 0));
    samples.push(new THREE.Vector3(x, y, 0));
  }
  return { object: group, colliders, samples };
}

function sign(s, label) {
  const group = new THREE.Group();
  const [w, h, t] = [3.5 * s, 1.0 * s, 0.34 * s];
  const wood = (g, W, H) => {
    g.fillStyle = '#c98d4f';
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 90; i++) {
      g.strokeStyle = `rgba(${i % 2 ? '86,48,20' : '238,190,130'},${0.05 + Math.random() * 0.16})`;
      g.lineWidth = 1 + Math.random() * 5;
      const y = Math.random() * H;
      g.beginPath();
      g.moveTo(0, y);
      g.bezierCurveTo(W * 0.3, y + 14 * Math.random(), W * 0.6, y - 14 * Math.random(), W, y + 6);
      g.stroke();
    }
    g.fillStyle = 'rgba(60,30,12,.55)';
    g.fillRect(0, H * 0.495, W, 5);
  };
  const face = canvasTexture(1024, 292, (g, W, H) => {
    wood(g, W, H);
    g.fillStyle = '#2b1608';
    g.font = `700 122px "Bricolage Grotesque Variable", system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(label, W / 2, H / 2 + 6, W * 0.84);
    for (const x of [44, W - 44]) {
      g.beginPath();
      g.arc(x, H / 2, 13, 0, 7);
      g.fillStyle = '#5b3a20';
      g.fill();
    }
  });
  const side = new THREE.MeshStandardMaterial({ color: '#a86f3a', roughness: 0.75 });
  group.add(new THREE.Mesh(new RoundedBoxGeometry(w, h, t, 4, 0.1 * s), side));
  for (const dir of [1, -1]) {
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(w * 0.95, h * 0.86),
      new THREE.MeshStandardMaterial({ map: face, roughness: 0.7 })
    );
    plate.position.z = dir * (t / 2 + 0.004);
    if (dir < 0) plate.rotation.y = Math.PI;
    group.add(plate);
  }
  const samples = [];
  for (const x of [-0.42, -0.21, 0, 0.21, 0.42]) {
    for (const y of [-0.3, 0.3]) samples.push(new THREE.Vector3(x * w, y * h, 0));
  }
  return { object: group, colliders: [RAPIER.ColliderDesc.cuboid(w / 2, h / 2, t / 2)], samples };
}

function bottle(s) {
  const group = new THREE.Group();
  const profile = [[0, -0.95], [0.3, -0.95], [0.36, -0.88], [0.36, 0.1], [0.31, 0.32], [0.15, 0.55], [0.13, 0.9], [0.17, 0.92], [0.17, 1.0], [0.12, 1.0]]
    .map(([x, y]) => new THREE.Vector2(x * s, y * s));
  const paper = new THREE.Mesh(
    new THREE.CylinderGeometry(0.17 * s, 0.17 * s, 1.0 * s, 20),
    new THREE.MeshStandardMaterial({ color: '#f3e2b8', roughness: 0.9 })
  );
  paper.position.y = -0.28 * s;
  paper.rotation.z = 0.1;
  const ribbon = new THREE.Mesh(
    new THREE.CylinderGeometry(0.185 * s, 0.185 * s, 0.13 * s, 20),
    new THREE.MeshStandardMaterial({ color: '#f04a24', roughness: 0.6 })
  );
  ribbon.position.y = -0.28 * s;
  ribbon.rotation.z = 0.1;
  const cork = new THREE.Mesh(
    new THREE.CylinderGeometry(0.13 * s, 0.11 * s, 0.32 * s, 16),
    new THREE.MeshStandardMaterial({ color: '#b98652', roughness: 0.95 })
  );
  cork.position.y = 1.03 * s;
  const glass = new THREE.Mesh(
    new THREE.LatheGeometry(profile, 40),
    new THREE.MeshPhysicalMaterial({
      color: '#8fe8c4', roughness: 0.04, transparent: true, opacity: 0.34,
      side: THREE.DoubleSide, depthWrite: false, clearcoat: 1, envMapIntensity: 2.2,
    })
  );
  glass.renderOrder = 3;
  group.add(paper, ribbon, cork, glass);
  return {
    object: group,
    colliders: [
      RAPIER.ColliderDesc.capsule(0.3 * s, 0.35 * s).setTranslation(0, -0.35 * s, 0),
      RAPIER.ColliderDesc.capsule(0.25 * s, 0.15 * s).setTranslation(0, 0.65 * s, 0),
    ],
    samples: [-0.8, -0.5, -0.2, 0.1, 0.4, 0.8].map((y) => new THREE.Vector3(0, y * s, 0)),
  };
}

const iceMaterial = () => new THREE.MeshPhysicalMaterial({
  color: '#d5efff', roughness: 0.22, transparent: true, opacity: 0.62,
  clearcoat: 1, clearcoatRoughness: 0.15, flatShading: true, envMapIntensity: 1.3,
});

function shard(size) {
  const points = [];
  const corners = 5 + Math.floor(Math.random() * 3);
  const thick = size * (0.18 + Math.random() * 0.16);
  for (let i = 0; i < corners; i++) {
    const a = ((i + Math.random() * 0.7) / corners) * Math.PI * 2;
    const r = size * (0.65 + Math.random() * 0.45);
    points.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r * 0.75, thick));
    points.push(new THREE.Vector3(Math.cos(a) * r * 0.86, Math.sin(a) * r * 0.65, -thick));
  }
  const flat = new Float32Array(points.flatMap((p) => [p.x, p.y, p.z]));
  return {
    object: new THREE.Mesh(new ConvexGeometry(points), iceMaterial()),
    colliders: [RAPIER.ColliderDesc.convexHull(flat)],
    samples: [[0, 0], [0.5, 0], [-0.5, 0], [0, 0.35], [0, -0.35]].map(([x, y]) => new THREE.Vector3(x * size, y * size, 0)),
  };
}

const SHAPES = { four, lifebuoy, sign, bottle, shard };

/* ---------- the floating world ---------- */

export class Bodies {
  constructor(scene, water, floor) {
    this.scene = scene;
    this.water = water;
    this.floor = floor;
    this.world = new RAPIER.World({ x: 0, y: -9.8, z: 0 });
    this.world.timestep = 1 / 60;
    this.list = [];
    this.walls = [];
    this.setBounds(water.width);
  }

  setBounds(width) {
    for (const wall of this.walls) this.world.removeCollider(wall, false);
    const side = (hx, hy, hz, x, y, z) => this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setRestitution(0.35).setFriction(0.5)
    );
    this.walls = [
      side(1, 20, 4, -width / 2 - 1, 10, 0),
      side(1, 20, 4, width / 2 + 1, 10, 0),
      side(width, 1, 4, 0, this.floor - 1, 0),
      side(width, 1, 4, 0, 14, 0),
      side(width, 20, 1, 0, 10, 1.95),
      side(width, 20, 1, 0, 10, -2.05),
    ];
  }

  /**
   * ratio: density against water (below 1 floats). home: x to drift back to.
   * hover: a depth to hang at. upright: how firmly it keeps its angle.
   */
  add(kind, args, { x, y, z = 0, angle = 0, ratio = 0.8, home = null, hover = null, upright = 1, lean = 0, life = Infinity, role = kind }) {
    const { object, colliders, samples } = SHAPES[kind](...args);
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(x, y, z)
        .setRotation({ x: 0, y: 0, z: Math.sin(angle / 2), w: Math.cos(angle / 2) })
        .setLinearDamping(0.12)
        .setAngularDamping(0.7)
        .setCcdEnabled(kind !== 'shard')
    );
    for (const desc of colliders) this.world.createCollider(desc.setRestitution(0.25).setFriction(0.4), body);
    body.recomputeMassPropertiesFromColliders();
    object.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = !o.material.transparent;
        o.receiveShadow = true;
        o.userData.owner = null;
      }
    });
    const item = {
      kind, role, body, object, samples, home, hover, upright, lean, life, age: 0, mass: body.mass(),
      volume: body.mass() / ratio, wet: 0, lastWet: 0, speedIn: 0, held: null,
    };
    object.traverse((o) => { o.userData.owner = item; });
    this.scene.add(object);
    this.list.push(item);
    this.#sync(item);
    return item;
  }

  remove(item) {
    this.scene.remove(item.object);
    disposeObject(item.object);
    this.world.removeRigidBody(item.body);
    this.list.splice(this.list.indexOf(item), 1);
  }

  /** onSplash(x, speed, size) fires when something drops into the water. */
  step(dt, { ax, g, freeze, onSplash }) {
    const { water, world } = this;
    const thaw = 1 - freeze;
    world.timestep = dt;
    world.gravity = { x: ax * thaw, y: -g * (freeze > 0.5 ? 0 : 1), z: 0 };
    for (const item of [...this.list]) {
      item.age += dt;
      if (item.age > item.life) {
        this.remove(item);
        continue;
      }
      const { body } = item;
      const locked = freeze > 0.5 && !item.held;
      body.setLinearDamping(locked ? 60 : 0.12);
      body.setAngularDamping(locked ? 60 : 0.7);
      if (item.held) this.#drag(item, dt);
      if (!locked) this.#float(item, dt, g, thaw);
      const speed = body.linvel().y;
      if (item.lastWet < 0.12 && item.wet >= 0.12 && speed < -1.6) {
        const at = body.translation();
        onSplash(at.x, -speed, Math.cbrt(item.volume));
      }
      item.lastWet = item.wet;
    }
    world.step();
    for (const item of this.list) this.#sync(item);
  }

  #float(item, dt, g, thaw) {
    const { water } = this;
    const { body, samples, mass, volume } = item;
    const at = body.translation();
    const rot = body.rotation();
    const lin = body.linvel();
    const ang = body.angvel();
    q1.set(rot.x, rot.y, rot.z, rot.w);
    const share = volume / samples.length;
    const reach = Math.cbrt(share) * 0.5;
    let wet = 0;
    for (const sample of samples) {
      v1.copy(sample).applyQuaternion(q1);
      const x = at.x + v1.x;
      const y = at.y + v1.y;
      const sub = Math.min(1, Math.max(0, (water.heightAt(x) - y) / (2 * reach) + 0.5));
      if (sub <= 0) continue;
      wet += sub / samples.length;
      // Velocity of this point, relative to the water around it.
      const vx = lin.x + ang.y * v1.z - ang.z * v1.y - water.flowAt(x) * 0.8;
      const vy = lin.y + ang.z * v1.x - ang.x * v1.z;
      const vz = lin.z + ang.x * v1.y - ang.y * v1.x;
      const drag = share * sub * (1.5 + 0.35 * Math.hypot(vx, vy, vz)) * dt;
      const lift = share * sub * g * dt;
      body.applyImpulseAtPoint(
        { x: -vx * drag - water.slopeAt(x) * lift * 0.55, y: lift - vy * drag, z: -vz * drag },
        { x, y, z: at.z + v1.z },
        true
      );
    }
    item.wet = wet;

    // Gentle nudges: face the viewer, stay in reading order, keep off the glass.
    let fx = 0;
    let fy = 0;
    if (item.home !== null && !item.held) fx = (item.home - at.x) * 0.55 * mass * wet;
    if (item.hover !== null) {
      const target = Math.min(this.floor + (water.level - this.floor) * item.hover, water.heightAt(at.x) - 0.5);
      fy = (target - at.y) * 1.2 * mass * wet;
    }
    body.applyImpulse({ x: fx * dt * thaw, y: fy * dt * thaw, z: -at.z * 2.5 * mass * dt }, true);
    if (item.upright > 0) {
      const inertia = mass * reach * reach * 26 * item.upright * dt;
      v2.copy(FRONT).applyQuaternion(q1).cross(FRONT);
      v3.copy(UP).applyQuaternion(q1);
      const roll = Math.atan2(-v3.x, v3.y) - item.lean;
      body.applyTorqueImpulse({
        x: v2.x * inertia * 4, y: v2.y * inertia * 4, z: -Math.sin(roll) * inertia * (wet > 0.02 ? 1.4 : 0.2),
      }, true);
    }
  }

  #drag(item, dt) {
    const at = item.body.translation();
    const pull = 14;
    const cap = 26;
    const x = (item.held.x - at.x) * pull;
    const y = (item.held.y - at.y) * pull;
    const k = Math.min(1, cap / (Math.hypot(x, y) || 1));
    const now = item.body.linvel();
    const mix = Math.min(1, dt * 22);
    item.body.setLinvel({ x: now.x + (x * k - now.x) * mix, y: now.y + (y * k - now.y) * mix, z: -at.z * 4 }, true);
  }

  #sync(item) {
    const at = item.body.translation();
    const rot = item.body.rotation();
    item.object.position.set(at.x, at.y, at.z);
    item.object.quaternion.set(rot.x, rot.y, rot.z, rot.w);
    if (Number.isFinite(item.life)) {
      item.object.scale.setScalar(Math.max(0.001, Math.min(1, (item.life - item.age) / 3)));
    }
  }

  /** Shove everything, as when the window itself is yanked. */
  kick(dx, dy) {
    for (const { body, mass, wet } of this.list) {
      const k = mass * (0.35 + 0.35 * (1 - wet));
      body.applyImpulse({ x: dx * k, y: dy * k, z: 0 }, true);
      body.applyTorqueImpulse({ x: 0, y: 0, z: -dx * k * 0.12 }, true);
    }
  }

  dispose() {
    for (const item of [...this.list]) this.remove(item);
    this.world.free();
  }
}

export function disposeObject(root) {
  root.traverse((o) => {
    o.geometry?.dispose();
    for (const m of [o.material].flat().filter(Boolean)) {
      m.map?.dispose();
      m.dispose();
    }
  });
}
