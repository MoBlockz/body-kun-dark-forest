// Procedural Web Audio API midnight rain + low wind + wet footsteps + soaring jump foley.
// Zero external audio assets; unarmed (no sword).

export class ForestAudio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.master = null;
    this.noiseBuf = null;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.enabled ? 0.58 : 0.0;
    this.master.connect(this.ctx.destination);

    const len = this.ctx.sampleRate * 2;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + w * 0.029;
      b1 = 0.985 * b1 + w * 0.032;
      b2 = 0.950 * b2 + w * 0.048;
      data[i] = (b0 + b1 + b2 + w * 0.08) * 0.55;
    }

    // Deep midnight wind
    const wind = this.ctx.createBufferSource();
    wind.buffer = this.noiseBuf; wind.loop = true;
    const wbp = this.ctx.createBiquadFilter();
    wbp.type = 'bandpass'; wbp.frequency.value = 260; wbp.Q.value = 0.85;
    const wg = this.ctx.createGain(); wg.gain.value = 0.24;
    wind.connect(wbp); wbp.connect(wg); wg.connect(this.master); wind.start();

    // Gentle steady midnight rain patter
    const rain = this.ctx.createBufferSource();
    rain.buffer = this.noiseBuf; rain.loop = true;
    const rhp = this.ctx.createBiquadFilter();
    rhp.type = 'highpass'; rhp.frequency.value = 1600;
    const rg = this.ctx.createGain(); rg.gain.value = 0.14;
    rain.connect(rhp); rhp.connect(rg); rg.connect(this.master); rain.start();
  }

  toggle() {
    this.enabled = !this.enabled;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.enabled ? 0.58 : 0.0, this.ctx.currentTime, 0.05);
    }
    return this.enabled;
  }

  playStep(sprint = false) {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(sprint ? 680 : 460, now);
    lp.frequency.exponentialRampToValueAtTime(120, now + 0.09);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(sprint ? 0.36 : 0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    src.connect(lp); lp.connect(g); g.connect(this.master);
    src.start(now, Math.random() * 1.2, 0.13);
  }

  playJump(isDouble = false) {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(isDouble ? 460 : 250, now);
    bp.frequency.exponentialRampToValueAtTime(isDouble ? 1450 : 760, now + 0.20);
    bp.Q.value = 1.4;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(isDouble ? 0.40 : 0.30, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    src.connect(bp); bp.connect(g); g.connect(this.master);
    src.start(now, Math.random(), 0.25);
  }

  playLand(strength = 0.7) {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.15);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.34 * strength, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    osc.connect(g); g.connect(this.master);
    osc.start(now); osc.stop(now + 0.18);
    this.playStep(true);
  }
}
