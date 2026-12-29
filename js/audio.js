// Tiny procedural audio engine: every sound effect and the synth pulse soundtrack
// are generated with the Web Audio API (zero audio assets).
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.sfx = null;
    this.musicGain = null;
    this.noiseBuf = null;
    this.volume = 0.7;
    this.muted = false;
    this.musicTimer = null;
    this.step = 0;
    this.nextTime = 0;
    this.musicOn = false;
  }

  init() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume;
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -16; comp.knee.value = 18; comp.ratio.value = 6; comp.attack.value = 0.004; comp.release.value = 0.18;
      this.master.connect(comp); comp.connect(this.ctx.destination);
      this.sfx = this.ctx.createGain(); this.sfx.gain.value = 0.85; this.sfx.connect(this.master);
      this.musicGain = this.ctx.createGain(); this.musicGain.gain.value = 0.22; this.musicGain.connect(this.master);
      const len = this.ctx.sampleRate * 1.2;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    } catch { this.ctx = null; }
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.03);
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.03);
  }

  get t() { return this.ctx ? this.ctx.currentTime : 0; }

  tone(freq, dur, { type = 'sine', gain = 0.2, to = null, delay = 0, attack = 0.005, curve = 'exp', dest = null } = {}) {
    if (!this.ctx || this.ctx.state === 'suspended') { this.ctx?.resume?.(); }
    if (!this.ctx) return;
    const t0 = this.t + delay;
    const o = this.ctx.createOscillator(); const g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (to) {
      if (curve === 'exp') o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
      else o.frequency.linearRampToValueAtTime(Math.max(20, to), t0 + dur);
    }
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + Math.min(attack, dur * 0.5));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(dest || this.sfx);
    o.start(t0); o.stop(t0 + dur + 0.03);
  }

  noise(dur, { gain = 0.2, freq = 1200, to = null, q = 0.8, type = 'lowpass', delay = 0, attack = 0.004, dest = null } = {}) {
    if (!this.ctx || !this.noiseBuf) return;
    const t0 = this.t + delay;
    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freq, t0);
    if (to) f.frequency.exponentialRampToValueAtTime(Math.max(30, to), t0 + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(gain, t0 + Math.min(attack, dur * 0.5));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(dest || this.sfx);
    src.start(t0, Math.random() * 0.4); src.stop(t0 + dur + 0.03);
  }

  // ---------- SFX ----------
  ui() { this.tone(520, 0.07, { type: 'triangle', gain: 0.09, to: 760 }); this.tone(1040, 0.05, { gain: 0.035, delay: 0.03 }); }
  uiBack() { this.tone(480, 0.08, { type: 'triangle', gain: 0.08, to: 300 }); }
  shoot(kind = 'player', boosted = false) {
    if (kind === 'player') {
      this.noise(0.085, { gain: 0.27, freq: boosted ? 2600 : 1900, to: 380, q: 0.9 });
      this.tone(boosted ? 210 : 160, 0.11, { type: 'square', gain: 0.1, to: 52 });
      this.tone(boosted ? 980 : 780, 0.055, { type: 'triangle', gain: 0.075, to: 220 });
      if (boosted) this.tone(1500, 0.12, { type: 'sawtooth', gain: 0.035, to: 400 });
    } else {
      this.noise(0.07, { gain: 0.11, freq: 1300, to: 320, q: 0.8 });
      this.tone(140, 0.085, { type: 'square', gain: 0.045, to: 48 });
    }
  }
  hit(head = false) {
    this.tone(head ? 1560 : 1080, 0.06, { type: 'triangle', gain: head ? 0.15 : 0.105, to: head ? 1900 : 820 });
    this.tone(head ? 2340 : 1620, 0.045, { gain: 0.055, delay: 0.015 });
    if (head) this.noise(0.05, { gain: 0.07, freq: 5200, type: 'highpass' });
  }
  shieldHit() { this.tone(420, 0.09, { type: 'sine', gain: 0.08, to: 760 }); this.noise(0.05, { gain: 0.06, freq: 3200, type: 'bandpass', q: 4 }); }
  hurt() { this.noise(0.12, { gain: 0.22, freq: 520, to: 160 }); this.tone(96, 0.16, { type: 'sawtooth', gain: 0.12, to: 42 }); }
  kill() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tone(f, 0.24, { type: 'triangle', gain: 0.12, delay: i * 0.055 }));
    this.noise(0.35, { gain: 0.22, freq: 900, to: 110 });
    this.tone(70, 0.4, { type: 'sawtooth', gain: 0.13, to: 34 });
  }
  death() { [392, 311, 233, 155].forEach((f, i) => this.tone(f, 0.32, { type: 'sawtooth', gain: 0.07, delay: i * 0.1 })); }
  dash() { this.noise(0.26, { gain: 0.22, freq: 500, to: 3200, type: 'bandpass', q: 1.4 }); this.tone(220, 0.2, { type: 'sine', gain: 0.08, to: 640 }); }
  jump() { this.tone(240, 0.14, { type: 'sine', gain: 0.07, to: 470 }); }
  reloadStart() { this.noise(0.08, { gain: 0.1, freq: 2200, type: 'bandpass', q: 3 }); this.tone(300, 0.06, { type: 'square', gain: 0.05, to: 180 }); }
  reloadEnd() { this.tone(620, 0.07, { type: 'square', gain: 0.055, to: 300 }); this.noise(0.07, { gain: 0.09, freq: 2600, type: 'bandpass', q: 3, delay: 0.03 }); }
  grenadeThrow() { this.noise(0.22, { gain: 0.12, freq: 420, to: 1500, type: 'bandpass', q: 2 }); this.tone(190, 0.2, { type: 'triangle', gain: 0.08, to: 390 }); }
  explode() {
    this.noise(0.9, { gain: 0.48, freq: 1600, to: 70, q: 0.7 });
    this.tone(108, 0.7, { type: 'sine', gain: 0.42, to: 28 });
    this.tone(180, 0.3, { type: 'sawtooth', gain: 0.14, to: 40 });
    this.noise(0.25, { gain: 0.16, freq: 4200, type: 'highpass', delay: 0.01 });
  }
  pickup() { [660, 880, 1320].forEach((f, i) => this.tone(f, 0.16, { type: 'sine', gain: 0.1, delay: i * 0.06 })); }
  superReady() { [440, 554, 659, 880].forEach((f, i) => this.tone(f, 0.3, { type: 'triangle', gain: 0.1, delay: i * 0.075 })); this.noise(0.4, { gain: 0.06, freq: 3600, to: 1200, type: 'bandpass', q: 2 }); }
  overdrive() {
    this.tone(90, 0.9, { type: 'sawtooth', gain: 0.2, to: 360 });
    this.tone(360, 0.55, { type: 'square', gain: 0.07, to: 720, delay: 0.1 });
    this.noise(0.7, { gain: 0.26, freq: 300, to: 4800, type: 'bandpass', q: 1.2 });
  }
  respawn() { this.tone(220, 0.45, { type: 'sine', gain: 0.08, to: 660 }); [440, 660, 880].forEach((f, i) => this.tone(f, 0.22, { type: 'triangle', gain: 0.065, delay: 0.15 + i * 0.07 })); }
  tick(urgent = false) { this.tone(urgent ? 880 : 620, 0.055, { type: 'square', gain: urgent ? 0.06 : 0.035 }); }
  announce(kind = 'info') {
    if (kind === 'danger') { this.tone(190, 0.3, { type: 'sawtooth', gain: 0.09, to: 150 }); this.tone(190, 0.3, { type: 'sawtooth', gain: 0.07, to: 150, delay: 0.17 }); }
    else { this.tone(523, 0.22, { type: 'triangle', gain: 0.075, to: 784 }); this.tone(1046, 0.18, { type: 'sine', gain: 0.045, delay: 0.05 }); }
  }
  victory() { [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.6, { type: 'triangle', gain: 0.12, delay: i * 0.11 })); }
  defeat() { [392, 349, 294, 220, 165].forEach((f, i) => this.tone(f, 0.6, { type: 'sawtooth', gain: 0.075, delay: i * 0.13 })); }

  // ---------- Soundtrack: a brooding 16-step synth pulse ----------
  startMusic() {
    if (!this.ctx || this.musicOn) return;
    this.musicOn = true; this.step = 0; this.nextTime = this.ctx.currentTime + 0.12;
    const bass = [55, 55, 65.41, 55, 43.65, 43.65, 49, 55];
    const arp = [220, 0, 261.63, 329.63, 0, 293.66, 261.63, 0, 196, 0, 246.94, 329.63, 0, 392, 329.63, 0];
    this.musicTimer = setInterval(() => {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const stepDur = 0.155;
      while (this.nextTime < this.ctx.currentTime + 0.35) {
        const s = this.step % 16;
        const t0 = this.nextTime - this.ctx.currentTime;
        if (s % 2 === 0) this.tone(bass[(this.step >> 1) % bass.length], 0.24, { type: 'sawtooth', gain: 0.16, delay: t0, dest: this.musicGain });
        if (s % 4 === 2) this.noise(0.05, { gain: 0.055, freq: 6500, type: 'highpass', delay: t0, dest: this.musicGain });
        if (arp[s]) this.tone(arp[s], 0.19, { type: 'triangle', gain: 0.065, delay: t0, dest: this.musicGain });
        if (s === 0 || s === 8 || s === 10) this.noise(0.14, { gain: 0.1, freq: 180, to: 50, delay: t0, dest: this.musicGain });
        this.step++; this.nextTime += stepDur;
      }
    }, 120);
  }
  stopMusic() {
    this.musicOn = false;
    if (this.musicTimer) { clearInterval(this.musicTimer); this.musicTimer = null; }
  }
}
