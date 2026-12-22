// Turns real movement (dragging the browser window, tilting or shaking a
// phone) into the sideways acceleration felt by the water.

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Which way the screen is turned relative to the phone's own axes. */
export function toScreenAxes(x, y, angle) {
  switch (((angle % 360) + 360) % 360) {
    case 90: return [-y, x];
    case 180: return [-x, -y];
    case 270: return [y, -x];
    default: return [x, y];
  }
}

export class Motion {
  /** onKick(dx, dy): a jolt, in scene units per second. */
  constructor(onKick) {
    this.onKick = onKick;
    this.tilt = 0; // steady sideways pull, m/s²
    this.last = null;
    this.vx = 0;
    this.vy = 0;
    this.received = false;
    this.rest = null;
    this.asks = typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function';
    // Apple devices report gravity with the opposite sign to everyone else.
    this.apple = /iP(hone|ad|od)|Macintosh/.test(navigator.userAgent);
  }

  listen() {
    window.addEventListener('devicemotion', this.#onMotion);
  }

  /** True on phones that are holding readings back until the user agrees. */
  get needsPermission() {
    return this.asks && !this.received && matchMedia('(pointer: coarse)').matches;
  }

  /** Must be called from a tap. */
  async askPermission() {
    try {
      await DeviceMotionEvent.requestPermission();
    } catch {
      // Refused or unavailable: the tank still works by touch.
    }
  }

  #onMotion = (event) => {
    const a = event.accelerationIncludingGravity;
    if (!a || a.x === null || a.y === null) return;
    this.received = true;
    const sign = this.apple ? 1 : -1;
    const angle = window.screen?.orientation?.angle ?? window.orientation ?? 0;
    const [x, y] = toScreenAxes(a.x * sign, a.y * sign, angle);
    // Split the slow part (tilt) from the quick part (shaking).
    this.tilt += (clamp(x, -7, 7) - this.tilt) * 0.12;
    if (this.rest === null) this.rest = y;
    this.rest += (y - this.rest) * 0.12;
    const jx = x - this.tilt;
    const jy = y - this.rest;
    if (Math.hypot(jx, jy) > 2.5) {
      const dt = clamp((event.interval || 16) / 1000, 0.008, 0.034);
      this.onKick(clamp(jx, -30, 30) * dt * 2.6, clamp(jy, -30, 30) * dt * 1.5);
    }
  };

  /** Call every frame: reads how far the browser window itself has moved. */
  watchWindow(dt, unitsPerPixel) {
    const x = window.screenX;
    const y = window.screenY;
    if (!this.last || dt <= 0) {
      this.last = [x, y];
      return;
    }
    const dx = x - this.last[0];
    const dy = y - this.last[1];
    this.last = [x, y];
    // Snapping or maximising jumps the window; that is not a shake.
    if (Math.abs(dx) > 700 || Math.abs(dy) > 700) return;
    const blend = Math.min(1, dt * 18);
    const vx = this.vx + ((dx / dt) * unitsPerPixel - this.vx) * blend;
    const vy = this.vy + ((-dy / dt) * unitsPerPixel - this.vy) * blend;
    const kx = this.vx - vx;
    const ky = this.vy - vy;
    this.vx = vx;
    this.vy = vy;
    if (Math.hypot(kx, ky) > 0.02) this.onKick(clamp(kx * 0.6, -4, 4), clamp(ky * 0.6, -4, 4));
  }

  dispose() {
    window.removeEventListener('devicemotion', this.#onMotion);
  }
}
