// Procedural Web Audio API: oppressive midnight rain & wind + wet footsteps + soaring jump foley
// + katana metallic draw/sheathe, razor slashes, steel clashes, thunder Perfect Parry, dash & awakening.
// Zero external audio assets.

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
    this.master.gain.value = this.enabled ? 0.60 : 0.0;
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

    // Oppressive low midnight wind drone
    const wind = this.ctx.createBufferSource();
    wind.buffer = this.noiseBuf; wind.loop = true;
    const wbp = this.ctx.createBiquadFilter();
    wbp.type = 'bandpass'; wbp.frequency.value = 210; wbp.Q.value = 1.05;
    const wg = this.ctx.createGain(); wg.gain.value = 0.25;
    wind.connect(wbp); wbp.connect(wg); wg.connect(this.master); wind.start();

    // Cold steady rain patter
    const rain = this.ctx.createBufferSource();
    rain.buffer = this.noiseBuf; rain.loop = true;
    const rhp = this.ctx.createBiquadFilter();
    rhp.type = 'highpass'; rhp.frequency.value = 1750;
    const rg = this.ctx.createGain(); rg.gain.value = 0.12;
    rain.connect(rhp); rhp.connect(rg); rg.connect(this.master); rain.start();

    // Subtle ominous Mugen sub-rumble
    const sub = this.ctx.createOscillator();
    sub.type = 'sine'; sub.frequency.value = 44;
    const sg = this.ctx.createGain(); sg.gain.value = 0.04;
    sub.connect(sg); sg.connect(this.master); sub.start();
  }

  toggle() {
    this.enabled = !this.enabled;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.enabled ? 0.60 : 0.0, this.ctx.currentTime, 0.05);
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
    g.gain.setValueAtTime(sprint ? 0.34 : 0.20, now);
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
    g.gain.setValueAtTime(isDouble ? 0.38 : 0.28, now);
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
    g.gain.setValueAtTime(0.32 * strength, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    osc.connect(g); g.connect(this.master);
    osc.start(now); osc.stop(now + 0.18);
    this.playStep(true);
  }

  playDraw(isDrawing = true) {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    if (isDrawing) {
      // Metallic resonant steel "SHING!"
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1800, now);
      bp.frequency.exponentialRampToValueAtTime(6200, now + 0.22);
      bp.Q.value = 4.5;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.30, now + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      src.connect(bp); bp.connect(g); g.connect(this.master);
      src.start(now, Math.random(), 0.30);

      for (const f of [2680, 4120]) {
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f * 0.88, now);
        osc.frequency.exponentialRampToValueAtTime(f, now + 0.16);
        const og = this.ctx.createGain();
        og.gain.setValueAtTime(0.065, now);
        og.gain.exponentialRampToValueAtTime(0.0008, now + 0.32);
        osc.connect(og); og.connect(this.master);
        osc.start(now); osc.stop(now + 0.34);
      }
    } else {
      // Crisp lacquered scabbard click "CLACK"
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(920, now);
      osc.frequency.exponentialRampToValueAtTime(240, now + 0.06);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.32, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.connect(g); g.connect(this.master);
      osc.start(now); osc.stop(now + 0.09);

      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.setValueAtTime(3400, now);
      bp.frequency.exponentialRampToValueAtTime(1400, now + 0.14);
      bp.Q.value = 3.0;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.18, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      src.connect(bp); bp.connect(ng); ng.connect(this.master);
      src.start(now, Math.random(), 0.18);
    }
  }

  playSlash(comboStep = 1, heavy = false) {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const dur = heavy ? 0.24 : 0.15;
    const pitch = 1.0 + (comboStep % 4) * 0.12;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime((heavy ? 1850 : 2400) * pitch, now);
    bp.frequency.exponentialRampToValueAtTime(heavy ? 380 : 620, now + dur);
    bp.Q.value = heavy ? 1.8 : 2.6;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(heavy ? 0.48 : 0.34, now + 0.025);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(bp); bp.connect(g); g.connect(this.master);
    src.start(now, Math.random(), dur + 0.02);

    // Subtle razor steel whistle
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime((heavy ? 2400 : 3200) * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(heavy ? 900 : 1400, now + dur * 0.85);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(heavy ? 0.06 : 0.035, now);
    og.gain.exponentialRampToValueAtTime(0.0005, now + dur);
    osc.connect(og); og.connect(this.master);
    osc.start(now); osc.stop(now + dur + 0.02);
  }

  playClash(isPerfectParry = false) {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const partials = isPerfectParry ? [1380, 2320, 3740, 5180] : [1180, 2140, 3360];
    const ringDur = isPerfectParry ? 0.62 : 0.32;
    for (let i = 0; i < partials.length; i++) {
      const osc = this.ctx.createOscillator();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(partials[i] * (0.98 + Math.random() * 0.04), now);
      osc.frequency.exponentialRampToValueAtTime(partials[i] * 0.94, now + ringDur);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime((isPerfectParry ? 0.14 : 0.09) / (i * 0.45 + 1), now);
      g.gain.exponentialRampToValueAtTime(0.0006, now + ringDur);
      osc.connect(g); g.connect(this.master);
      osc.start(now); osc.stop(now + ringDur + 0.02);
    }

    // Metallic spark burst
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 3200;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(isPerfectParry ? 0.44 : 0.24, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    src.connect(hp); hp.connect(ng); ng.connect(this.master);
    src.start(now, Math.random(), 0.15);

    if (isPerfectParry) {
      // Anime thunder sub-drop!
      const sub = this.ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(160, now);
      sub.frequency.exponentialRampToValueAtTime(34, now + 0.34);
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.55, now);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      sub.connect(sg); sg.connect(this.master);
      sub.start(now); sub.stop(now + 0.38);
    }
  }

  playBlock() {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(760, now);
    osc.frequency.exponentialRampToValueAtTime(190, now + 0.09);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(g); g.connect(this.master);
    osc.start(now); osc.stop(now + 0.12);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 2800; bp.Q.value = 2.0;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.18, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    src.connect(bp); bp.connect(ng); ng.connect(this.master);
    src.start(now, Math.random(), 0.09);
  }

  playHit(heavy = false) {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(heavy ? 140 : 120, now);
    sub.frequency.exponentialRampToValueAtTime(36, now + (heavy ? 0.22 : 0.12));
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(heavy ? 0.50 : 0.34, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.24 : 0.14));
    sub.connect(sg); sg.connect(this.master);
    sub.start(now); sub.stop(now + 0.26);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(heavy ? 1600 : 2100, now);
    bp.frequency.exponentialRampToValueAtTime(420, now + 0.12);
    bp.Q.value = 1.4;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(heavy ? 0.42 : 0.28, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    src.connect(bp); bp.connect(ng); ng.connect(this.master);
    src.start(now, Math.random(), 0.14);
  }

  playDash() {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(4200, now);
    bp.frequency.exponentialRampToValueAtTime(460, now + 0.16);
    bp.Q.value = 2.0;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.36, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    src.connect(bp); bp.connect(ng); ng.connect(this.master);
    src.start(now, Math.random(), 0.19);

    const zap = this.ctx.createOscillator();
    zap.type = 'sawtooth';
    zap.frequency.setValueAtTime(1100, now);
    zap.frequency.exponentialRampToValueAtTime(180, now + 0.09);
    const zg = this.ctx.createGain();
    zg.gain.setValueAtTime(0.08, now);
    zg.gain.exponentialRampToValueAtTime(0.001, now + 0.10);
    zap.connect(zg); zg.connect(this.master);
    zap.start(now); zap.stop(now + 0.11);
  }

  playAwaken() {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    // Thunderclap burst
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(3400, now);
    lp.frequency.exponentialRampToValueAtTime(140, now + 0.95);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.55, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 1.0);
    src.connect(lp); lp.connect(ng); ng.connect(this.master);
    src.start(now, 0, 1.02);

    // Rising golden-electric power chord
    for (const f of [110, 165, 220, 330]) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f * 0.72, now);
      osc.frequency.exponentialRampToValueAtTime(f, now + 0.45);
      const flt = this.ctx.createBiquadFilter();
      flt.type = 'lowpass'; flt.frequency.value = 1200;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.06, now + 0.12);
      g.gain.exponentialRampToValueAtTime(0.0006, now + 1.05);
      osc.connect(flt); flt.connect(g); g.connect(this.master);
      osc.start(now); osc.stop(now + 1.1);
    }
  }
}
