// Every sound is synthesised, so there is nothing to download.

const rand = (a, b) => a + Math.random() * (b - a);

export class Sound {
  constructor() {
    this.on = false;
    this.lastSplash = 0;
  }

  async set(on) {
    this.on = on;
    if (on && !this.ctx) this.#build();
    if (!this.ctx) return;
    if (on) await this.ctx.resume();
    this.master.gain.setTargetAtTime(on ? 0.8 : 0, this.ctx.currentTime, 0.12);
  }

  #build() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    const limiter = ctx.createDynamicsCompressor();
    this.master.connect(limiter).connect(ctx.destination);

    const length = ctx.sampleRate * 3;
    this.noise = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;

    const loop = (type, frequency, q, gain) => {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = frequency;
      filter.Q.value = q;
      const out = ctx.createGain();
      out.gain.value = gain;
      src.connect(filter).connect(out).connect(this.master);
      src.start(0, rand(0, 2));
      return { filter, out };
    };
    this.deep = loop('lowpass', 180, 0.6, 0.22);
    this.slosh = loop('bandpass', 420, 0.7, 0);
    this.wind = loop('bandpass', 620, 3.5, 0);
  }

  update(energy, freeze, time) {
    if (!this.on || !this.ctx) return;
    const now = this.ctx.currentTime;
    const live = Math.min(1, energy * 0.45) * (1 - freeze);
    this.slosh.out.gain.setTargetAtTime(live * 0.4, now, 0.09);
    this.slosh.filter.frequency.setTargetAtTime(320 + live * 900, now, 0.12);
    this.deep.out.gain.setTargetAtTime(0.22 * (1 - freeze * 0.7), now, 0.4);
    this.wind.out.gain.setTargetAtTime(freeze * (0.05 + 0.035 * Math.sin(time * 0.7)), now, 0.4);
    this.wind.filter.frequency.setTargetAtTime(560 + 220 * Math.sin(time * 0.43), now, 0.5);
  }

  #hiss(type, frequency, q, gain, decay, delay = 0) {
    const { ctx } = this;
    const at = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(frequency, at);
    filter.frequency.exponentialRampToValueAtTime(frequency * 0.4, at + decay);
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, at);
    out.gain.exponentialRampToValueAtTime(gain, at + 0.006);
    out.gain.exponentialRampToValueAtTime(0.0001, at + decay);
    src.connect(filter).connect(out).connect(this.master);
    src.start(at, rand(0, 2), decay + 0.05);
  }

  #tone(from, to, gain, decay, type = 'sine', delay = 0) {
    const { ctx } = this;
    const at = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + decay);
    const out = ctx.createGain();
    out.gain.setValueAtTime(gain, at);
    out.gain.exponentialRampToValueAtTime(0.0001, at + decay);
    osc.connect(out).connect(this.master);
    osc.start(at);
    osc.stop(at + decay + 0.02);
  }

  splash(power) {
    if (!this.on || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastSplash < 0.09) return;
    this.lastSplash = now;
    const k = Math.min(1, power / 7);
    this.#hiss('bandpass', 900 + rand(0, 500), 0.8, 0.12 + k * 0.4, 0.3 + k * 0.5);
    this.#tone(150, 55, 0.12 + k * 0.25, 0.22);
  }

  bubble() {
    if (!this.on || !this.ctx) return;
    const f = rand(380, 900);
    this.#tone(f, f * 1.9, 0.05, 0.07);
  }

  crack(power = 1) {
    if (!this.on || !this.ctx) return;
    for (let i = 0; i < 5; i++) this.#hiss('highpass', rand(1800, 4200), 1.2, 0.35 * power * rand(0.3, 1), 0.05, i * rand(0.008, 0.045));
    this.#tone(1900, 240, 0.13 * power, 0.14, 'triangle');
  }

  shatter() {
    if (!this.on || !this.ctx) return;
    this.crack(1.3);
    for (let i = 0; i < 16; i++) this.#tone(rand(1500, 5200), rand(1200, 4000), 0.05, rand(0.1, 0.4), 'sine', rand(0, 0.5));
    this.#hiss('bandpass', 1300, 0.6, 0.5, 0.9, 0.05);
  }

  dispose() {
    this.ctx?.close();
    this.ctx = null;
    this.on = false;
  }
}
