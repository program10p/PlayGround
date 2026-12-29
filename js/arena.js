// Procedural arena, sky and set dressing. Everything is generated in-browser:
// no external artwork, models or network requests are required at runtime.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const TAU = Math.PI * 2;
const CYAN = 0x22e6ff;
const MAGENTA = 0xff2e7a;
const AMBER = 0xffb238;

function canvas2d(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function rbox(w, h, d, r = 0.08, seg = 2) {
  return new RoundedBoxGeometry(w, h, d, seg, Math.min(r, Math.min(w, h, d) * 0.48));
}

function add(parent, geo, mat, x = 0, y = 0, z = 0, opt = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (opt.rx) m.rotation.x = opt.rx;
  if (opt.ry) m.rotation.y = opt.ry;
  if (opt.rz) m.rotation.z = opt.rz;
  if (opt.scale) m.scale.setScalar(opt.scale);
  m.castShadow = opt.cast !== false;
  m.receiveShadow = opt.receive !== false;
  parent.add(m);
  return m;
}

function hexCss(n, a = 1) {
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

export function makeGlowTexture() {
  const [c, x] = canvas2d(128, 128);
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.18, 'rgba(255,255,255,0.92)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.38)');
  g.addColorStop(0.72, 'rgba(255,255,255,0.09)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* ------------------------------------------------------------------ */
/*  Textures                                                           */
/* ------------------------------------------------------------------ */

function makeSkyTexture() {
  const W = 2048, H = 1024;
  const [c, x] = canvas2d(W, H);
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#02030c');
  g.addColorStop(0.34, '#080b27');
  g.addColorStop(0.52, '#151040');
  g.addColorStop(0.66, '#25124a');
  g.addColorStop(0.82, '#0c1334');
  g.addColorStop(1, '#030611');
  x.fillStyle = g; x.fillRect(0, 0, W, H);

  // Soft nebula clouds. Duplicated across the seam so the sky dome wraps cleanly.
  const clouds = [
    [330, 420, 420, 190, 'rgba(64,90,255,0.36)'],
    [720, 520, 500, 190, 'rgba(255,46,122,0.25)'],
    [1080, 360, 460, 210, 'rgba(81,43,190,0.34)'],
    [1500, 520, 440, 170, 'rgba(34,230,255,0.20)'],
    [1860, 370, 380, 180, 'rgba(255,134,64,0.16)'],
    [990, 680, 620, 150, 'rgba(253,80,175,0.16)'],
    [200, 620, 400, 140, 'rgba(36,208,255,0.14)'],
  ];
  x.globalCompositeOperation = 'screen';
  for (const [cx0, cy, rx, ry, col] of clouds) {
    for (const dx of [-W, 0, W]) {
      const cx = cx0 + dx;
      if (cx + rx < 0 || cx - rx > W) continue;
      x.save();
      x.translate(cx, cy); x.rotate(-0.25); x.scale(1, ry / rx);
      const rg = x.createRadialGradient(0, 0, 0, 0, 0, rx);
      rg.addColorStop(0, col); rg.addColorStop(0.5, col.replace(/[\d.]+\)$/, '0.09)'));
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = rg; x.beginPath(); x.arc(0, 0, rx, 0, TAU); x.fill();
      x.restore();
    }
  }
  x.globalCompositeOperation = 'source-over';

  // Stars (denser toward the upper half, with a few hero sparkles).
  let seed = 7319;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 1900; i++) {
    const sx = rnd() * W, sy = Math.pow(rnd(), 0.7) * H * 0.82;
    const r = rnd() < 0.93 ? 0.35 + rnd() * 0.9 : 1.3 + rnd() * 1.5;
    const a = 0.25 + rnd() * 0.75;
    const tint = rnd() < 0.2 ? '#9fe8ff' : rnd() < 0.2 ? '#ffc4df' : '#ffffff';
    x.globalAlpha = a; x.fillStyle = tint;
    x.beginPath(); x.arc(sx, sy, r, 0, TAU); x.fill();
    if (r > 1.7) {
      x.globalAlpha = a * 0.4; x.fillRect(sx - r * 5, sy - 0.4, r * 10, 0.8); x.fillRect(sx - 0.4, sy - r * 5, 0.8, r * 10);
    }
  }
  x.globalAlpha = 1;
  // faint horizon glow band
  const hb = x.createLinearGradient(0, H * 0.46, 0, H * 0.72);
  hb.addColorStop(0, 'rgba(90,110,255,0)'); hb.addColorStop(0.5, 'rgba(90,110,255,0.11)'); hb.addColorStop(1, 'rgba(90,110,255,0)');
  x.fillStyle = hb; x.fillRect(0, H * 0.46, W, H * 0.26);

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.mapping = THREE.EquirectangularReflectionMapping;
  return t;
}

function makePlanetTexture() {
  const [c, x] = canvas2d(512, 256);
  const g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#c6b4ff'); g.addColorStop(0.35, '#7d6cf2'); g.addColorStop(0.62, '#4134ad');
  g.addColorStop(0.82, '#1d1a64'); g.addColorStop(1, '#0a0b28');
  x.fillStyle = g; x.fillRect(0, 0, 512, 256);
  let seed = 99; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 34; i++) {
    const y = rnd() * 256, h = 2 + rnd() * 11, a = 0.05 + rnd() * 0.14;
    x.fillStyle = rnd() < 0.5 ? `rgba(255,255,255,${a})` : `rgba(10,8,60,${a * 1.4})`;
    x.beginPath(); x.ellipse(rnd() * 512, y, 100 + rnd() * 260, h, 0, 0, TAU); x.fill();
  }
  const glow = x.createRadialGradient(180, 80, 4, 190, 100, 200);
  glow.addColorStop(0, 'rgba(255,255,255,0.35)'); glow.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = glow; x.fillRect(0, 0, 512, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeRingTexture() {
  const [c, x] = canvas2d(512, 512);
  x.translate(256, 256);
  for (let r = 120; r < 252; r += 2) {
    const n = 0.5 + 0.5 * Math.sin(r * 0.39) * Math.cos(r * 0.11);
    const inner = Math.min(1, (r - 120) / 30), outer = Math.min(1, (252 - r) / 20);
    x.strokeStyle = `rgba(${150 + n * 90},${165 + n * 70},255,${(0.14 + n * 0.5) * inner * outer})`;
    x.lineWidth = 2.2; x.beginPath(); x.arc(0, 0, r, 0, TAU); x.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeFloorTexture(renderer) {
  const S = 2048, C = S / 2, R = 985;
  const [c, x] = canvas2d(S, S);
  x.fillStyle = '#060a15'; x.fillRect(0, 0, S, S);
  const g = x.createRadialGradient(C, C, 0, C, C, R);
  g.addColorStop(0, '#213359'); g.addColorStop(0.28, '#111d36'); g.addColorStop(0.62, '#0b1428'); g.addColorStop(1, '#070c19');
  x.fillStyle = g; x.beginPath(); x.arc(C, C, R, 0, TAU); x.fill();

  x.save();
  x.beginPath(); x.arc(C, C, R - 8, 0, TAU); x.clip();

  // Hex-grid micro detail
  x.strokeStyle = 'rgba(120,165,255,0.07)'; x.lineWidth = 1.2;
  const hs = 46;
  for (let row = -2; row < S / (hs * 0.866) + 2; row++) {
    for (let col = -2; col < S / (hs * 1.5) + 2; col++) {
      const cx = col * hs * 1.5, cy = row * hs * 0.866 + (col % 2 ? hs * 0.433 : 0);
      x.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = Math.PI / 3 * k;
        const px = cx + Math.cos(a) * hs, py = cy + Math.sin(a) * hs;
        k ? x.lineTo(px, py) : x.moveTo(px, py);
      }
      x.closePath(); x.stroke();
    }
  }

  // Large panel seams
  x.strokeStyle = 'rgba(3,6,14,0.85)'; x.lineWidth = 5;
  for (let a = 0; a < 12; a++) {
    const ang = a * TAU / 12 + TAU / 24;
    x.beginPath(); x.moveTo(C + Math.cos(ang) * 330, C + Math.sin(ang) * 330);
    x.lineTo(C + Math.cos(ang) * R, C + Math.sin(ang) * R); x.stroke();
  }
  x.strokeStyle = 'rgba(150,190,255,0.15)'; x.lineWidth = 1.5;
  for (let a = 0; a < 12; a++) {
    const ang = a * TAU / 12 + TAU / 24 + 0.006;
    x.beginPath(); x.moveTo(C + Math.cos(ang) * 335, C + Math.sin(ang) * 335);
    x.lineTo(C + Math.cos(ang) * R, C + Math.sin(ang) * R); x.stroke();
  }

  // Concentric rings
  for (const [r, w, col] of [[330, 10, 'rgba(4,8,18,0.9)'], [342, 2.5, 'rgba(120,190,255,0.32)'], [560, 7, 'rgba(3,7,16,0.8)'], [573, 2, 'rgba(120,190,255,0.22)'], [790, 8, 'rgba(4,8,18,0.8)'], [806, 2.5, 'rgba(150,190,255,0.26)']]) {
    x.strokeStyle = col; x.lineWidth = w; x.beginPath(); x.arc(C, C, r, 0, TAU); x.stroke();
  }

  // Cyan / magenta half rings (mirroring the in-engine glow strips)
  const arc = (r, w, from, to, col, glow) => {
    x.shadowColor = col; x.shadowBlur = glow; x.strokeStyle = col; x.lineWidth = w;
    x.beginPath(); x.arc(C, C, r, from, to); x.stroke(); x.shadowBlur = 0;
  };
  arc(694, 10, Math.PI, TAU, 'rgba(34,230,255,0.9)', 22);
  arc(694, 10, 0, Math.PI, 'rgba(255,46,122,0.9)', 22);
  arc(694, 3, Math.PI, TAU, 'rgba(220,255,255,0.95)', 6);
  arc(694, 3, 0, Math.PI, 'rgba(255,220,235,0.95)', 6);

  // Hazard band
  for (let i = 0; i < 96; i++) {
    const a0 = i * TAU / 96, a1 = a0 + TAU / 192;
    if (i % 2 === 0) {
      x.strokeStyle = 'rgba(255,178,56,0.55)'; x.lineWidth = 15;
      x.beginPath(); x.arc(C, C, 888, a0, a1); x.stroke();
    }
  }

  // Radial tick marks around the inner ring
  for (let i = 0; i < 72; i++) {
    const a = i * TAU / 72;
    const r0 = 360, r1 = i % 6 === 0 ? 384 : 371;
    x.strokeStyle = i % 6 === 0 ? 'rgba(190,225,255,0.55)' : 'rgba(140,185,255,0.28)';
    x.lineWidth = i % 6 === 0 ? 3 : 1.5;
    x.beginPath(); x.moveTo(C + Math.cos(a) * r0, C + Math.sin(a) * r0); x.lineTo(C + Math.cos(a) * r1, C + Math.sin(a) * r1); x.stroke();
  }

  // Center emblem under the reactor
  x.strokeStyle = 'rgba(34,230,255,0.5)'; x.lineWidth = 3;
  x.beginPath();
  for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; const px = C + Math.cos(a) * 300, py = C + Math.sin(a) * 300; k ? x.lineTo(px, py) : x.moveTo(px, py); }
  x.closePath(); x.stroke();

  // Inlaid team start emblems
  for (const [ang, col, label] of [[Math.PI / 2, 'rgba(34,230,255,0.65)', 'ALPHA'], [-Math.PI / 2, 'rgba(255,46,122,0.65)', 'OMEGA']]) {
    const px = C + Math.cos(ang) * 775, py = C + Math.sin(ang) * 775;
    x.strokeStyle = col; x.lineWidth = 5;
    x.beginPath();
    for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; const qx = px + Math.cos(a) * 64, qy = py + Math.sin(a) * 64; k ? x.lineTo(qx, qy) : x.moveTo(qx, qy); }
    x.closePath(); x.stroke();
    x.fillStyle = col; x.font = '700 24px "Chakra Petch", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(label, px, py + 1);
  }

  // Curved rim lettering
  x.fillStyle = 'rgba(175,205,255,0.5)'; x.font = '600 28px "Chakra Petch", sans-serif'; x.textAlign = 'center';
  const text = 'NOVA FRAG  //  NEXUS ARENA  //  SECTOR 07  //  LIVE  //  ';
  for (let i = 0; i < text.length; i++) {
    const a = (i / text.length) * TAU - Math.PI / 2;
    x.save(); x.translate(C + Math.cos(a) * 925, C + Math.sin(a) * 925); x.rotate(a + Math.PI / 2); x.fillText(text[i], 0, 0); x.restore();
  }

  // Wear, scuffs and floor speckle
  let seed = 5124; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 5200; i++) {
    const a = rnd() * TAU, r = Math.sqrt(rnd()) * R;
    x.fillStyle = rnd() < 0.5 ? `rgba(200,225,255,${rnd() * 0.06})` : `rgba(0,0,0,${rnd() * 0.12})`;
    const sz = 1 + rnd() * 3.5; x.fillRect(C + Math.cos(a) * r - sz / 2, C + Math.sin(a) * r - sz / 2, sz, sz);
  }
  for (let i = 0; i < 26; i++) {
    const a = rnd() * TAU, r = 280 + rnd() * 650;
    x.strokeStyle = `rgba(210,230,255,${0.025 + rnd() * 0.05})`; x.lineWidth = 1 + rnd() * 2;
    x.beginPath(); x.moveTo(C + Math.cos(a) * r, C + Math.sin(a) * r);
    x.lineTo(C + Math.cos(a + 0.15 + rnd() * 0.2) * (r + rnd() * 80), C + Math.sin(a + 0.15 + rnd() * 0.2) * (r + rnd() * 80)); x.stroke();
  }
  x.restore();

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy());
  return t;
}

function makeHazardTexture() {
  const [c, x] = canvas2d(512, 128);
  x.fillStyle = '#0e1526'; x.fillRect(0, 0, 512, 128);
  x.save(); x.beginPath(); x.rect(0, 0, 512, 128); x.clip();
  for (let i = -2; i < 12; i++) {
    x.fillStyle = '#f5b23a'; x.beginPath();
    x.moveTo(i * 64, 128); x.lineTo(i * 64 + 30, 128); x.lineTo(i * 64 + 94, 0); x.lineTo(i * 64 + 64, 0); x.closePath(); x.fill();
  }
  x.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function roundRect(x, px, py, w, h, r) {
  x.beginPath(); x.moveTo(px + r, py); x.arcTo(px + w, py, px + w, py + h, r); x.arcTo(px + w, py + h, px, py + h, r);
  x.arcTo(px, py + h, px, py, r); x.arcTo(px, py, px + w, py, r); x.closePath();
}

function makeBillboardTexture({ title, sub, kicker = 'NOVA FRAG ARENA', a = '#22e6ff', b = '#ff2e7a', variant = 0 }) {
  const W = 1024, H = 420;
  const [c, x] = canvas2d(W, H);
  x.fillStyle = '#060b1b'; x.fillRect(0, 0, W, H);
  const bg = x.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, hexCss(parseInt(a.slice(1), 16), 0.26)); bg.addColorStop(0.5, 'rgba(6,11,27,0.1)'); bg.addColorStop(1, hexCss(parseInt(b.slice(1), 16), 0.3));
  x.fillStyle = bg; x.fillRect(0, 0, W, H);
  // diagonal light streaks
  x.save(); x.globalAlpha = 0.16;
  for (let i = 0; i < 7; i++) {
    x.fillStyle = i % 2 ? a : b; x.beginPath();
    const ox = (variant * 130 + i * 170) % 1200 - 100;
    x.moveTo(ox, H); x.lineTo(ox + 46, H); x.lineTo(ox + 240, 0); x.lineTo(ox + 194, 0); x.closePath(); x.fill();
  }
  x.restore();
  // geometric corner shard
  x.fillStyle = hexCss(parseInt(a.slice(1), 16), 0.9);
  x.beginPath(); x.moveTo(0, 0); x.lineTo(176, 0); x.lineTo(0, 132); x.closePath(); x.fill();
  x.fillStyle = hexCss(parseInt(b.slice(1), 16), 0.9);
  x.beginPath(); x.moveTo(W, H); x.lineTo(W - 190, H); x.lineTo(W, H - 140); x.closePath(); x.fill();
  // border
  x.strokeStyle = hexCss(parseInt(a.slice(1), 16), 0.85); x.lineWidth = 7; x.strokeRect(14, 14, W - 28, H - 28);
  x.strokeStyle = 'rgba(160,200,255,0.2)'; x.lineWidth = 2; x.strokeRect(28, 28, W - 56, H - 56);
  // kicker
  x.font = '700 28px "Chakra Petch", sans-serif'; x.fillStyle = 'rgba(195,220,255,0.8)'; x.textAlign = 'left'; x.textBaseline = 'middle';
  x.fillText(kicker, 64, 72);
  x.fillStyle = b; x.fillRect(64, 99, 70, 5);
  // title (fit to width)
  let size = 138;
  x.font = `400 ${size}px "Russo One", sans-serif`;
  while (x.measureText(title).width > W - 128 && size > 54) { size -= 4; x.font = `400 ${size}px "Russo One", sans-serif`; }
  x.shadowColor = a; x.shadowBlur = 24; x.fillStyle = '#f4f8ff'; x.fillText(title, 58, 196); x.shadowBlur = 0;
  x.fillStyle = b; x.fillRect(62, 272, 160, 8);
  x.font = '600 34px "Chakra Petch", sans-serif'; x.fillStyle = 'rgba(215,230,255,0.92)'; x.fillText(sub, 62, 324);
  // decorative corner glyph
  x.strokeStyle = hexCss(parseInt(a.slice(1), 16), 0.6); x.lineWidth = 4;
  for (let k = 0; k < 3; k++) {
    x.beginPath(); x.arc(W - 150, 290, 34 + k * 22, -0.9, 0.9); x.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function makeGateTexture(color, label) {
  const W = 384, H = 512;
  const [c, x] = canvas2d(W, H);
  x.clearRect(0, 0, W, H);
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, hexCss(color, 0.0)); g.addColorStop(0.3, hexCss(color, 0.25)); g.addColorStop(0.72, hexCss(color, 0.34)); g.addColorStop(1, hexCss(color, 0.04));
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.strokeStyle = hexCss(color, 0.65); x.lineWidth = 4;
  for (let i = 0; i < 9; i++) { x.beginPath(); x.moveTo(18, 70 + i * 46); x.lineTo(W - 18, 70 + i * 46); x.stroke(); }
  x.lineWidth = 7; x.strokeRect(10, 8, W - 20, H - 16);
  x.fillStyle = hexCss(color, 0.9); x.font = '700 58px "Russo One", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.shadowColor = hexCss(color, 1); x.shadowBlur = 22; x.fillText(label, W / 2, 122); x.shadowBlur = 0;
  x.font = '600 24px "Chakra Petch", sans-serif'; x.fillStyle = 'rgba(220,238,255,0.72)';
  x.fillText('SPAWN PORTAL', W / 2, 170);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeBannerTexture(text, color, flip = false) {
  const [c, x] = canvas2d(256, 512);
  x.fillStyle = '#0a1022'; x.fillRect(0, 0, 256, 512);
  const g = x.createLinearGradient(0, 0, 256, 512);
  g.addColorStop(0, hexCss(color, 0.75)); g.addColorStop(0.55, hexCss(color, 0.16)); g.addColorStop(1, 'rgba(6,10,22,0.9)');
  x.fillStyle = g; x.fillRect(0, 0, 256, 512);
  x.strokeStyle = hexCss(color, 0.9); x.lineWidth = 8; x.strokeRect(10, 10, 236, 492);
  x.save(); x.translate(128, 256);
  x.fillStyle = '#f2f7ff'; x.font = '400 70px "Russo One", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  const chars = text.split('');
  chars.forEach((ch, i) => x.fillText(ch, 0, (i - (chars.length - 1) / 2) * 82));
  x.fillStyle = hexCss(color, 0.9); x.fillRect(-76, 190, 152, 10);
  x.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeBoardCanvas() {
  const [c, x] = canvas2d(1024, 320);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const draw = ({ s0 = 0, s1 = 0, time = '3:00', pulse = 0 } = {}) => {
    x.clearRect(0, 0, 1024, 320);
    x.fillStyle = 'rgba(5,10,26,0.93)'; x.fillRect(0, 0, 1024, 320);
    const bg = x.createLinearGradient(0, 0, 1024, 0);
    bg.addColorStop(0, 'rgba(34,230,255,0.26)'); bg.addColorStop(0.42, 'rgba(7,13,32,0.1)'); bg.addColorStop(0.58, 'rgba(7,13,32,0.1)'); bg.addColorStop(1, 'rgba(255,46,122,0.28)');
    x.fillStyle = bg; x.fillRect(0, 0, 1024, 320);
    x.strokeStyle = 'rgba(140,200,255,0.45)'; x.lineWidth = 5; x.strokeRect(8, 8, 1008, 304);
    x.fillStyle = '#22e6ff'; x.fillRect(8, 8, 230, 8); x.fillRect(8, 8, 8, 76);
    x.fillStyle = '#ff2e7a'; x.fillRect(786, 304, 230, 8); x.fillRect(1008, 236, 8, 76);
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = '600 25px "Chakra Petch", sans-serif'; x.fillStyle = 'rgba(200,225,255,0.8)';
    x.fillText('N O V A   F R A G   / /   L I V E   A R E N A', 512, 46);
    // scores
    x.font = '400 136px "Russo One", sans-serif';
    x.shadowColor = '#22e6ff'; x.shadowBlur = 24; x.fillStyle = '#dffaff'; x.fillText(String(s0).padStart(2, '0'), 164, 168); x.shadowBlur = 0;
    x.shadowColor = '#ff2e7a'; x.shadowBlur = 24; x.fillStyle = '#ffe1ec'; x.fillText(String(s1).padStart(2, '0'), 860, 168); x.shadowBlur = 0;
    // center timer
    x.fillStyle = 'rgba(8,14,34,0.85)'; roundRect(x, 346, 86, 332, 152, 22); x.fill();
    x.strokeStyle = 'rgba(255,205,100,0.75)'; x.lineWidth = 4; roundRect(x, 346, 86, 332, 152, 22); x.stroke();
    x.font = '700 26px "Chakra Petch", sans-serif'; x.fillStyle = '#ffb238'; x.fillText('T E A M   D E A T H M A T C H', 512, 118);
    x.font = '400 92px "Russo One", sans-serif'; x.fillStyle = '#ffffff'; x.fillText(time, 512, 184);
    // footer bars
    const w0 = Math.min(1, s0 / 10), w1 = Math.min(1, s1 / 10);
    x.fillStyle = 'rgba(255,255,255,0.1)'; x.fillRect(86, 276, 316, 10); x.fillRect(622, 276, 316, 10);
    x.fillStyle = '#22e6ff'; x.fillRect(86, 276, 316 * w0, 10); x.fillStyle = '#ff2e7a'; x.fillRect(622, 276, 316 * w1, 10);
    x.font = '600 22px "Chakra Petch", sans-serif'; x.fillStyle = 'rgba(200,225,255,0.8)';
    x.fillText('ALPHA', 244, 304); x.fillText('OMEGA', 780, 304);
    if (pulse > 0) { x.fillStyle = `rgba(255,255,255,${pulse * 0.25})`; x.fillRect(0, 0, 1024, 320); }
    texture.needsUpdate = true;
  };
  draw({});
  return { texture, draw };
}

/* ------------------------------------------------------------------ */
/*  World construction                                                 */
/* ------------------------------------------------------------------ */

export function createWorld(scene, renderer) {
  const glowTex = makeGlowTexture();
  const proxies = [];
  const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
  const boxes = [];
  const circles = [];

  const M = {
    metal: new THREE.MeshStandardMaterial({ color: 0x1c2740, metalness: 0.9, roughness: 0.33 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x0c1220, metalness: 0.78, roughness: 0.44 }),
    blue: new THREE.MeshStandardMaterial({ color: 0x2a3b61, metalness: 0.82, roughness: 0.3 }),
    pale: new THREE.MeshStandardMaterial({ color: 0xa9b8d8, metalness: 0.6, roughness: 0.32 }),
    cyan: new THREE.MeshStandardMaterial({ color: 0x0d3440, emissive: CYAN, emissiveIntensity: 2.9, metalness: 0.4, roughness: 0.28 }),
    magenta: new THREE.MeshStandardMaterial({ color: 0x3d0d24, emissive: MAGENTA, emissiveIntensity: 2.9, metalness: 0.4, roughness: 0.28 }),
    amber: new THREE.MeshStandardMaterial({ color: 0x3a2608, emissive: AMBER, emissiveIntensity: 2.6, metalness: 0.4, roughness: 0.3 }),
    whiteGlow: new THREE.MeshStandardMaterial({ color: 0xbfd4ee, emissive: 0xcfe6ff, emissiveIntensity: 1.8, metalness: 0.3, roughness: 0.25 }),
    crystal: new THREE.MeshStandardMaterial({ color: 0x8fefff, emissive: CYAN, emissiveIntensity: 3.4, metalness: 0.2, roughness: 0.12 }),
    hazard: new THREE.MeshStandardMaterial({ map: makeHazardTexture(), metalness: 0.45, roughness: 0.55 }),
  };
  const cyanBasic = new THREE.MeshBasicMaterial({ color: CYAN, toneMapped: false });
  const magentaBasic = new THREE.MeshBasicMaterial({ color: MAGENTA, toneMapped: false });
  const amberBasic = new THREE.MeshBasicMaterial({ color: AMBER, toneMapped: false });

  const addProxyBox = (x, z, w, h, d, rot = 0, top = h) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), proxyMat);
    m.position.set(x, h / 2, z); m.rotation.y = rot; scene.add(m); proxies.push(m);
    boxes.push({ x, z, hw: w / 2, hd: d / 2, rot, top: Math.max(top, h) });
  };
  const addProxyCircle = (x, z, r, h) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 18), proxyMat);
    m.position.set(x, h / 2, z); scene.add(m); proxies.push(m);
    circles.push({ x, z, r, top: h });
  };

  // ---------- Sky, planet, distant skyline ----------
  const skyTexture = makeSkyTexture();
  const skyMat = new THREE.MeshBasicMaterial({ map: skyTexture, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(170, 48, 32), skyMat);
  sky.renderOrder = -20; sky.frustumCulled = false; scene.add(sky);

  const planet = new THREE.Group();
  planet.position.set(-46, 31, -92);
  const planetMesh = new THREE.Mesh(new THREE.SphereGeometry(17, 48, 32), new THREE.MeshBasicMaterial({ map: makePlanetTexture(), fog: false, toneMapped: false }));
  planetMesh.rotation.z = 0.32; planet.add(planetMesh);
  const planetGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x6678ff, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  planetGlow.scale.set(86, 86, 1); planetGlow.position.set(0, 0, -2); planet.add(planetGlow);
  const ringMesh = new THREE.Mesh(new THREE.RingGeometry(22, 39, 96), new THREE.MeshBasicMaterial({ map: makeRingTexture(), transparent: true, opacity: 0.82, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false }));
  ringMesh.rotation.set(1.06, 0.0, 0.36); mars: planet.add(ringMesh);
  scene.add(planet);

  // A small moon and a far-off sister station for parallax
  const moon = new THREE.Mesh(new THREE.SphereGeometry(4.2, 24, 18), new THREE.MeshBasicMaterial({ color: 0xd7c6ff, fog: false, toneMapped: false }));
  moon.position.set(68, 44, -100); scene.add(moon);
  const moonGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x9c8cff, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  moonGlow.position.copy(moon.position); moonGlow.scale.set(26, 26, 1); scene.add(moonGlow);

  let seed = 1741; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const towerMats = [
    new THREE.MeshBasicMaterial({ color: 0x0a1026, fog: true, toneMapped: false }),
    new THREE.MeshBasicMaterial({ color: 0x0e1634, fog: true, toneMapped: false }),
    new THREE.MeshBasicMaterial({ color: 0x121b3d, fog: true, toneMapped: false }),
  ];
  const skyline = new THREE.Group();
  for (let i = 0; i < 30; i++) {
    const ang = (i / 30) * TAU + rnd() * 0.12;
    const r = 45 + rnd() * 24;
    const h = 12 + rnd() * 38;
    const w = 3 + rnd() * 6;
    const t = new THREE.Mesh(new THREE.BoxGeometry(w, h, w * (0.7 + rnd() * 0.6)), towerMats[i % 3]);
    t.position.set(Math.cos(ang) * r, -11 + h / 2, Math.sin(ang) * r); t.rotation.y = -ang; skyline.add(t);
    // roof antenna + beacon
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 4 + rnd() * 7, 5), towerMats[0]);
    ant.position.set(t.position.x, t.position.y + h / 2 + 2.5, t.position.z); skyline.add(ant);
    const beacon = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: rnd() < 0.5 ? CYAN : MAGENTA, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    beacon.position.set(t.position.x, t.position.y + h / 2 + 1, t.position.z); beacon.scale.set(4, 4, 1); skyline.add(beacon);
    // sparse window lights on the inward face
    for (let k = 0; k < 4; k++) {
      const win = new THREE.Mesh(new THREE.PlaneGeometry(0.5 + rnd() * 0.7, 0.35), Math.random() < 0.5 ? cyanBasic : amberBasic);
      win.position.set(t.position.x - Math.cos(ang) * (w * 0.51), t.position.y - h * 0.26 + k * 2.4 + rnd(), t.position.z - Math.sin(ang) * (w * 0.51));
      win.lookAt(0, win.position.y, 0); skyline.add(win);
    }
  }
  scene.add(skyline);

  // ---------- Arena floor ----------
  const floorTex = makeFloorTexture(renderer);
  const floorTop = new THREE.MeshStandardMaterial({ map: floorTex, color: 0xffffff, metalness: 0.62, roughness: 0.4, envMapIntensity: 0.85 });
  const floorSide = new THREE.MeshStandardMaterial({ color: 0x111a2f, metalness: 0.9, roughness: 0.34 });
  const floorBottom = new THREE.MeshStandardMaterial({ color: 0x070b16, metalness: 0.6, roughness: 0.6 });
  const floor = new THREE.Mesh(new THREE.CylinderGeometry(22, 22, 1.4, 96, 1, false), [floorSide, floorTop, floorBottom]);
  floor.position.y = -0.7; floor.receiveShadow = true; scene.add(floor);

  // Floating under-structure
  const under = new THREE.Group(); scene.add(under);
  add(under, new THREE.CylinderGeometry(20.5, 15.4, 4.6, 64), M.dark, 0, -3.6, 0, { cast: false });
  add(under, new THREE.CylinderGeometry(15.4, 10.2, 3.2, 48), M.metal, 0, -7.4, 0, { cast: false });
  add(under, new THREE.CylinderGeometry(10.2, 6.0, 2.8, 32), M.dark, 0, -10.2, 0, { cast: false });
  add(under, new THREE.TorusGeometry(21.9, 0.3, 10, 128), M.metal, 0, -0.35, 0, { rx: Math.PI / 2, cast: false });
  add(under, new THREE.TorusGeometry(16.0, 0.22, 8, 96), M.blue, 0, -5.2, 0, { rx: Math.PI / 2, cast: false });
  add(under, new THREE.TorusGeometry(10.4, 0.16, 8, 80), M.cyan, 0, -8.9, 0, { rx: Math.PI / 2, cast: false });
  add(under, new THREE.TorusGeometry(11.4, 0.2, 8, 80), M.magenta, 0, -8.2, 0, { rx: Math.PI / 2, cast: false });
  for (let i = 0; i < 16; i++) {
    const a = i * TAU / 16;
    const fin = add(under, rbox(0.45, 3.4, 3.6, 0.12), i % 2 ? M.blue : M.metal, Math.cos(a) * 17.4, -3.8, Math.sin(a) * 17.4, { cast: false });
    fin.rotation.y = -a; fin.rotation.x = 0.32;
  }
  const thruster = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x36c9ff, transparent: true, opacity: 0.62, blending: THREE.AdditiveBlending, depthWrite: false }));
  thruster.position.set(0, -12.4, 0); thruster.scale.set(26, 15, 1); under.add(thruster);

  // Glowing rim + team arcs
  add(scene, new THREE.TorusGeometry(21.55, 0.075, 8, 144), M.cyan, 0, 0.04, 0, { rx: Math.PI / 2, cast: false });
  add(scene, new THREE.TorusGeometry(20.72, 0.035, 6, 128), M.whiteGlow, 0, 0.025, 0, { rx: Math.PI / 2, cast: false });
  const arcGeoMag = new THREE.RingGeometry(16.35, 16.55, 96, 1, 0, Math.PI);
  const arcGeoCyan = new THREE.RingGeometry(16.35, 16.55, 96, 1, Math.PI, Math.PI);
  const arcMatMag = new THREE.MeshBasicMaterial({ color: MAGENTA, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const arcMatCyan = new THREE.MeshBasicMaterial({ color: CYAN, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  add(scene, arcGeoMag, arcMatMag, 0, 0.028, 0, { rx: -Math.PI / 2, cast: false, receive: false });
  add(scene, arcGeoCyan, arcMatCyan, 0, 0.028, 0, { rx: -Math.PI / 2, cast: false, receive: false });

  // Tick marks and lane chevrons
  for (let i = 0; i < 48; i++) {
    const a = i * TAU / 48;
    const long = i % 4 === 0;
    const tick = add(scene, new THREE.BoxGeometry(long ? 0.12 : 0.055, 0.018, long ? 0.75 : 0.4), long ? M.amber : M.blue, Math.cos(a) * 19.55, 0.012, Math.sin(a) * 19.55, { rx: 0, cast: false, receive: false });
    tick.rotation.y = -a + Math.PI / 2;
  }
  for (let i = 0; i < 4; i++) {
    const a = i * TAU / 4;
    for (let k = 0; k < 3; k++) {
      const r = 6.5 + k * 1.0;
      const chev = add(scene, new THREE.BoxGeometry(1.1, 0.02, 0.1), k === 1 ? M.whiteGlow : M.blue, Math.cos(a) * r, 0.015, Math.sin(a) * r, { cast: false, receive: false });
      chev.rotation.y = -a + Math.PI / 2;
    }
  }

  // ---------- Central reactor (core cover) ----------
  const core = new THREE.Group(); scene.add(core);
  const coreBase1 = add(core, new THREE.CylinderGeometry(3.02, 3.25, 0.3, 8), M.dark, 0, 0.15, 0);
  coreBase1.rotation.y = Math.PI / 8;
  add(core, new THREE.CylinderGeometry(2.55, 2.78, 0.32, 8), M.metal, 0, 0.46, 0, { ry: Math.PI / 8 });
  add(core, new THREE.CylinderGeometry(2.08, 2.28, 0.34, 8), M.blue, 0, 0.78, 0, { ry: Math.PI / 8 });
  add(core, new THREE.TorusGeometry(2.42, 0.055, 8, 72), M.amber, 0, 0.64, 0, { rx: Math.PI / 2, cast: false });
  add(core, new THREE.TorusGeometry(1.98, 0.045, 8, 64), M.cyan, 0, 0.96, 0, { rx: Math.PI / 2, cast: false });
  // glowing floor well
  const wellMat = new THREE.MeshBasicMaterial({ color: 0x2ee6ff, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  add(core, new THREE.CircleGeometry(1.8, 48), wellMat, 0, 0.955, 0, { rx: -Math.PI / 2, cast: false, receive: false });
  // containment cage
  for (let i = 0; i < 6; i++) {
    const a = i * TAU / 6 + Math.PI / 6;
    const px = Math.cos(a) * 1.48, pz = Math.sin(a) * 1.48;
    const strut = add(core, rbox(0.2, 2.5, 0.24, 0.05), M.metal, px, 2.2, pz);
    strut.rotation.y = -a; strut.rotation.z = 0.14;
    const strip = add(core, new THREE.BoxGeometry(0.07, 1.9, 0.06), i % 2 ? M.cyan : M.amber, Math.cos(a) * 1.36, 2.18, Math.sin(a) * 1.36, { cast: false });
    strip.rotation.y = -a; strip.rotation.z = 0.14;
  }
  const upperCrown = add(core, new THREE.CylinderGeometry(1.02, 1.38, 0.25, 12, 1, true), M.metal, 0, 3.46, 0);
  upperCrown.material.side = THREE.DoubleSide;
  add(core, new THREE.TorusGeometry(1.12, 0.08, 8, 48), M.blue, 0, 3.56, 0, { rx: Math.PI / 2 });
  add(core, new THREE.TorusGeometry(1.3, 0.045, 8, 48), M.amber, 0, 3.64, 0, { rx: Math.PI / 2, cast: false });
  add(core, new THREE.CylinderGeometry(0.26, 0.44, 0.2, 12), M.metal, 0, 3.75, 0);
  // core energy pillar
  const pillarMat = new THREE.MeshBasicMaterial({ color: 0x56f0ff, transparent: true, opacity: 0.13, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  add(core, new THREE.CylinderGeometry(0.36, 0.82, 2.6, 24, 1, true), pillarMat, 0, 2.3, 0, { cast: false, receive: false });
  const crystalMat = new THREE.MeshStandardMaterial({ color: 0x9af5ff, emissive: 0x22e6ff, emissiveIntensity: 4.2, metalness: 0.2, roughness: 0.1, transparent: true, opacity: 0.94 });
  const crystal = add(core, new THREE.OctahedronGeometry(0.66, 0), crystalMat, 0, 2.38, 0, { cast: false });
  crystal.scale.set(1, 1.62, 1);
  const innerCrystal = add(crystal, new THREE.OctahedronGeometry(0.3, 0), M.whiteGlow, 0, 0, 0, { cast: false });
  innerCrystal.scale.set(1, 1.7, 1);
  // orbiting rings around the crystal
  const ringA = add(core, new THREE.TorusGeometry(1.14, 0.055, 8, 56), M.blue, 0, 2.28, 0, { cast: false });
  const ringB = add(core, new THREE.TorusGeometry(1.38, 0.035, 8, 56), M.amber, 0, 2.5, 0, { cast: false });
  const ringC = add(core, new THREE.TorusGeometry(1.62, 0.028, 6, 64), M.cyan, 0, 2.12, 0, { cast: false });
  // floating shards
  const coreShards = [];
  for (let i = 0; i < 5; i++) {
    const a = i * TAU / 5;
    const s = add(core, new THREE.OctahedronGeometry(0.25 + (i % 2) * 0.08, 0), i % 2 ? M.cyan : M.crystal, Math.cos(a) * 2.0, 1.9 + i * 0.28, Math.sin(a) * 2.0, { cast: false });
    s.scale.y = 1.6; coreShards.push({ mesh: s, a, y: 1.9 + i * 0.28, r: 2.0 + (i % 2) * 0.2 });
  }
  const coreGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x37e8ff, transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false }));
  coreGlow.position.set(0, 2.35, 0); coreGlow.scale.set(5.6, 6.8, 1); core.add(coreGlow);
  const coreLight = new THREE.PointLight(0x2addff, 80, 22, 2); coreLight.position.set(0, 2.7, 0); scene.add(coreLight);
  addProxyCircle(0, 0, 2.48, 3.9);

  // ---------- Tall cover walls ----------
  const hazardMat = M.hazard;
  function buildWall(x, z, side) {
    const g = new THREE.Group(); g.position.set(x, 0, z); scene.add(g);
    add(g, rbox(1.12, 0.34, 4.16, 0.09), M.metal, 0, 0.17, 0);
    add(g, rbox(0.8, 2.2, 3.86, 0.16), M.dark, 0, 1.3, 0);
    add(g, rbox(0.94, 0.18, 3.98, 0.07), M.metal, 0, 2.46, 0);
    // inset armor plates on both faces
    for (const sx of [-1, 1]) {
      for (const sz of [-0.98, 0.98]) {
        add(g, rbox(0.1, 1.28, 1.45, 0.05), M.blue, sx * 0.41, 1.28, sz);
        add(g, rbox(0.045, 0.1, 1.0, 0.02), sx * 0.47, 1.72, sz, { cast: false });
        for (const by of [0.76, 1.8]) {
          add(g, new THREE.CylinderGeometry(0.055, 0.055, 0.04, 8), M.pale, sx * 0.47, by, sz + (sz > 0 ? 0.56 : -0.56), { rx: Math.PI / 2, rz: 0, cast: false });
        }
      }
      // vertical energy strip
      add(g, new THREE.BoxGeometry(0.055, 1.72, 0.075), side === 0 ? M.cyan : M.magenta, sx * 0.43, 1.28, 0, { cast: false });
    }
    // center braces + top beacons
    for (const sz of [-1.86, 1.86]) add(g, rbox(0.94, 2.24, 0.2, 0.08), M.metal, 0, 1.28, sz);
    for (const sz of [-1.25, 1.25]) {
      add(g, new THREE.BoxGeometry(0.82, 0.14, 0.35), hazardMat, 0, 0.4, sz, { cast: false });
      add(g, new THREE.BoxGeometry(0.22, 0.1, 0.3), M.amber, 0, 2.56, sz, { cast: false });
    }
    add(g, rbox(0.5, 0.34, 0.66, 0.07), M.metal, 0, 2.62, 0);
    add(g, new THREE.BoxGeometry(0.2, 0.06, 0.38), side === 0 ? M.cyan : M.magenta, 0, 2.8, 0, { cast: false });
    addProxyBox(x, z, 1.16, 2.72, 4.2, 0, 2.72);
    return g;
  }
  buildWall(-6.6, 5.4, 0); buildWall(6.6, 5.4, 0);
  buildWall(-6.6, -5.4, 1); buildWall(6.6, -5.4, 1);

  // ---------- Low barriers ----------
  function buildBarrier(x, z, side, rot = 0) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rot; scene.add(g);
    add(g, rbox(3.72, 0.28, 0.92, 0.08), M.metal, 0, 0.14, 0);
    add(g, rbox(3.36, 0.9, 0.62, 0.13), M.dark, 0, 0.62, 0);
    add(g, rbox(3.5, 0.14, 0.78, 0.06), M.metal, 0, 1.19, 0);
    add(g, new THREE.BoxGeometry(0.95, 0.28, 0.66), hazardMat, -1.1, 0.68, 0);
    add(g, new THREE.BoxGeometry(0.95, 0.28, 0.66), hazardMat, 1.1, 0.68, 0);
    for (const sz of [-0.325, 0.325]) {
      add(g, new THREE.BoxGeometry(1.15, 0.06, 0.045), side === 0 ? M.cyan : M.magenta, 0, 0.98, sz, { cast: false });
      add(g, new THREE.BoxGeometry(2.6, 0.045, 0.035), M.blue, 0, 0.38, sz, { cast: false });
    }
    add(g, new THREE.BoxGeometry(0.26, 0.08, 0.8), M.amber, 0, 1.29, 0, { cast: false });
    const c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot));
    addProxyBox(x, z, 3.72 * c + 0.92 * s, 1.36, 3.72 * s + 0.92 * c, 0, 1.36);
  }
  // Proxy is axis aligned; barriers use small rotations so collision boxes below are exact.
  buildBarrier(-10.6, 9.7, 0, 0.18); buildBarrier(10.6, 9.7, 0, -0.18);
  buildBarrier(-10.6, -9.7, 1, -0.18); buildBarrier(10.6, -9.7, 1, 0.18);

  // ---------- Supply crates ----------
  function buildCrate(x, z, rot, stack, side) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rot; scene.add(g);
    const w = 1.5;
    add(g, rbox(w, 1.28, w, 0.12), M.metal, 0, 0.74, 0);
    add(g, rbox(w - 0.22, 1.02, w - 0.22, 0.08), M.dark, 0, 0.74, 0);
    add(g, rbox(w + 0.06, 0.14, w + 0.06, 0.05), M.blue, 0, 1.42, 0);
    add(g, rbox(w + 0.06, 0.12, w + 0.06, 0.05), M.metal, 0, 0.08, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      add(g, rbox(0.18, 1.18, 0.18, 0.05), M.blue, sx * (w / 2 - 0.06), 0.74, sz * (w / 2 - 0.06));
      add(g, new THREE.BoxGeometry(0.07, 0.42, 0.08), side === 0 ? M.cyan : M.magenta, sx * (w / 2 - 0.06), 0.74, sz * (w / 2 + 0.03), { cast: false });
    }
    add(g, new THREE.BoxGeometry(0.72, 0.72, 0.06), M.blue, 0, 0.86, -w / 2 + 0.09, { ry: 0 });
    add(g, new THREE.OctahedronGeometry(0.21, 0), side === 0 ? M.cyan : M.magenta, 0, 0.86, -w / 2 + 0.03, { cast: false });
    add(g, new THREE.BoxGeometry(w - 0.3, 0.09, 0.06), hazardMat, 0, 0.25, -w / 2 + 0.09);
    let top = 1.5;
    if (stack) {
      const s = 1.02;
      add(g, rbox(s, 0.86, s, 0.1), M.blue, 0.06, 1.5 + 0.47, 0.04, { ry: 0.24 });
      add(g, rbox(s - 0.18, 0.62, s - 0.18, 0.06), M.dark, 0.06, 1.5 + 0.47, 0.04, { ry: 0.24 });
      add(g, new THREE.BoxGeometry(0.48, 0.08, 0.08), side === 0 ? M.cyan : M.magenta, 0.06, 1.5 + 0.5, 0.04 - s / 2 + 0.02, { ry: 0.24, cast: false });
      top = 2.45;
    }
    const half = stack ? 0.92 : 0.82;
    addProxyBox(x, z, half * 1.82, top, half * 1.82, 0, top);
  }
  buildCrate(12.75, 3.2, 0.16, true, 1);
  buildCrate(-12.75, 3.2, -0.12, false, 0);
  buildCrate(12.75, -3.2, -0.2, false, 1);
  buildCrate(-12.75, -3.2, 0.22, true, 0);
  buildCrate(-3.5, 8.5, 0.26, false, 0);
  buildCrate(3.5, -8.5, -0.26, false, 1);

  // ---------- Spawn gates ----------
  function buildGate(z, color, label, colorMat, basicMat) {
    const g = new THREE.Group(); g.position.set(0, 0, z); scene.add(g);
    for (const sx of [-1, 1]) {
      add(g, rbox(1.0, 6.2, 1.3, 0.16), M.dark, sx * 4.2, 3.1, 0);
      add(g, rbox(0.66, 5.3, 0.32, 0.08), M.metal, sx * 4.2, 3.2, 0.66);
      add(g, new THREE.BoxGeometry(0.16, 4.6, 0.08), colorMat, sx * 4.2, 3.0, 0.85, { cast: false });
      add(g, rbox(1.3, 0.55, 1.6, 0.1), M.metal, sx * 4.2, 0.28, 0);
      add(g, new THREE.BoxGeometry(0.5, 0.18, 0.7), M.amber, sx * 4.2, 6.32, 0, { cast: false });
    }
    add(g, rbox(9.4, 1.0, 1.4, 0.18), M.dark, 0, 6.0, 0);
    add(g, rbox(8.2, 0.55, 0.4, 0.1), M.metal, 0, 6.0, 0.69);
    add(g, new THREE.BoxGeometry(7.4, 0.16, 0.08), colorMat, 0, 6.0, 0.92, { cast: false });
    add(g, new THREE.BoxGeometry(7.4, 0.06, 0.08), colorMat, 0, 5.65, 0.92, { cast: false });
    add(g, new THREE.BoxGeometry(7.4, 0.06, 0.08), colorMat, 0, 6.35, 0.92, { cast: false });
    // portal energy sheet
    const tex = makeGateTexture(color, label);
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 4.9), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.88, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    sheet.position.set(0, 3.15, 0.15); g.add(sheet); g.userData.sheet = sheet;
    // gate emblem
    add(g, new THREE.TorusGeometry(0.62, 0.11, 10, 6), colorMat, 0, 7.25, 0.1, { rz: Math.PI / 6, cast: false });
    add(g, new THREE.OctahedronGeometry(0.36, 0), basicMat, 0, 7.25, 0.18, { rz: Math.PI / 4, cast: false });
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    sp.position.set(0, 3.2, 0.35); sp.scale.set(13, 9, 1); g.add(sp);
    return g;
  }
  const gateCyan = buildGate(21.2, '#22e6ff', 'ALPHA', M.cyan, cyanBasic);
  const gateMag = buildGate(-21.2, '#ff2e7a', 'OMEGA', M.magenta, magentaBasic);
  gateMag.rotation.y = Math.PI;
  // gate lights sit just inside the pylons so they wash across the spawn pads
  const gl1 = new THREE.PointLight(0x22c8ff, 65, 20, 2); gl1.position.set(0, 4.4, 18.6); scene.add(gl1);
  const gl2 = new THREE.PointLight(0xff2e7a, 65, 20, 2); gl2.position.set(0, 4.4, -18.6); scene.add(gl2);

  // spawn pad decals
  const padMatC = new THREE.MeshBasicMaterial({ color: CYAN, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const padMatM = new THREE.MeshBasicMaterial({ color: MAGENTA, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  for (const [z, mat] of [[15.5, padMatC], [-15.5, padMatM]]) {
    add(scene, new THREE.RingGeometry(3.2, 3.34, 64), mat, 0, 0.032, z, { rx: -Math.PI / 2, cast: false, receive: false });
    add(scene, new THREE.RingGeometry(2.55, 2.62, 64), mat, 0, 0.032, z, { rx: -Math.PI / 2, cast: false, receive: false });
    for (let i = 0; i < 4; i++) {
      const a = i * TAU / 4 + Math.PI / 4;
      add(scene, new THREE.BoxGeometry(0.12, 0.02, 0.8), mat, Math.cos(a) * 2.9, 0.034, z + Math.sin(a) * 2.9, { ry: -a, rx: 0, cast: false, receive: false });
    }
  }

  // ---------- Pylons, flags, billboards ----------
  const pylonGlows = [];
  for (let i = 0; i < 8; i++) {
    const a = i * TAU / 8 + Math.PI / 8;
    if (Math.abs(Math.cos(a)) > 0.98) continue; // gate occupies the two poles
    const px = Math.cos(a) * 20.95, pz = Math.sin(a) * 20.95;
    const g = new THREE.Group(); g.position.set(px, 0, pz); g.rotation.y = -a + Math.PI / 2; scene.add(g);
    const mag = pz < 0;
    add(g, rbox(1.3, 0.5, 1.5, 0.1), M.metal, 0, 0.25, 0);
    add(g, rbox(0.86, 5.3, 0.8, 0.14), M.dark, 0, 3.0, 0);
    add(g, rbox(1.0, 0.42, 0.96, 0.08), M.metal, 0, 5.62, 0);
    add(g, new THREE.BoxGeometry(0.11, 4.1, 0.06), mag ? M.magenta : M.cyan, 0, 3.0, 0.43, { cast: false });
    add(g, new THREE.BoxGeometry(0.11, 4.1, 0.06), mag ? M.magenta : M.cyan, 0, 3.0, -0.43, { cast: false });
    add(g, new THREE.BoxGeometry(0.55, 0.55, 0.06), M.blue, 0, 1.4, 0.42, { ry: 0 });
    add(g, new THREE.OctahedronGeometry(0.22, 0), mag ? M.magenta : M.cyan, 0, 1.4, 0.49, { cast: false });
    add(g, new THREE.CylinderGeometry(0.12, 0.2, 0.75, 10), M.metal, 0, 6.2, 0);
    const orb = add(g, new THREE.SphereGeometry(0.27, 16, 12), mag ? M.magenta : M.cyan, 0, 6.72, 0, { cast: false });
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: mag ? MAGENTA : CYAN, transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false }));
    sp.position.set(0, 6.72, 0); sp.scale.set(4.8, 4.8, 1); g.add(sp); pylonGlows.push(sp);
  }

  // Team banners on tall masts
  const flags = [];
  for (const [fx, fz, col, text, flip] of [[-17.6, 11.4, CYAN, 'ALPHA', 0], [17.6, 11.4, CYAN, 'NOVA', 1], [-17.6, -11.4, MAGENTA, 'OMEGA', 0], [17.6, -11.4, MAGENTA, 'FRAG', 1]]) {
    const g = new THREE.Group(); g.position.set(fx, 0, fz); scene.add(g);
    add(g, new THREE.CylinderGeometry(0.11, 0.16, 10.2, 8), M.metal, 0, 5.1, 0);
    add(g, new THREE.CylinderGeometry(0.3, 0.42, 0.45, 8), M.dark, 0, 0.22, 0);
    add(g, new THREE.CylinderGeometry(1.1, 0.12, 0.5, 8), M.dark, 0, 10.35, 0);
    const flagMat = new THREE.MeshStandardMaterial({ map: makeBannerTexture(text, col, flip), side: THREE.DoubleSide, roughness: 0.8, metalness: 0.1 });
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 4.2, 8, 14), flagMat);
    flag.position.set(1.05, 8.0, 0); flag.castShadow = true; g.add(flag);
    g.rotation.y = fx < 0 ? 0.45 : -0.45;
    flags.push({ mesh: flag, base: flag.geometry.attributes.position.array.slice(), phase: flags.length * 1.7 });
  }

  const billboards = [];
  function addBillboard(opts, x, y, z, rotY, w, h, glowCol) {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rotY; scene.add(g);
    add(g, rbox(w + 0.7, h + 0.7, 0.34, 0.12), M.dark, 0, 0, -0.2, { cast: false });
    add(g, rbox(w + 0.94, 0.24, 0.5, 0.08), M.metal, 0, h / 2 + 0.44, -0.14, { cast: false });
    add(g, rbox(w + 0.94, 0.24, 0.5, 0.08), M.metal, 0, -h / 2 - 0.44, -0.14, { cast: false });
    add(g, rbox(0.3, h + 0.85, 0.5, 0.08), M.blue, -w / 2 - 0.5, 0, -0.14, { cast: false });
    add(g, rbox(0.3, h + 0.85, 0.5, 0.08), M.blue, w / 2 + 0.5, 0, -0.14, { cast: false });
    add(g, new THREE.BoxGeometry(w + 0.8, 0.07, 0.07), new THREE.MeshBasicMaterial({ color: glowCol, toneMapped: false }), 0, h / 2 + 0.44, 0.13, { cast: false });
    const mat = new THREE.MeshBasicMaterial({ map: makeBillboardTexture(opts), toneMapped: false, fog: false });
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); screen.position.z = 0.02; g.add(screen);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: glowCol, transparent: true, opacity: 0.26, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    halo.position.set(0, 0, -0.6); halo.scale.set(w * 1.45, h * 2.0, 1); g.add(halo);
    billboards.push({ g, screen, halo });
    return g;
  }
  addBillboard({ title: 'NOVA FRAG', sub: '2V2 WORLD ARENA  //  LIVE FROM THE NEON RIFT', a: '#22e6ff', b: '#ff2e7a', variant: 0 }, 0, 10.6, -29.5, 0, 16.5, 6.4, 0x3fd8ff);
  addBillboard({ title: 'VANGUARD', sub: 'VX-9 PULSE RIFLE  //  HOLD THE LINE', kicker: 'HERO DOSSIER 01', a: '#22e6ff', b: '#ffb238', variant: 1 }, -28.5, 7.8, 1.5, Math.PI / 2, 13.5, 5.3, 0x22e6ff);
  addBillboard({ title: 'OVERDRIVE', sub: 'CHARGE. SURGE. OBLITERATE.', kicker: 'SIGNATURE ABILITY', a: '#ff2e7a', b: '#ffb238', variant: 2 }, 28.5, 7.8, 1.5, -Math.PI / 2, 13.5, 5.3, 0xff2e7a);
  addBillboard({ title: 'NEON RIFT', sub: 'SEASON 01  //  OWN THE ARENA', kicker: 'NEXUS ARENA  //  SECTOR 07', a: '#8c6bff', b: '#22e6ff', variant: 3 }, 0, 9.8, 29.5, Math.PI, 15.0, 5.8, 0x8c6bff);

  // ---------- Floating holo scoreboard ----------
  const board = makeBoardCanvas();
  const boardGroup = new THREE.Group(); boardGroup.position.set(0, 8.2, 0.4); scene.add(boardGroup);
  const boardMat = new THREE.MeshBasicMaterial({ map: board.texture, transparent: true, toneMapped: false, fog: false, side: THREE.FrontSide, depthWrite: false });
  const boardFront = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 2.12), boardMat); boardFront.position.z = 0.06; boardGroup.add(boardFront);
  const boardBack = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 2.12), boardMat); boardBack.position.z = -0.06; boardBack.rotation.y = Math.PI; boardGroup.add(boardBack);
  // floating frame rails
  add(boardGroup, rbox(7.25, 0.1, 0.2, 0.04), M.metal, 0, 1.15, 0, { cast: false });
  add(boardGroup, rbox(7.25, 0.1, 0.2, 0.04), M.metal, 0, -1.15, 0, { cast: false });
  add(boardGroup, rbox(0.1, 2.3, 0.2, 0.04), M.metal, -3.58, 0, 0, { cast: false });
  add(boardGroup, rbox(0.1, 2.3, 0.2, 0.04), M.metal, 3.58, 0, 0, { cast: false });
  add(boardGroup, new THREE.BoxGeometry(0.5, 0.06, 0.25), M.cyan, -2.8, 1.24, 0, { cast: false });
  add(boardGroup, new THREE.BoxGeometry(0.5, 0.06, 0.25), M.magenta, 2.8, 1.24, 0, { cast: false });
  const boardGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x4fc3ff, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  boardGlow.scale.set(11, 5.5, 1); boardGroup.add(boardGlow);
  boardGlow.position.z = -0.4;

  // ---------- Pickup pads ----------
  const pickups = [];
  for (const px of [-16.4, 16.4]) {
    const g = new THREE.Group(); g.position.set(px, 0, 0); scene.add(g);
    add(g, new THREE.CylinderGeometry(1.05, 1.22, 0.16, 24), M.metal, 0, 0.08, 0, { cast: false });
    add(g, new THREE.TorusGeometry(0.86, 0.055, 8, 40), M.cyan, 0, 0.2, 0, { rx: Math.PI / 2, cast: false });
    add(g, new THREE.TorusGeometry(0.64, 0.03, 6, 36), M.whiteGlow, 0, 0.23, 0, { rx: Math.PI / 2, cast: false });
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x6dffb0, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const field = add(g, new THREE.CylinderGeometry(0.48, 0.62, 1.5, 20, 1, true), ringMat, 0, 1.0, 0, { cast: false, receive: false });
    const orb = new THREE.Group(); orb.position.y = 1.05; g.add(orb);
    const cellMat = new THREE.MeshStandardMaterial({ color: 0x8fffc4, emissive: 0x3dffa0, emissiveIntensity: 3.2, metalness: 0.3, roughness: 0.15 });
    add(orb, rbox(0.34, 0.5, 0.34, 0.1), cellMat, 0, 0, 0, { cast: false });
    add(orb, rbox(0.72, 0.16, 0.2, 0.06), M.pale, 0, 0.04, 0, { cast: false });
    add(orb, new THREE.OctahedronGeometry(0.13, 0), M.whiteGlow, 0, 0.37, 0, { cast: false });
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x5cffae, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    sp.scale.set(2.3, 2.3, 1); sp.position.y = 0.3; orb.add(sp);
    g.visible = true;
    pickups.push({ group: g, orb, ringMat, sp, x: px, z: 0, active: true, respawn: 0, baseY: 1.05 });
  }

  // ---------- Floating shards and spectator drones ----------
  const shardMat = new THREE.MeshStandardMaterial({ color: 0x1b2744, metalness: 0.9, roughness: 0.25 });
  const crystalMats = [
    new THREE.MeshStandardMaterial({ color: 0x6ff3ff, emissive: CYAN, emissiveIntensity: 2.8, roughness: 0.2, metalness: 0.3 }),
    new THREE.MeshStandardMaterial({ color: 0xff8fb6, emissive: MAGENTA, emissiveIntensity: 2.8, roughness: 0.2, metalness: 0.3 }),
    new THREE.MeshStandardMaterial({ color: 0xffd28a, emissive: AMBER, emissiveIntensity: 2.4, roughness: 0.2, metalness: 0.3 }),
  ];
  const shards = [];
  for (let i = 0; i < 12; i++) {
    const g = new THREE.Group();
    const r = 12.5 + rnd() * 7.2, a = rnd() * TAU, y = 4.8 + rnd() * 6.4;
    g.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
    const core = add(g, new THREE.OctahedronGeometry(0.42 + rnd() * 0.52, 0), shardMat, 0, 0, 0, { cast: false });
    core.scale.set(1, 1.7 + rnd() * 0.8, 1);
    const vein = add(g, new THREE.OctahedronGeometry(0.2 + rnd() * 0.15, 0), crystalMats[i % 3], 0, 0, 0, { cast: false });
    vein.scale.set(1, 2.4, 1);
    g.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
    scene.add(g); shards.push({ g, baseY: y, phase: rnd() * TAU, speed: 0.1 + rnd() * 0.18 });
  }

  const drones = [];
  for (let i = 0; i < 4; i++) {
    const g = new THREE.Group();
    add(g, rbox(0.72, 0.26, 0.92, 0.1), M.dark, 0, 0, 0, { cast: false });
    add(g, rbox(0.46, 0.14, 0.52, 0.06), i % 2 ? M.magenta : M.cyan, 0, 0.16, 0, { cast: false });
    add(g, new THREE.SphereGeometry(0.13, 10, 8), M.amber, 0, -0.02, -0.5, { cast: false });
    const rotors = [];
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      add(g, new THREE.CylinderGeometry(0.05, 0.05, 0.5, 6), M.metal, sx * 0.42, 0.05, sz * 0.42, { rz: Math.PI / 2, cast: false });
      const rotor = add(g, new THREE.TorusGeometry(0.26, 0.035, 6, 18), M.blue, sx * 0.68, 0.11, sz * 0.45, { rx: Math.PI / 2, cast: false });
      rotors.push(rotor);
    }
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: i % 2 ? MAGENTA : CYAN, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }));
    sp.scale.set(1.5, 1.5, 1); sp.position.set(0, -0.1, -0.55); g.add(sp);
    scene.add(g);
    drones.push({ g, rotors, radius: 8.5 + i * 1.9, height: 6.2 + (i % 2) * 1.7, speed: 0.22 + i * 0.06, phase: i * 1.8, tilt: 0 });
  }

  // ---------- Ambient particles ----------
  const moteCount = 180;
  const motePos = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    const a = rnd() * TAU, r = 2.5 + Math.sqrt(rnd()) * 19, y = 0.3 + rnd() * 8.5;
    motePos[i * 3] = Math.cos(a) * r; motePos[i * 3 + 1] = y; motePos[i * 3 + 2] = Math.sin(a) * r;
  }
  const moteGeo = new THREE.BufferGeometry(); moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const motes = new THREE.Points(moteGeo, new THREE.PointsMaterial({ map: glowTex, color: 0x9bdcff, size: 0.23, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true }));
  motes.frustumCulled = false; scene.add(motes);

  // Big slow halo rings above the arena
  const haloGroup = new THREE.Group(); haloGroup.position.y = 14.5; scene.add(haloGroup);
  add(haloGroup, new THREE.TorusGeometry(19.5, 0.075, 8, 128), M.cyan, 0, 0, 0, { rx: Math.PI / 2, rz: 0, cast: false, receive: false });
  add(haloGroup, new THREE.TorusGeometry(16.5, 0.055, 8, 128), M.magenta, 0, 0.9, 0, { rx: Math.PI / 2, rz: 0, cast: false, receive: false });
  add(haloGroup, new THREE.TorusGeometry(22.5, 0.09, 8, 128), M.blue, 0, -0.7, 0, { rx: Math.PI / 2, rz: 0, cast: false, receive: false });
  haloGroup.rotation.z = 0.08; haloGroup.rotation.x = 0.04;

  // Collision helpers for the rest of the game.
  const raycaster = new THREE.Raycaster();
  const proxySet = proxies;

  function raycast(origin, dir, maxDist = 90) {
    let best = null;
    raycaster.set(origin, dir); raycaster.far = maxDist;
    const hits = raycaster.intersectObjects(proxySet, false);
    if (hits.length) best = { distance: hits[0].distance, point: hits[0].point.clone(), kind: 'cover' };
    if (dir.y < -1e-4 && origin.y > 0) {
      const t = -origin.y / dir.y;
      if (t > 0.02 && t < maxDist && (!best || t < best.distance)) {
        best = { distance: t, point: new THREE.Vector3(origin.x + dir.x * t, 0, origin.z + dir.z * t), kind: 'ground' };
      }
    }
    return best;
  }

  const tmpV = new THREE.Vector3();
  function update(dt, time) {
    sky.rotation.y += dt * 0.0025;
    skyline.rotation.y += dt * 0.0012;
    planet.rotation.y += dt * 0.004;
    // core animation
    crystal.rotation.y += dt * 0.55;
    crystal.position.y = 2.38 + Math.sin(time * 1.15) * 0.08;
    ringA.rotation.set(Math.PI / 2 + Math.sin(time * 0.45) * 0.3, time * 0.55, 0);
    ringB.rotation.set(Math.PI / 2 + Math.cos(time * 0.38) * 0.42, -time * 0.42, 0.4);
    ringC.rotation.set(Math.PI / 2 + Math.sin(time * 0.3 + 1.2) * 0.22, time * 0.72, 0);
    coreGlow.material.opacity = 0.58 + Math.sin(time * 2.1) * 0.09;
    coreLight.intensity = 70 + Math.sin(time * 2.4) * 14;
    wellMat.opacity = 0.24 + Math.sin(time * 1.8) * 0.06;
    for (const s of coreShards) {
      s.a += dt * 0.35;
      s.mesh.position.set(Math.cos(s.a) * s.r, s.y + Math.sin(time * 1.1 + s.a) * 0.16, Math.sin(s.a) * s.r);
      s.mesh.rotation.y += dt * 1.3; s.mesh.rotation.x += dt * 0.4;
    }
    // pickups animate even when inactive (the group is hidden)
    for (const p of pickups) {
      if (!p.active) continue;
      p.orb.rotation.y += dt * 1.25;
      p.orb.position.y = p.baseY + Math.sin(time * 2.2 + p.x) * 0.13;
      p.ringMat.opacity = 0.42 + Math.sin(time * 3 + p.x) * 0.15;
    }
    // flags ripple gently
    for (const f of flags) {
      const pos = f.mesh.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const bx = f.base[i * 3], by = f.base[i * 3 + 1];
        const k = (bx + 0.85) / 1.7;
        pos.setZ(i, Math.sin(time * 2.6 + by * 1.1 + f.phase) * 0.28 * k + Math.sin(time * 1.7 + bx * 2 + f.phase) * 0.1 * k);
      }
      pos.needsUpdate = true;
      f.mesh.geometry.computeVertexNormals();
    }
    for (const s of shards) {
      s.g.position.y = s.baseY + Math.sin(time * 0.45 + s.phase) * 0.55;
      s.g.rotation.y += dt * 0.16;
      s.g.rotation.x += dt * 0.07;
    }
    for (const d of drones) {
      const a = time * d.speed + d.phase;
      const px = Math.cos(a) * d.radius, pz = Math.sin(a) * d.radius * 0.82;
      d.g.position.set(px, d.height + Math.sin(time * 1.3 + d.phase) * 0.35, pz);
      d.g.rotation.y = -a - Math.PI / 2;
      d.g.rotation.z = Math.sin(time * 1.1 + d.phase) * 0.08;
      for (let i = 0; i < d.rotors.length; i++) d.rotors[i].rotation.z += dt * (26 + i * 3);
    }
    motes.rotation.y += dt * 0.018;
    haloGroup.rotation.y += dt * 0.035;
    haloGroup.position.y = 14.5 + Math.sin(time * 0.5) * 0.25;
    for (let i = 0; i < pylonGlows.length; i++) pylonGlows[i].material.opacity = 0.55 + Math.sin(time * 1.7 + i * 1.3) * 0.14;
    gateCyan.userData.sheet.material.opacity = 0.8 + Math.sin(time * 2.2) * 0.08;
    gateMag.userData.sheet.material.opacity = 0.8 + Math.sin(time * 2.2 + 1.4) * 0.08;
    arcMatCyan.opacity = 0.72 + Math.sin(time * 1.6) * 0.16;
    arcMatMag.opacity = 0.72 + Math.sin(time * 1.6 + 2.1) * 0.16;
    boardGroup.position.y = 8.2 + Math.sin(time * 0.8) * 0.08;
    boardGroup.rotation.z = Math.sin(time * 0.55) * 0.012;
    planet.position.y = 31 + Math.sin(time * 0.12) * 0.6;
    if (thruster) thruster.material.opacity = 0.5 + Math.sin(time * 2.6) * 0.1;
  }

  function resetPickups() {
    for (const p of pickups) { p.active = true; p.respawn = 0; p.group.visible = true; }
  }
  function setPickupActive(p, active) {
    p.active = active; p.group.visible = active;
  }
  function updateScoreboard(s0, s1, timeStr) { board.draw({ s0, s1, time: timeStr }); }

  return {
    boxes, circles, boundaryRadius: 20.0, pickups, glowTex, skyTexture,
    floorY: 0,
    raycast, update, resetPickups, setPickupActive, updateScoreboard,
  };
}
