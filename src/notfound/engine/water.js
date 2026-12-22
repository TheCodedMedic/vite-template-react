// One-dimensional shallow-water simulation: the tank seen from the front.
// h[i] is the surface height of column i, u[i] the horizontal speed of the
// water crossing the wall between column i and i + 1. Moving volume between
// neighbours (rather than animating a wave) is what makes it slosh, pile up
// against the glass and settle by itself.

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export class Water {
  constructor(width, level, maxHeight = 9.4) {
    this.width = width;
    this.level = level;
    this.maxHeight = maxHeight;
    this.n = Math.round(clamp(width / 0.08, 48, 256));
    this.dx = width / this.n;
    this.h = new Float32Array(this.n).fill(level);
    this.u = new Float32Array(this.n);
    this.rate = new Float32Array(this.n); // vertical speed of the surface
    this.flux = new Float32Array(this.n);
    this.energy = 0;
  }

  /** ax: sideways acceleration, g: gravity, freeze: 0 liquid to 1 solid. */
  step(dt, ax, g, freeze = 0) {
    const speed = Math.sqrt(g * this.maxHeight) + 5;
    const steps = Math.max(1, Math.ceil((speed * dt) / (this.dx * 0.6)));
    for (let s = 0; s < steps; s++) this.#substep(dt / steps, ax, g, freeze);

    // Ease the total volume towards the requested level.
    let mean = 0;
    let motion = 0;
    for (let i = 0; i < this.n; i++) {
      mean += this.h[i];
      motion += Math.abs(this.rate[i]) + Math.abs(this.u[i]) * 0.4;
    }
    const fix = (this.level - mean / this.n) * Math.min(1, dt * 1.6);
    for (let i = 0; i < this.n; i++) this.h[i] += fix;
    this.energy += (motion / this.n - this.energy) * Math.min(1, dt * 6);
  }

  #substep(dt, ax, g, freeze) {
    const { n, h, u, dx, flux, rate } = this;
    const damp = Math.exp(-dt * (0.42 + freeze * 14));
    const push = ax * (1 - freeze);
    for (let i = 0; i < n - 1; i++) {
      const left = u[i > 0 ? i - 1 : 0];
      const right = u[i < n - 2 ? i + 1 : i];
      const smooth = (left + right - 2 * u[i]) * 0.12;
      u[i] = clamp(
        (u[i] + smooth + dt * (push - (g * (h[i + 1] - h[i])) / dx)) * damp,
        -9,
        9
      );
      // Upwinding keeps every column positive however hard it is shaken.
      flux[i] = u[i] * (u[i] > 0 ? h[i] : h[i + 1]);
    }
    u[n - 1] = 0;
    flux[n - 1] = 0;
    for (let i = 0; i < n; i++) {
      const before = h[i];
      const inflow = i > 0 ? flux[i - 1] : 0;
      h[i] = clamp(before + (dt * (inflow - flux[i])) / dx, 0.05, this.maxHeight);
      rate[i] = (h[i] - before) / dt;
    }
  }

  /** x runs from -width / 2 to width / 2, as in the scene. */
  #sample(field, x) {
    const f = clamp((x / this.width + 0.5) * this.n - 0.5, 0, this.n - 1.001);
    const i = Math.floor(f);
    return field[i] + (field[i + 1] - field[i]) * (f - i);
  }

  heightAt(x) {
    return this.#sample(this.h, x);
  }

  flowAt(x) {
    return this.#sample(this.u, x);
  }

  slopeAt(x) {
    const e = this.dx * 2;
    return (this.heightAt(x + e) - this.heightAt(x - e)) / (2 * e);
  }

  /** Raise (or lower) the surface around x without changing the volume. */
  displace(x, radius, amount) {
    let total = 0;
    const bump = (i) => {
      const d = ((i + 0.5) * this.dx - this.width / 2 - x) / radius;
      return Math.abs(d) > 3 ? 0 : amount * Math.exp(-d * d);
    };
    for (let i = 0; i < this.n; i++) total += bump(i);
    const mean = total / this.n;
    for (let i = 0; i < this.n; i++) {
      this.h[i] = clamp(this.h[i] + bump(i) - mean, 0.05, this.maxHeight);
    }
  }

  /** Give the whole body of water a sideways kick. */
  kick(dv) {
    for (let i = 0; i < this.n - 1; i++) {
      const edge = Math.min(1, (Math.min(i, this.n - 2 - i) + 1) / 6);
      this.u[i] = clamp(this.u[i] + dv * edge, -9, 9);
    }
  }
}
