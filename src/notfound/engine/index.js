import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Water } from './water';
import { Bodies, disposeObject, loadPhysics } from './bodies';
import { Scenery } from './scenery';
import { Creatures } from './creatures';
import { Bubbles, Drops, createSnow } from './particles';
import { Cracks, Rime } from './ice';
import { Motion } from './motion';
import { Sound } from './audio';
import { compositeFrag, fullscreenVert } from './shaders';

const VIEW = 10; // height of the page in scene units
const DISTANCE = 16; // camera to the middle of the tank
const FLOOR = 1.2;
const STEP = 1 / 60;
const STRIKES = 4; // taps needed to break the ice

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export const DEFAULTS = { level: 45, gravity: 1 };

export async function createAquarium(canvas, options) {
  await Promise.all([
    loadPhysics(),
    // The floating sign is painted once, so its typeface has to be ready.
    document.fonts?.load('700 40px "Bricolage Grotesque Variable"').catch(() => {}),
  ]);
  return new Aquarium(canvas, options);
}

class Aquarium {
  constructor(canvas, { reducedMotion = false, onHome, onMessage, onChange, onError }) {
    this.canvas = canvas;
    this.calm = reducedMotion;
    this.on = { home: onHome, message: onMessage, change: onChange, error: onError };
    this.level = DEFAULTS.level;
    this.gravity = DEFAULTS.gravity;
    this.time = 0;
    this.backlog = 0;
    this.quality = 1;
    this.frames = [];
    this.tiltWithPointer = false;
    this.pointer = { x: 0, y: 0, px: 0, py: 0, active: false, down: false };
    this.shaking = 0;
    this.winter = false;
    this.frozen = false;
    this.freeze = 0;
    this.frost = 0;
    this.strain = 0;
    this.refreeze = 0;
    this.timers = new Set();

    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.autoClear = false;
    this.renderer.shadowMap.enabled = true;

    this.camera = new THREE.PerspectiveCamera((Math.atan(VIEW / 2 / DISTANCE) * 360) / Math.PI, 1, 1, 40);
    this.camera.position.set(0, VIEW / 2, DISTANCE);
    this.flat = new THREE.OrthographicCamera(-1, 1, VIEW, 0, -1, 1);
    this.ray = new THREE.Raycaster();

    this.#buildScene();
    this.#buildPasses();
    this.sound = new Sound();
    this.motion = new Motion((dx, dy) => this.kick(dx, dy));
    this.#resize();
    this.#listen();
    this.motion.listen();
    this.#loop(performance.now());
  }

  /* ---------- setup ---------- */

  #buildScene() {
    const scene = new THREE.Scene();
    this.scene = scene;
    scene.fog = new THREE.Fog('#032230', DISTANCE + 0.5, DISTANCE + 7.5);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.environment = pmrem.fromScene(room, 0.04);
    scene.environment = this.environment.texture;
    scene.environmentIntensity = 0.28;
    room.dispose();
    pmrem.dispose();
    scene.add(new THREE.HemisphereLight('#c8f4ff', '#4c4636', 0.45));
    const sun = new THREE.DirectionalLight('#fff3dc', 2.0);
    sun.position.set(-4, 14, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.03;
    sun.shadow.radius = 5;
    this.sun = sun;
    scene.add(sun, sun.target);
    this.bubbles = new Bubbles(scene);
    this.dropScene = new THREE.Scene();
    this.drops = new Drops();
    this.dropScene.add(this.drops.object);
  }

  #buildPasses() {
    this.sceneTarget = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.dropTarget = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
    this.cracks = new Cracks();
    this.rime = new Rime();
    const heights = { uHeights: { value: null }, uCount: { value: 1 }, uSize: { value: new THREE.Vector2() }, uTime: { value: 0 } };
    this.uniforms = {
      ...heights,
      uScene: { value: this.sceneTarget.texture },
      uDrops: { value: this.dropTarget.texture },
      uCracks: { value: this.cracks.texture },
      uRime: { value: this.rime.texture },
      uDropTexel: { value: new THREE.Vector2() },
      uFreeze: { value: 0 },
      uFrost: { value: 0 },
      uEnergy: { value: 0 },
      uPixel: { value: 0.01 },
      uCrackGlow: { value: 1 },
      uBand: { value: 0.3 },
      uLevel: { value: 4 },
    };
    const quad = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3, vertexShader: fullscreenVert, fragmentShader: compositeFrag,
        uniforms: this.uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending, transparent: true,
      })
    );
    quad.frustumCulled = false;
    this.snow = createSnow(heights);
    this.snow.object.renderOrder = 1;
    this.screen = new THREE.Scene();
    this.screen.add(quad, this.snow.object);
  }

  /** Everything whose size or position depends on the shape of the page. */
  #populate() {
    this.#clearTank();
    const { width } = this;
    this.scale = clamp(width / 15, 0.5, 1.12);
    this.water = new Water(width, this.#waterLevel());
    this.heightTexture = new THREE.DataTexture(
      new Float32Array(this.water.n), this.water.n, 1, THREE.RedFormat, THREE.FloatType
    );
    this.uniforms.uHeights.value = this.heightTexture;
    this.uniforms.uCount.value = this.water.n;
    this.scenery = new Scenery(this.scene, width, FLOOR, this.scale);
    this.creatures = new Creatures(this.scene, this.water, FLOOR, this.scale);
    this.bodies = new Bodies(this.scene, this.water, FLOOR);
    this.#addBodies();
    this.cracks.resize(width, VIEW);
    this.rime.resize(width, VIEW);
    this.drops.items = [];
    this.bubbles.items = [];
  }

  #addBodies() {
    const s = this.scale;
    const w = this.width;
    const narrow = w < 9;
    const drop = (i) => (this.calm ? this.water.level - 0.6 : 8.6 + i * 0.5);
    const at = narrow ? [-0.31, 0, 0.31] : [-0.27, -0.035, 0.2];
    const digit = (kind, i, extra) => this.bodies.add(kind, [s], {
      x: at[i] * w, home: at[i] * w, y: drop(i), angle: rand(-0.5, 0.5), role: 'digit',
      hover: narrow ? [0.52, 0.38, 0.47][i] : null, ...extra,
    });
    digit('four', 0, { ratio: narrow ? 1 : 0.78, lean: 0.12 });
    digit('lifebuoy', 1, { ratio: narrow ? 1 : 0.7, lean: -0.1 });
    digit('four', 2, { ratio: narrow ? 1 : 0.86, lean: -0.08 });
    const signScale = narrow ? s * 1.12 : s * 0.98;
    const signX = narrow ? w * 0.16 : w * 0.385;
    this.bodies.add('sign', [signScale, 'Take me home'], { x: signX, home: signX, y: drop(3), ratio: 0.2, upright: 1.6 });
    const bottleX = narrow ? w * -0.36 : w * -0.42;
    this.bodies.add('bottle', [s * (narrow ? 0.85 : 0.95)], { x: bottleX, home: bottleX, y: drop(2), ratio: 0.72, upright: 0.5, lean: -0.35 });
  }

  #clearTank() {
    if (!this.water) return;
    this.held = null;
    this.bodies.dispose();
    for (const part of [this.scenery, this.creatures]) {
      this.scene.remove(part.group);
      disposeObject(part.group);
    }
    this.heightTexture.dispose();
    this.water = null;
  }

  #waterLevel() {
    return (this.level / 100) * VIEW;
  }

  #resize = () => {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    if (!w || !h) return;
    this.pixels = [w, h];
    const width = (VIEW * w) / h;
    const first = !this.water;
    // A phone's address bar sliding away should not rebuild the tank.
    const rebuild = first || Math.abs(width - this.width) / this.width > 0.03;
    if (rebuild) {
      this.width = width;
      this.#populate();
    }
    this.#setResolution();
    this.camera.aspect = this.width / VIEW;
    this.camera.updateProjectionMatrix();
    this.flat.left = -this.width / 2;
    this.flat.right = this.width / 2;
    this.flat.updateProjectionMatrix();
    this.uniforms.uSize.value.set(this.width, VIEW);
    const cam = this.sun.shadow.camera;
    Object.assign(cam, { left: -this.width * 0.65, right: this.width * 0.65, top: 9, bottom: -9, near: 1, far: 32 });
    cam.updateProjectionMatrix();
  };

  #setResolution() {
    const [w, h] = this.pixels;
    const ratio = Math.min(window.devicePixelRatio || 1, 1.75) * this.quality;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    const W = Math.max(2, Math.round(w * ratio));
    const H = Math.max(2, Math.round(h * ratio));
    this.sceneTarget.setSize(W, H);
    const dw = Math.max(2, W >> 1);
    const dh = Math.max(2, H >> 1);
    this.dropTarget.setSize(dw, dh);
    this.uniforms.uDropTexel.value.set(1.5 / dw, 1.5 / dh);
    this.uniforms.uPixel.value = VIEW / H;
    this.drops.uniforms.uScale.value = dh / VIEW;
    this.bubbles.uniforms.uScale.value = (H / VIEW) * DISTANCE;
    this.snow.uniforms.uScale.value = H / VIEW;
  }

  /* ---------- pointer ---------- */

  #listen() {
    const { canvas } = this;
    let resizing;
    this.observer = new ResizeObserver(() => {
      clearTimeout(resizing);
      resizing = setTimeout(() => !this.disposed && this.#resize(), 120);
    });
    this.observer.observe(canvas);
    this.events = new AbortController();
    const { signal } = this.events;
    canvas.addEventListener('pointerdown', this.#down, { signal });
    window.addEventListener('pointermove', this.#move, { signal });
    window.addEventListener('pointerup', this.#up, { signal });
    window.addEventListener('pointercancel', this.#up, { signal });
    canvas.addEventListener('pointerleave', () => { this.pointer.active = false; }, { signal });
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.on.error?.();
    }, { signal });
  }

  #locate(event) {
    const box = this.canvas.getBoundingClientRect();
    const u = (event.clientX - box.left) / box.width;
    const v = 1 - (event.clientY - box.top) / box.height;
    return { u, v, x: (u - 0.5) * this.width, y: v * VIEW };
  }

  #pick({ u, v }) {
    this.ray.setFromCamera(new THREE.Vector2(u * 2 - 1, v * 2 - 1), this.camera);
    const hit = this.ray.intersectObjects(this.bodies.list.map((b) => b.object), true)[0];
    return hit?.object.userData.owner ?? null;
  }

  #down = (event) => {
    if (event.button) return;
    const at = this.#locate(event);
    Object.assign(this.pointer, { x: at.x, y: at.y, px: at.x, py: at.y, down: true, active: true });
    this.press = { x: event.clientX, y: event.clientY, time: performance.now(), item: null, id: event.pointerId };
    const item = this.#pick(at);
    this.press.item = item;
    if (this.freeze > 0.6 && at.y < this.water.heightAt(at.x) + 0.4 && item?.role !== 'sign') {
      this.strike(at.x, at.y);
      return;
    }
    if (item) {
      const pos = item.body.translation();
      this.held = item;
      item.held = { x: pos.x, y: pos.y, ox: pos.x - at.x, oy: pos.y - at.y };
      this.canvas.style.cursor = 'grabbing';
      return;
    }
    if (at.y < this.water.heightAt(at.x)) {
      for (let i = 0; i < 7; i++) this.bubbles.spawn(at.x + rand(-0.2, 0.2), at.y + rand(-0.2, 0.2), rand(-0.3, 0.6));
      this.sound.bubble();
      this.creatures.startle(at.x, at.y, 2.2);
    } else {
      // A tap in the air drops a splash of water.
      for (let i = 0; i < 12; i++) this.drops.spawn(at.x + rand(-0.12, 0.12), at.y + rand(-0.1, 0.1), rand(-0.8, 0.8), rand(-1, 1), rand(0.06, 0.14));
    }
  };

  #move = (event) => {
    if (this.press && event.pointerId !== this.press.id) return;
    const at = this.#locate(event);
    const over = event.target === this.canvas || this.held;
    this.pointer.x = at.x;
    this.pointer.y = at.y;
    this.pointer.active = Boolean(over);
    if (this.held) {
      this.held.held.x = clamp(at.x + this.held.held.ox, -this.width / 2 + 0.3, this.width / 2 - 0.3);
      this.held.held.y = clamp(at.y + this.held.held.oy, FLOOR + 0.2, VIEW - 0.4);
    } else if (over && event.pointerType === 'mouse') {
      this.hovering = at;
    }
  };

  #up = (event) => {
    const { press } = this;
    if (!press || event.pointerId !== press.id) return;
    this.press = null;
    this.pointer.down = false;
    if (event.pointerType !== 'mouse') this.pointer.active = false;
    this.canvas.style.cursor = '';
    if (this.held) {
      const v = this.held.body.linvel();
      const k = Math.min(1, 15 / (Math.hypot(v.x, v.y) || 1));
      this.held.body.setLinvel({ x: v.x * k, y: v.y * k, z: 0 }, true);
      this.held.held = null;
      this.held = null;
    }
    const tapped = event.type === 'pointerup' && performance.now() - press.time < 400
      && Math.hypot(event.clientX - press.x, event.clientY - press.y) < 7;
    if (!tapped) return;
    if (press.item?.role === 'sign') this.on.home?.();
    if (press.item?.role === 'bottle' && this.freeze < 0.6) this.on.message?.();
  };

  /* ---------- things the controls can do ---------- */

  setLevel(percent) {
    this.level = percent;
    this.water.level = this.#waterLevel();
  }

  setGravity(value) {
    this.gravity = value;
  }

  setTilt(on) {
    this.tiltWithPointer = on;
  }

  setSound(on) {
    return this.sound.set(on);
  }

  askForMotion() {
    return this.motion.askPermission();
  }

  kick(dx, dy) {
    const size = Math.hypot(dx, dy);
    if (this.freeze > 0.5) {
      this.strain += size;
      if (this.strain > 3.2) {
        this.strain = 0;
        this.strike(rand(-0.4, 0.4) * this.width, rand(FLOOR + 0.5, this.water.level));
      }
      return;
    }
    // The same jolt climbs much higher in a narrow tank.
    this.water.kick(dx * 0.9 * clamp(this.width / 13, 0.42, 1));
    this.bodies.kick(dx, dy);
    this.snow.uniforms.uWind.value += dx * 0.004;
  }

  wave() {
    if (this.#breakFirst()) return;
    const side = Math.random() < 0.5 ? -1 : 1;
    this.water.displace(side * this.width * 0.42, 1.5 * Math.max(this.scale, 0.6), 2.6);
    this.water.kick(-side * 2.2);
    this.sound.splash(5);
  }

  shake() {
    this.shaking = 1.3;
  }

  toss() {
    if (this.#breakFirst()) return;
    const digits = this.bodies.list.filter((b) => b.role === 'digit');
    const { body, mass } = digits[Math.floor(Math.random() * digits.length)];
    const at = body.translation();
    // Enough to clear the surface whatever the gravity is set to.
    const lift = Math.sqrt(2 * 9.8 * this.gravity * 4.4) + 4;
    body.applyImpulse({ x: rand(-2.5, 2.5) * mass, y: lift * mass, z: 0 }, true);
    body.setAngvel({ x: rand(-3, 3), y: rand(-4, 4), z: rand(-4, 4) }, true);
    this.#splash(at.x, 6, this.scale * 1.4);
  }

  fizz() {
    const x = rand(-0.35, 0.35) * this.width;
    for (let i = 0; i < 90; i++) {
      this.#later(i * 16, () => this.bubbles.spawn(x + rand(-0.5, 0.5) * this.scale, FLOOR + rand(0, 0.2), rand(-1, 1)));
    }
    this.sound.bubble();
  }

  setWinter(on) {
    this.winter = on;
    this.frozen = on;
    this.strain = 0;
    if (on && this.freeze < 0.05) this.cracks.clear();
    this.on.change?.({ winter: on });
  }

  /** Crack the ice at a point; enough cracks and it gives way. */
  strike(x, y) {
    if (this.freeze < 0.5 || !this.frozen) return;
    const count = this.cracks.count + 1;
    this.cracks.add(x, y, count / STRIKES, this.scale);
    this.sound.crack(0.6 + count * 0.15);
    this.creatures.startle(x, y, 3, 0.4);
    const surface = this.water.heightAt(x);
    if (surface - y < 1) {
      for (let i = 0; i < 6; i++) this.drops.spawn(x + rand(-0.3, 0.3), surface + 0.25, rand(-2, 2), rand(2, 4.5), rand(0.04, 0.08));
    }
    this.jolt = 0.05 + count * 0.02;
    if (count >= STRIKES) this.#shatter(x);
  }

  #shatter(x) {
    this.frozen = false;
    this.refreeze = 11;
    this.sound.shatter();
    this.jolt = 0.2;
    const { width, water, scale } = this;
    this.freeze = 0.55;
    const pieces = Math.round(clamp(width * 1.5, 9, 26));
    for (let i = 0; i < pieces; i++) {
      const px = (((i + rand(0.1, 0.9)) / pieces) - 0.5) * width * 0.96;
      const size = rand(0.2, 0.52) * Math.max(scale, 0.55);
      const deep = Math.random() < 0.35 ? rand(0.8, 2.4) : rand(-0.1, 0.5);
      const item = this.bodies.add('shard', [size], {
        x: px, y: Math.max(FLOOR + 0.5, water.level - deep), z: rand(-0.7, 0.7), angle: rand(0, 6), ratio: 0.88, upright: 0, life: rand(10, 16),
      });
      const m = item.mass;
      item.body.applyImpulse({ x: clamp(px - x, -3, 3) * 0.7 * m, y: rand(2, 6.5) * m, z: 0 }, true);
      item.body.setAngvel({ x: rand(-5, 5), y: rand(-5, 5), z: rand(-6, 6) }, true);
    }
    for (let i = 0; i < 9; i++) this.drops.burst(rand(-0.48, 0.48) * width, water.level + 0.1, rand(3, 6.5), scale, 14);
    water.displace(x, 1.6, -1.3);
    water.kick(rand(1.4, 2.4) * (Math.random() < 0.5 ? -1 : 1));
    for (const { body, mass, role } of this.bodies.list) {
      if (role !== 'shard') body.applyImpulse({ x: rand(-1, 1) * mass, y: rand(0.5, 2.5) * mass, z: 0 }, true);
    }
    this.creatures.startle(x, water.level - 1, 9, 0.8);
  }

  #breakFirst() {
    if (this.freeze < 0.5) return false;
    this.strike(rand(-0.4, 0.4) * this.width, rand(FLOOR + 0.6, this.water.level - 0.1));
    return true;
  }

  reset() {
    this.level = DEFAULTS.level;
    this.gravity = DEFAULTS.gravity;
    this.tiltWithPointer = false;
    this.shaking = 0;
    this.freeze = 0;
    this.setWinter(false);
    this.#populate();
  }

  #later(ms, fn) {
    const id = setTimeout(() => {
      this.timers.delete(id);
      if (!this.disposed) fn();
    }, ms);
    this.timers.add(id);
  }

  #splash(x, speed, size) {
    const power = clamp(speed, 2, 11);
    const s = this.scale;
    const y = this.water.heightAt(x);
    this.water.displace(x, 0.55 * size, -power * 0.075 * Math.min(size, 1.6));
    for (const side of [-1, 1]) {
      this.drops.burst(x + side * size * 0.45, y + 0.1, power * 0.72, s, Math.round(5 + power * 1.8 * Math.min(size, 1.3)));
    }
    for (let i = 0; i < power * 1.6 * size; i++) this.bubbles.spawn(x + rand(-0.5, 0.5) * size, y - rand(0.3, 1.2), rand(-0.6, 0.6));
    this.creatures.startle(x, y - 0.5, 1.8 * size);
    this.sound.splash(power * size);
  }

  /* ---------- simulation ---------- */

  #simulate(dt) {
    const { water, bodies, drops, pointer } = this;
    this.time += dt;
    this.#season(dt);
    const thaw = 1 - this.freeze;
    const g = 9.8 * this.gravity;

    let ax = this.motion.tilt;
    if (this.tiltWithPointer && pointer.active) ax += (pointer.x / this.width) * 2 * 3.4;
    if (!this.calm) ax += Math.sin(this.time * 0.62) * 0.14 + Math.sin(this.time * 1.27 + 1) * 0.12;
    if (this.shaking > 0) {
      this.shaking -= dt;
      const beat = Math.sin(this.time * 9);
      const strength = this.calm ? 0.3 : 1;
      this.kick(beat * 0.44 * strength, Math.cos(this.time * 13) * 0.3 * strength);
    }
    this.ax = ax;

    water.step(dt, ax, g, this.freeze);
    this.#stir(dt);
    bodies.step(dt, { ax: ax * 0.6, g, freeze: this.freeze, onSplash: (...a) => this.#splash(...a) });

    // Steep, fast-rising water breaks into spray, most of all at the glass.
    if (thaw > 0.5) {
      const { n, rate, h } = water;
      for (let i = 0; i < n; i++) {
        const edge = i < 3 || i > n - 4;
        const over = rate[i] - (edge ? 3.4 : 5.2);
        if (over > 0 && Math.random() < over * (edge ? 0.06 : 0.014)) {
          drops.burst(((i + 0.5) / n - 0.5) * water.width, h[i] + 0.05, Math.min(8.5, rate[i] * 0.95), this.scale, 8);
          if (Math.random() < 0.3) this.sound.splash(rate[i]);
        }
      }
    }
    drops.step(dt, water, g, ax, (p) => {
      if (thaw > 0.5) water.displace(p.x, 0.16, p.size * Math.min(6, -p.vy) * 0.035);
      if (Math.random() < 0.05) this.bubbles.spawn(p.x, p.y - 0.25, rand(-0.4, 0.4), rand(0.02, 0.05));
    });

    if (Math.random() < dt * 1.3 * thaw) this.bubbles.spawn(rand(-0.46, 0.46) * this.width, FLOOR + 0.1, rand(-2, 0.8), rand(0.025, 0.08));
    this.bubbles.step(dt, water, this.freeze, (b) => {
      if (b.size > 0.06) water.displace(b.x, 0.12, 0.012);
      if (Math.random() < 0.12) this.sound.bubble();
    });
    this.scenery.update(dt, water.flowAt(0), this.freeze);
    this.creatures.update(dt, this.freeze, pointer);
    const { uWind } = this.snow.uniforms;
    uWind.value *= Math.exp(-dt * 0.4);
  }

  /** Hands and moving objects push the water about. */
  #stir(dt) {
    const { water, pointer, bodies } = this;
    if (this.freeze > 0.4) return;
    const push = (x, y, vx, vy, radius, force) => {
      const depth = water.heightAt(x) - y;
      if (depth < -radius || depth > radius * 4) return;
      const near = Math.exp(-Math.max(0, depth) * 0.7) * force * dt;
      water.displace(x + radius * 0.7, radius, clamp(vx, -12, 12) * near);
      water.displace(x - radius * 0.7, radius, -clamp(vx, -12, 12) * near);
      water.displace(x, radius, clamp(vy, -12, 12) * near * 0.8);
    };
    if (pointer.active && !this.held) {
      const vx = (pointer.x - pointer.px) / dt;
      const vy = (pointer.y - pointer.py) / dt;
      if (vx || vy) push(pointer.x, pointer.y, vx, vy, 0.4, pointer.down ? 0.5 : 0.16);
    }
    pointer.px = pointer.x;
    pointer.py = pointer.y;
    for (const item of bodies.list) {
      if (item.wet < 0.02 || item.kind === 'shard') continue;
      const v = item.body.linvel();
      if (Math.abs(v.x) + Math.abs(v.y) < 0.8) continue;
      const at = item.body.translation();
      push(at.x, at.y, v.x, v.y, 0.7 * this.scale, 0.2);
    }
  }

  #season(dt) {
    if (this.winter && !this.frozen) {
      // Broken water freezes over again once it has calmed down.
      this.refreeze -= dt;
      if (this.refreeze < 0 && this.water.energy < 0.55 && !this.held) {
        this.cracks.clear();
        this.frozen = true;
      }
    }
    if (this.frozen) this.freeze = Math.min(1, this.freeze + dt / 3.4);
    else this.freeze = Math.max(0, this.freeze - dt / (this.winter ? 0.7 : 1.6));
    this.frost += ((this.winter ? 1 : 0) - this.frost) * Math.min(1, dt * (this.winter ? 0.7 : 1.3));
    this.jolt = (this.jolt || 0) * Math.exp(-dt * 9);
    const cold = this.freeze > 0.55;
    if (cold !== this.cold) {
      this.cold = cold;
      this.on.change?.({ frozen: cold });
    }
  }

  /* ---------- drawing ---------- */

  #render() {
    const { renderer, uniforms: u, water } = this;
    // Round off the sharpest crests before drawing them.
    const { data } = this.heightTexture.image;
    data.set(water.h);
    for (let pass = 0; pass < 3; pass++) {
      let before = data[0];
      for (let i = 1; i < water.n - 1; i++) {
        const here = data[i];
        data[i] = here * 0.5 + (before + data[i + 1]) * 0.25;
        before = here;
      }
    }
    this.heightTexture.needsUpdate = true;
    const ease = this.freeze * this.freeze * (3 - 2 * this.freeze);
    u.uTime.value = this.time;
    u.uFreeze.value = ease;
    u.uFrost.value = this.frost < 0.004 ? 0 : this.frost;
    u.uEnergy.value = water.energy;
    u.uLevel.value = water.level;
    u.uBand.value = clamp((VIEW * 0.62 - water.level) * 0.11, 0.1, 0.34);
    u.uCrackGlow.value = clamp(this.freeze * 2.2, 0, 1);
    this.snow.uniforms.uAmount.value = this.frost;
    this.snow.object.visible = this.frost > 0.01;
    this.scene.fog.color.set('#032230').lerp(new THREE.Color('#2c5a72'), ease);
    this.camera.position.x = this.jolt * Math.sin(this.time * 70);
    this.camera.position.y = VIEW / 2 + this.jolt * Math.cos(this.time * 83);
    this.drops.sync();

    renderer.setRenderTarget(this.sceneTarget);
    renderer.clear();
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(this.dropTarget);
    renderer.clear();
    renderer.render(this.dropScene, this.flat);
    renderer.setRenderTarget(null);
    renderer.clear();
    renderer.render(this.screen, this.flat);
  }

  #loop = (now) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.#loop);
    if (this.paused) return;
    const elapsed = Math.max(0, (now - (this.lastFrame ?? now)) / 1000);
    this.lastFrame = now;
    const dt = Math.min(elapsed, 0.05);
    if (!this.calm) this.motion.watchWindow(dt, VIEW / this.pixels[1]);
    this.backlog = Math.min(this.backlog + dt, STEP * 3);
    while (this.backlog >= STEP) {
      this.backlog -= STEP;
      this.#simulate(STEP);
    }
    if (this.hovering) {
      const item = this.#pick(this.hovering);
      this.canvas.style.cursor = item && this.freeze < 0.6 ? 'grab' : item?.role === 'sign' ? 'pointer' : '';
      this.hovering = null;
    }
    this.#render();
    this.#adapt(elapsed);
    this.sound.update(this.water.energy, this.freeze, this.time);
  };

  /** Trade sharpness for smoothness on slower devices. */
  #adapt(elapsed) {
    if (elapsed <= 0 || elapsed > 0.4) return;
    this.frames.push(elapsed);
    if (this.frames.length < 50) return;
    const mean = this.frames.reduce((a, b) => a + b) / this.frames.length;
    this.frames = [];
    if (mean < 0.024) return;
    if (this.quality > 0.55) {
      this.quality *= 0.82;
      this.#setResolution();
    } else if (this.sun.castShadow) {
      this.sun.castShadow = false;
    }
  }

  /** Runs the simulation ahead without drawing in between (used by tests). */
  advance(seconds) {
    this.paused = true;
    for (let t = 0; t < seconds; t += STEP) this.#simulate(STEP);
    this.#render();
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.timers.forEach(clearTimeout);
    this.events.abort();
    this.observer.disconnect();
    this.motion.dispose();
    this.sound.dispose();
    this.#clearTank();
    disposeObject(this.scene);
    disposeObject(this.dropScene);
    disposeObject(this.screen);
    this.cracks.texture.dispose();
    this.rime.texture.dispose();
    this.environment.dispose();
    this.sceneTarget.dispose();
    this.dropTarget.dispose();
    this.renderer.dispose();
  }
}
