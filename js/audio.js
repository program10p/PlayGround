// Procedural audio engine: every sound effect, the dynamic synth soundtrack and the
// arena ambience bed are generated with the Web Audio API (zero audio assets).
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.sfx = null;
    this.musicGain = null;
    this.ambienceGain = null;
    this.noiseBuf = null;
    this.volume = 0.7;
    this.muted = false;
    this.musicTimer = null;
    this.step = 0;
    this.nextTime = 0;
    this.musicOn = false;
    this.ambienceOn = false;
    this.ambience = null;
    this.scene = 'menu';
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
      this.musicGain = this.ctx.createGain(); this.musicGain.gain.value = 0.0001; this.musicGain.connect(this.master);
      this.ambienceGain = this.ctx.createGain(); this.ambienceGain.gain.value = 0.0001; this.ambienceGain.connect(this.master);
      const len = this.ctx.sampleRate * 1.6;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this._applySceneLevels(true);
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

  setScene(scene) {
    this.scene = scene || 'menu';
    if (this.ctx) this._applySceneLevels(false);
  }

  _applySceneLevels(immediate = false) {
    if (!this.ctx) return;
    const levels = {
      menu: { m: 0.2, a: 0.2 },
      match: { m: 0.25, a: 0.14 },
      paused: { m: 0.06, a: 0.07 },
      gameover: { m: 0.16, a: 0.12 },
    };
    const lv = levels[this.scene] || levels.menu;
    const now = this.ctx.currentTime;
    const set = (node, v) => {
      if (!node) return;
      if (immediate) node.gain.value = v;
      else node.gain.setTargetAtTime(v, now, 0.35);
    };
    set(this.musicGain, lv.m);
    set(this.ambienceGain, lv.a);
  }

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
  uiHover() { this.tone(900, 0.025, { type: 'sine', gain: 0.018 }); }
  aimOn() { this.tone(540, 0.09, { type: 'sine', gain: 0.05, to: 820 }); this.noise(0.07, { gain: 0.035, freq: 3200, type: 'bandpass', q: 2 }); }
  aimOff() { this.tone(780, 0.08, { type: 'sine', gain: 0.04, to: 460 }); }
  aimLock() { this.tone(1480, 0.05, { type: 'square', gain: 0.032 }); this.tone(1976, 0.07, { type: 'sine', gain: 0.03, delay: 0.04 }); }
  core() { this.tone(1174.7, 0.1, { type: 'triangle', gain: 0.07 }); this.tone(1568, 0.14, { type: 'sine', gain: 0.05, delay: 0.05 }); }
  upgrade() {
    [392, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tone(f, 0.28, { type: 'triangle', gain: 0.11, delay: i * 0.065 }));
    this.noise(0.35, { gain: 0.07, freq: 2800, to: 900, type: 'bandpass', q: 1.4 });
    this.tone(130.81, 0.42, { type: 'sawtooth', gain: 0.055, to: 196 });
  }
  deny() { this.tone(220, 0.09, { type: 'square', gain: 0.06, to: 160 }); this.tone(160, 0.12, { type: 'square', gain: 0.05, to: 120, delay: 0.08 }); }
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

  // ---------- Background ambience bed ----------
  startAmbience() {
    if (!this.ctx) this.init();
    if (!this.ctx || this.ambienceOn) return;
    const ctx = this.ctx;
    this.ambienceOn = true;
    try {
      // Wind: looping noise through a slowly breathing lowpass.
      const wind = ctx.createBufferSource(); wind.buffer = this.noiseBuf; wind.loop = true;
      const wf = ctx.createBiquadFilter(); wf.type = 'lowpass'; wf.frequency.value = 420; wf.Q.value = 0.6;
      const wg = ctx.createGain(); wg.gain.value = 0.5;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
      const lfoF = ctx.createGain(); lfoF.gain.value = 190;
      lfo.connect(lfoF); lfoF.connect(wf.frequency);
      const lfo2 = ctx.createOscillator(); lfo2.frequency.value = 0.11;
      const lfo2G = ctx.createGain(); lfo2G.gain.value = 0.14;
      lfo2.connect(lfo2G); lfo2G.connect(wg.gain);
      wind.connect(wf); wf.connect(wg); wg.connect(this.ambienceGain);
      wind.start(0, Math.random() * 0.8); lfo.start(); lfo2.start();

      // Airy high shimmer.
      const air = ctx.createBufferSource(); air.buffer = this.noiseBuf; air.loop = true;
      const af = ctx.createBiquadFilter(); af.type = 'highpass'; af.frequency.value = 3800; af.Q.value = 0.4;
      const ag = ctx.createGain(); ag.gain.value = 0.04;
      air.connect(af); af.connect(ag); ag.connect(this.ambienceGain);
      air.start(0, 0.6);

      // Low reactor hum.
      const humG = ctx.createGain(); humG.gain.value = 0.2;
      const humF = ctx.createBiquadFilter(); humF.type = 'lowpass'; humF.frequency.value = 170;
      const h1 = ctx.createOscillator(); h1.type = 'sawtooth'; h1.frequency.value = 55;
      const h2 = ctx.createOscillator(); h2.type = 'sine'; h2.frequency.value = 82.4;
      const h2g = ctx.createGain(); h2g.gain.value = 0.35;
      h1.connect(humF); h2.connect(h2g); h2g.connect(humF); humF.connect(humG); humG.connect(this.ambienceGain);
      h1.start(); h2.start();
      const hl = ctx.createOscillator(); hl.frequency.value = 0.045;
      const hlg = ctx.createGain(); hlg.gain.value = 14;
      hl.connect(hlg); hlg.connect(humF.frequency); hl.start();

      this.ambience = { wind, air, h1, h2, lfo, lfo2, hl };
      this._applySceneLevels(false);
    } catch { this.ambienceOn = false; }
  }

  // ---------- Dynamic soundtrack ----------
  _pad(freqs, dur, gain, delay = 0, dest = null) {
    if (!this.ctx) return;
    const t0 = this.t + delay;
    const g = this.ctx.createGain();
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(520, t0);
    f.frequency.linearRampToValueAtTime(1450, t0 + dur * 0.45);
    f.frequency.linearRampToValueAtTime(620, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + dur * 0.22);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    f.connect(g); g.connect(dest || this.musicGain);
    for (let i = 0; i < freqs.length; i++) {
      const o = this.ctx.createOscillator();
      o.type = i % 2 ? 'triangle' : 'sawtooth';
      o.frequency.value = freqs[i];
      o.detune.value = (i - 1.5) * 6;
      o.connect(f); o.start(t0); o.stop(t0 + dur + 0.06);
    }
  }

  _playStep(step, t0, stepDur) {
    const scene = this.scene;
    const dest = this.musicGain;
    const s = step % 16;
    const bar = Math.floor(step / 16) % 4;
    const CHORDS = [
      { root: 73.42, chord: [146.83, 174.61, 220.0, 293.66] },   // Dm
      { root: 58.27, chord: [116.54, 146.83, 174.61, 233.08] },  // Bb
      { root: 87.31, chord: [174.61, 220.0, 261.63, 349.23] },   // F
      { root: 65.41, chord: [130.81, 164.81, 196.0, 261.63] },   // C
    ];
    const ch = CHORDS[bar];

    if (scene === 'menu' || scene === 'paused' || scene === 'gameover') {
      if (s === 0) this._pad(ch.chord, stepDur * 16.2, scene === 'paused' ? 0.04 : 0.06, t0, dest);
      if (scene === 'paused') return;
      const calm = scene === 'gameover';
      if (s % 2 === 0) this.tone(ch.root, stepDur * 2.8, { type: 'sawtooth', gain: calm ? 0.085 : 0.11, delay: t0, dest });
      if (s === 0) this.noise(0.32, { gain: 0.055, freq: 140, to: 48, delay: t0, dest });
      const arpPat = [0, 2, 1, 3, 2, 0, 3, 1];
      if (s % 2 === 1 || (scene === 'menu' && s % 4 === 2)) {
        const freq = ch.chord[arpPat[(s >> 1) % 8]] * 2;
        this.tone(freq, stepDur * 2.2, { type: 'triangle', gain: calm ? 0.05 : 0.062, delay: t0, dest });
        if (scene === 'menu' && s % 8 === 3) this.tone(freq * 2, stepDur * 1.4, { type: 'sine', gain: 0.022, delay: t0 + 0.03, dest });
      }
      if (scene === 'gameover' && s === 8) this._pad(ch.chord.map(f => f * 2), stepDur * 8, 0.03, t0, dest);
      return;
    }

    // Match: driving synth pulse.
    if (s === 0) this._pad(ch.chord, stepDur * 16.2, 0.04, t0, dest);
    if (s % 2 === 0) {
      const oct = (s === 6 || s === 14) ? 2 : 1;
      this.tone(ch.root * oct, stepDur * 1.55, { type: 'sawtooth', gain: 0.14, delay: t0, dest });
      this.tone(ch.root * oct, stepDur * 1.2, { type: 'square', gain: 0.042, to: ch.root * oct * 0.5, delay: t0, dest });
    }
    if (s === 0 || s === 3 || s === 8 || s === 11) {
      this.tone(124, 0.14, { type: 'sine', gain: 0.25, to: 42, delay: t0, dest });
      this.noise(0.05, { gain: 0.055, freq: 180, to: 60, delay: t0, dest });
    }
    if (s === 4 || s === 12) this.noise(0.13, { gain: 0.1, freq: 1900, type: 'bandpass', q: 0.9, delay: t0, dest });
    if (s % 2 === 1) this.noise(0.035, { gain: s % 4 === 3 ? 0.048 : 0.03, freq: 7200, type: 'highpass', delay: t0, dest });
    const pat = [0, 1, 2, 1, 3, 2, 1, 0, 0, 2, 1, 3, 2, 1, 3, 2];
    if (s % 2 === 0 || s === 7 || s === 15) {
      const f = ch.chord[pat[s]] * 2;
      this.tone(f, stepDur * 1.8, { type: 'triangle', gain: 0.058, delay: t0, dest });
      this.tone(f * 2, stepDur * 1.1, { type: 'sine', gain: 0.02, delay: t0 + 0.012, dest });
    }
    if (s === 14 && bar === 3) this.tone(ch.chord[3] * 4, stepDur * 3, { type: 'sawtooth', gain: 0.026, delay: t0, dest });
  }

  _schedule() {
    if (!this.ctx || this.ctx.state !== 'running' || !this.musicOn) return;
    // If the context was suspended for a while, resume cleanly instead of bursting missed steps.
    if (this.nextTime < this.ctx.currentTime - 0.25) this.nextTime = this.ctx.currentTime + 0.03;
    const stepDur = this.scene === 'match' ? 0.145 : this.scene === 'paused' ? 0.24 : this.scene === 'gameover' ? 0.21 : 0.185;
    let guard = 0;
    while (this.nextTime < this.ctx.currentTime + 0.42 && guard++ < 10) {
      const t0 = Math.max(0, this.nextTime - this.ctx.currentTime);
      this._playStep(this.step, t0, stepDur);
      this.step++;
      this.nextTime += stepDur;
    }
  }

  startMusic(scene) {
    if (scene) this.scene = scene;
    if (!this.ctx) this.init();
    this.startAmbience();
    if (!this.ctx || this.musicOn) { if (this.ctx) this._applySceneLevels(false); return; }
    this.musicOn = true;
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.14;
    this._applySceneLevels(true);
    this.musicTimer = setInterval(() => this._schedule(), 120);
  }

  stopMusic() {
    this.musicOn = false;
    if (this.musicTimer) { clearInterval(this.musicTimer); this.musicTimer = null; }
  }
}
