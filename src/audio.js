// Procedural Web Audio API soundscape for the dark misty forest game.
// Zero external audio assets; initialized lazily on first user gesture.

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
    this.master.gain.value = this.enabled ? 0.55 : 0.0;
    this.master.connect(this.ctx.destination);

    // 2s pink-ish noise buffer reused for wind, footsteps, jumps, slash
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

    // Continuous forest breeze bed
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 340;
    bp.Q.value = 0.7;
    const g = this.ctx.createGain();
    g.gain.value = 0.22;
    src.connect(bp); bp.connect(g); g.connect(this.master);
    src.start();
  }

  toggle() {
    this.enabled = !this.enabled;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.enabled ? 0.55 : 0.0, this.ctx.currentTime, 0.05);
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
    lp.frequency.setValueAtTime(sprint ? 520 : 380, now);
    lp.frequency.exponentialRampToValueAtTime(110, now + 0.09);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(sprint ? 0.34 : 0.20, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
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
    bp.frequency.setValueAtTime(isDouble ? 420 : 240, now);
    bp.frequency.exponentialRampToValueAtTime(isDouble ? 1300 : 720, now + 0.18);
    bp.Q.value = 1.4;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(isDouble ? 0.38 : 0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    src.connect(bp); bp.connect(g); g.connect(this.master);
    src.start(now, Math.random(), 0.24);
  }

  playLand(strength = 0.7) {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.14);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.32 * strength, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g); g.connect(this.master);
    osc.start(now); osc.stop(now + 0.17);
    this.playStep(true);
  }

  playSlash() {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2400, now);
    bp.frequency.exponentialRampToValueAtTime(480, now + 0.20);
    bp.Q.value = 2.6;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.42, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    src.connect(bp); bp.connect(g); g.connect(this.master);
    src.start(now, Math.random(), 0.24);
  }
}
