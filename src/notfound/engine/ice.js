import * as THREE from 'three';

const rand = (a, b) => a + Math.random() * (b - a);

const canvasTexture = () => {
  const canvas = document.createElement('canvas');
  const texture = new THREE.CanvasTexture(canvas);
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  return { canvas, texture, ctx: canvas.getContext('2d') };
};

const fit = (layer, width, height, longest) => {
  const k = longest / Math.max(width, height);
  layer.canvas.width = Math.round(width * k);
  layer.canvas.height = Math.round(height * k);
  // A resized canvas needs a fresh upload rather than an update in place.
  layer.texture.dispose();
  return k;
};

/** Crack lines (red channel) and the bruised ice around them (green). */
export class Cracks {
  constructor() {
    this.layer = canvasTexture();
    this.count = 0;
  }

  get texture() {
    return this.layer.texture;
  }

  resize(width, height) {
    this.width = width;
    this.height = height;
    this.k = fit(this.layer, width, height, 1536);
    this.clear();
  }

  clear() {
    const { ctx, canvas, texture } = this.layer;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    texture.needsUpdate = true;
    this.count = 0;
  }

  add(x, y, power, scale) {
    const { ctx, texture } = this.layer;
    const k = this.k;
    const ox = (x + this.width / 2) * k;
    const oy = (this.height - y) * k;
    const size = k * Math.max(scale, 0.55);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const bruise = ctx.createRadialGradient(ox, oy, 0, ox, oy, size * (0.9 + power * 0.5));
    bruise.addColorStop(0, 'rgba(0,255,0,.9)');
    bruise.addColorStop(0.35, 'rgba(0,255,0,.25)');
    bruise.addColorStop(1, 'rgba(0,255,0,0)');
    ctx.fillStyle = bruise;
    ctx.fillRect(ox - size * 3, oy - size * 3, size * 6, size * 6);

    const run = (px, py, angle, length, width) => {
      const step = size * 0.11;
      ctx.beginPath();
      ctx.moveTo(px, py);
      let left = length;
      const heading = angle;
      while (left > 0) {
        const jump = step * rand(0.6, 1.7);
        angle = heading + rand(-0.62, 0.62);
        px += Math.cos(angle) * jump;
        py += Math.sin(angle) * jump;
        ctx.lineTo(px, py);
        left -= jump;
        if (width > 0.8 && Math.random() < 0.17) {
          const [bx, by, a] = [px, py, angle];
          branches.push([bx, by, a + rand(0.4, 1.1) * (Math.random() < 0.5 ? -1 : 1), left * rand(0.3, 0.7), width * 0.6]);
        }
      }
      ctx.strokeStyle = `rgba(255,70,0,${Math.min(1, 0.35 + width * 0.22)})`;
      ctx.lineWidth = Math.max(0.8, width * (k / 190));
      ctx.stroke();
    };
    const branches = [];
    const rays = Math.round(rand(6, 9));
    for (let i = 0; i < rays; i++) {
      branches.push([ox, oy, ((i + rand(-0.3, 0.3)) / rays) * Math.PI * 2, size * rand(1.1, 2.4) * (0.7 + power * 0.7), 3]);
    }
    while (branches.length) run(...branches.shift());
    // Broken rings near the point of impact.
    for (const r of [0.16, 0.38]) {
      ctx.beginPath();
      for (let i = 0; i <= 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        const d = size * r * rand(0.75, 1.25);
        if (Math.random() < 0.25) ctx.moveTo(ox + Math.cos(a) * d, oy + Math.sin(a) * d);
        else ctx.lineTo(ox + Math.cos(a) * d, oy + Math.sin(a) * d);
      }
      ctx.strokeStyle = 'rgba(210,50,0,.8)';
      ctx.lineWidth = Math.max(0.8, k / 110);
      ctx.stroke();
    }
    ctx.restore();
    texture.needsUpdate = true;
    this.count += 1;
  }
}

/** Feathery ice crystals along the edges of the window. */
export class Rime {
  constructor() {
    this.layer = canvasTexture();
  }

  get texture() {
    return this.layer.texture;
  }

  resize(width, height) {
    const k = fit(this.layer, width, height, 1280);
    const { ctx, canvas, texture } = this.layer;
    const { width: W, height: H } = canvas;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    ctx.lineCap = 'round';
    const fern = (x, y, angle, length, width_, depth) => {
      const steps = Math.max(3, Math.round(length / (k * 0.045)));
      const jump = length / steps;
      for (let i = 0; i < steps; i++) {
        const nx = x + Math.cos(angle) * jump;
        const ny = y + Math.sin(angle) * jump;
        ctx.strokeStyle = `rgba(255,255,255,${0.75 - 0.4 * (i / steps)})`;
        ctx.lineWidth = Math.max(0.5, width_ * (1 - i / steps));
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(nx, ny);
        ctx.stroke();
        x = nx;
        y = ny;
        angle += rand(-0.06, 0.06);
        if (depth > 0 && i > 0) {
          const len = length * 0.36 * (1 - i / steps) * rand(0.6, 1.1);
          fern(x, y, angle + 1.02, len, width_ * 0.55, depth - 1);
          fern(x, y, angle - 1.02, len, width_ * 0.55, depth - 1);
        }
      }
    };
    const reach = Math.min(1.5, width * 0.17) * k;
    const gap = k * 0.24;
    const grow = (x, y, inward) => fern(x, y, inward + rand(-0.55, 0.55), reach * rand(0.35, 1.15), k * 0.016, 1);
    for (let x = 0; x < W; x += gap * rand(0.6, 1.4)) {
      grow(x, 0, Math.PI / 2);
      grow(x, H, -Math.PI / 2);
    }
    for (let y = 0; y < H; y += gap * rand(0.6, 1.4)) {
      grow(0, y, 0);
      grow(W, y, Math.PI);
    }
    texture.needsUpdate = true;
  }
}
