// NOVA FRAG — 2v2 hero arena shooter.
// Game orchestration: rendering pipeline, match flow, player controller, bot AI, HUD.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { createWorld } from './arena.js';
import { createHero, updateHero, triggerMuzzleFlash, HERO_STYLES } from './characters.js';
import { AudioEngine } from './audio.js';
import { createFx } from './fx.js';

/* ==========================================================================
   Helpers & constants
   ========================================================================== */
const $ = id => document.getElementById(id);
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, lambda, dt) => a + (b - a) * (1 - Math.exp(-lambda * dt));
const rnd = (a = 1, b = 0) => b + Math.random() * (a - b);
const wrapAngle = a => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
const dampAngle = (cur, target, lambda, dt) => cur + wrapAngle(target - cur) * (1 - Math.exp(-lambda * dt));
const teamColor = team => (team === 'alpha' ? 0x25e6ff : 0xff2e7a);
const formatTime = s => { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

const SCORE_TO_WIN = 10;
const MATCH_TIME = 180;
const RESPAWN_TIME = 4.0;
const PLAYER_RADIUS = 0.52;
const GRAVITY = 24;
const DASH_CD = 2.4, DASH_TIME = 0.17, DASH_SPEED = 30;
const PULSE_CD = 7.0, PULSE_RADIUS = 4.8, PULSE_FUSE = 1.25;
const OD_DURATION = 7.5;
const PLAYER_GUN = { mag: 28, interval: 0.112, reload: 1.35, damage: 14, headMult: 1.5, spread: 0.0055, odInterval: 0.06, odDamage: 12 };
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];
const TOTAL_UPGRADES = 20;

const UPGRADE_DEFS = [
  { id: 'damage', tag: 'DAMAGE', name: 'PLASMA CORE', desc: 'Overcharged pulse rounds. Every level adds +9% rifle damage and a touch more headshot power.', max: 5, costs: [80, 140, 220, 330, 470],
    icon: '<path d="M18 3 7 18h7l-2 11 12-16h-7Z" fill="currentColor"/>' },
  { id: 'rate', tag: 'FIRE RATE', name: 'CYCLER COILS', desc: 'Faster capacitor cycling. Every level adds +6% fire rate for both normal fire and Overdrive.', max: 5, costs: [80, 140, 220, 330, 470],
    icon: '<path d="M5 8l8 8-8 8M15 8l8 8-8 8M26 8v16" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>' },
  { id: 'mag', tag: 'MAGAZINE', name: 'EXTENDED CELL', desc: 'A denser ammo cell. Every level adds +4 rounds to the magazine before reloading.', max: 5, costs: [70, 120, 190, 280, 400],
    icon: '<rect x="8" y="4" width="16" height="24" rx="3" fill="none" stroke="currentColor" stroke-width="2.6"/><path d="M12 10h8M12 15h8M12 20h8" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>' },
  { id: 'handling', tag: 'HANDLING', name: 'STABILIZER', desc: 'Tighter tolerances and faster swaps. Every level cuts reload time by 7% and spread by 6%.', max: 5, costs: [70, 120, 190, 280, 400],
    icon: '<circle cx="16" cy="16" r="9" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="16" cy="16" r="3.2" fill="currentColor"/><path d="M16 3v5M16 24v5M3 16h5M24 16h5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>' },
];

const params = new URLSearchParams(location.search);
const touchOverride = params.get('touch') === '1' ? true : params.get('touch') === '0' ? false : null;
const qualityOverride = ['performance', 'high', 'ultra', 'auto'].includes(params.get('quality')) ? params.get('quality') : null;

/* ==========================================================================
   DOM
   ========================================================================== */
const els = {
  stage: $('stage'), hud: $('hud'), menu: $('menu'), pause: $('pause'), gameover: $('gameover'),
  howto: $('howto'), settings: $('settings'), loader: $('loader'),
  scoreAlpha: $('scoreAlpha'), scoreOmega: $('scoreOmega'), matchTimer: $('matchTimer'),
  pipA1: $('pipA1'), pipA2: $('pipA2'), pipO1: $('pipO1'), pipO2: $('pipO2'),
  hullTotal: $('hullTotal'), shieldFill: $('shieldFill'), shieldVal: $('shieldVal'),
  healthFill: $('healthFill'), healthVal: $('healthVal'), healthBar: $('healthFill')?.parentElement,
  spawnChip: $('spawnChip'), overdriveChip: $('overdriveChip'),
  killFeed: $('killFeed'), radar: $('radarCanvas'),
  abDash: $('abDash'), abPulse: $('abPulse'), abSuper: $('abSuper'), dashCool: $('dashCool'), pulseCool: $('pulseCool'),
  superFill: $('superFill'), superPct: $('superPct'),
  weaponCard: $('weaponCard'), weaponMode: $('weaponMode'), weaponName: $('weaponName'), weaponTier: $('weaponTier'), reloadHint: $('reloadHint'),
  ammoNow: $('ammoNow'), ammoMax: $('ammoMax'), magBar: $('magBar'), reloadFill: $('reloadFill'), reloadTrack: $('reloadTrack'),
  crosshair: $('crosshair'), aimTag: $('aimTag'), hitmarker: $('hitmarker'), nameplates: $('nameplates'), dmgLayer: $('dmgLayer'),
  announce: $('announce'), announceKicker: $('announceKicker'), announceTitle: $('announceTitle'), announceSub: $('announceSub'),
  respawn: $('respawn'), respawnArc: $('respawnArc'), respawnCount: $('respawnCount'),
  lowHealth: $('lowHealth'), damageVignette: $('damageVignette'), whiteFlash: $('whiteFlash'),
  mobileAmmo: $('mobileAmmo'), btnFire: $('btnFire'), btnAim: $('btnAim'), fireStick: $('fireStick'), btnJump: $('btnJump'), btnDash: $('btnDash'), btnPulse: $('btnPulse'),
  btnSuper: $('btnSuper'), superRing: $('superRing'), btnPauseMobile: $('btnPauseMobile'),
  joyZone: $('joyZone'), joyBase: $('joyBase'), joyStick: $('joyStick'), lookZone: $('lookZone'),
  goKicker: $('goKicker'), goTitle: $('goTitle'), goA: $('goA'), goO: $('goO'), goReward: $('goReward'),
  goMvpName: $('goMvpName'), statKills: $('statKills'), statDamage: $('statDamage'), statAccuracy: $('statAccuracy'),
  statHeadshots: $('statHeadshots'), statStreak: $('statStreak'), statTime: $('statTime'),
  pauseA: $('pauseA'), pauseO: $('pauseO'),
  qualityGrid: $('qualityGrid'), qualityNote: $('qualityNote'), sensRange: $('sensRange'), sensLabel: $('sensLabel'),
  volRange: $('volRange'), volLabel: $('volLabel'), btnAssist: $('btnAssist'), btnInk: $('btnInk'), btnMenuSound: $('btnMenuSound'),
  armory: $('armory'), armoryGrid: $('armoryGrid'), armoryCores: $('armoryCores'), armoryBank: $('armoryBank'),
  armoryTierName: $('armoryTierName'), armoryTierFill: $('armoryTierFill'), armoryTierSub: $('armoryTierSub'), armoryStats: $('armoryStats'),
  menuCores: $('menuCores'),
};
const W0 = () => window.innerWidth, H0 = () => window.innerHeight;

/* ==========================================================================
   Settings
   ========================================================================== */
const SETTINGS_KEY = 'novafrag.settings.v1';
const settings = { quality: 'auto', sensitivity: 1, volume: 0.7, muted: false, assist: true, ink: true };
try {
  const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
  if (saved && typeof saved === 'object') {
    if (['auto', 'performance', 'high', 'ultra'].includes(saved.quality)) settings.quality = saved.quality;
    if (Number.isFinite(saved.sensitivity)) settings.sensitivity = clamp(saved.sensitivity, 0.3, 2.2);
    if (Number.isFinite(saved.volume)) settings.volume = clamp(saved.volume, 0, 1);
    if (typeof saved.muted === 'boolean') settings.muted = saved.muted;
    if (typeof saved.assist === 'boolean') settings.assist = saved.assist;
    if (typeof saved.ink === 'boolean') settings.ink = saved.ink;
  }
} catch { /* storage unavailable */ }
if (qualityOverride) settings.quality = qualityOverride;
function saveSettings() { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* ignore */ } }

/* ==========================================================================
   Profile: Cores + persistent weapon upgrades
   ========================================================================== */
const PROFILE_KEY = 'novafrag.profile.v1';
const profile = { cores: 150, upgrades: { damage: 0, rate: 0, mag: 0, handling: 0 } };
try {
  const saved = JSON.parse(localStorage.getItem(PROFILE_KEY) || 'null');
  if (saved && typeof saved === 'object') {
    if (Number.isFinite(saved.cores)) profile.cores = Math.max(0, Math.floor(saved.cores));
    if (saved.upgrades && typeof saved.upgrades === 'object') {
      for (const def of UPGRADE_DEFS) {
        const lv = saved.upgrades[def.id];
        if (Number.isFinite(lv)) profile.upgrades[def.id] = clamp(Math.floor(lv), 0, def.max);
      }
    }
  }
} catch { /* storage unavailable */ }
function saveProfile() { try { localStorage.setItem(PROFILE_KEY, JSON.stringify(profile)); } catch { /* ignore */ } }

function computeGun(up = profile.upgrades) {
  const dmgMul = 1 + 0.09 * (up.damage || 0);
  const rateMul = 1 + 0.06 * (up.rate || 0);
  const reloadMul = 1 - 0.07 * (up.handling || 0);
  const spreadMul = 1 - 0.06 * (up.handling || 0);
  return {
    mag: Math.round(PLAYER_GUN.mag + 4 * (up.mag || 0)),
    interval: PLAYER_GUN.interval / rateMul,
    reload: PLAYER_GUN.reload * reloadMul,
    damage: PLAYER_GUN.damage * dmgMul,
    headMult: PLAYER_GUN.headMult + 0.02 * (up.damage || 0),
    spread: PLAYER_GUN.spread * spreadMul,
    odInterval: PLAYER_GUN.odInterval / rateMul,
    odDamage: PLAYER_GUN.odDamage * dmgMul,
  };
}
let gun = computeGun();
function weaponLevelTotal(up = profile.upgrades) {
  let t = 0;
  for (const def of UPGRADE_DEFS) t += up[def.id] || 0;
  return t;
}
function weaponTier(up = profile.upgrades) {
  const total = weaponLevelTotal(up);
  return { total, tier: 1 + Math.min(4, Math.floor(total / 5)), nextAt: (Math.floor(total / 5) + 1) * 5 };
}
function tierLabel(tier = weaponTier().tier) { return 'MK ' + ROMAN[clamp(tier, 1, 5) - 1]; }
function applyGunUpgradeToPlayer() {
  gun = computeGun();
  if (!player) return;
  const prevMax = player.magSize;
  player.magSize = gun.mag;
  if (player.ammo > player.magSize) player.ammo = player.magSize;
  else if (player.magSize > prevMax) player.ammo = Math.min(player.magSize, player.ammo + (player.magSize - prevMax));
  if (player.reloadTimer > 0) player.reloadTimer = Math.min(player.reloadTimer, gun.reload);
}

/* ==========================================================================
   GPU probe, renderer, scene, camera
   ========================================================================== */
function probeGpu() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2', { failIfMajorPerformanceCaveat: false }) || c.getContext('webgl');
    if (!gl) return { name: 'WebGL unavailable', software: true };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || 'Unknown GPU');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return { name, software: /swiftshader|llvmpipe|softpipe|software|basic render|swangle/i.test(name) };
  } catch { return { name: 'Unknown GPU', software: false }; }
}
const gpu = probeGpu();

const renderer = new THREE.WebGLRenderer({ antialias: !gpu.software, powerPreference: 'high-performance', alpha: false, stencil: false });
renderer.setClearColor(0x050814, 1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.domElement.setAttribute('tabindex', '0');
renderer.domElement.setAttribute('aria-label', 'NOVA FRAG arena viewport');
els.stage.appendChild(renderer.domElement);
const canvasEl = renderer.domElement;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x070c1e, 0.0095);
const camera = new THREE.PerspectiveCamera(74, W0() / H0(), 0.08, 420);
camera.rotation.order = 'YXZ';

const hemi = new THREE.HemisphereLight(0x9cbcff, 0x0b1024, 1.25);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xcfe2ff, 2.15);
sun.position.set(14, 26, 11);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -26; sun.shadow.camera.right = 26;
sun.shadow.camera.top = 26; sun.shadow.camera.bottom = -26;
sun.shadow.camera.near = 2; sun.shadow.camera.far = 80;
sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.035;
scene.add(sun); scene.add(sun.target);
const rim = new THREE.DirectionalLight(0x7a5cff, 0.9);
rim.position.set(-12, 9, -14);
scene.add(rim);

const world = createWorld(scene, renderer);
const fx = createFx(scene, world.glowTex);
const audio = new AudioEngine();
audio.volume = settings.volume; audio.muted = settings.muted;

try {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromEquirectangular(world.skyTexture);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.55;
  pmrem.dispose();
} catch { /* env map is optional */ }

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));

/* ---- Comic ink pass: Borderlands-inspired depth/tone ink lines + cel color grade ---- */
const InkShader = {
  name: 'ComicInkShader',
  uniforms: {
    tDiffuse: { value: null }, tDepth: { value: null },
    uRes: { value: new THREE.Vector2(1280, 720) }, uNear: { value: 0.08 }, uFar: { value: 420 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform vec2 uRes;
    uniform float uNear;
    uniform float uFar;
    varying vec2 vUv;
    #include <packing>

    float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
    float viewDist(vec2 uv) {
      float d = texture2D(tDepth, uv).x;
      if (d >= 0.99995) return uFar * 1.8;
      return -perspectiveDepthToViewZ(d, uNear, uFar);
    }

    void main() {
      vec3 col = texture2D(tDiffuse, vUv).rgb;
      vec2 px = 1.0 / uRes;
      vec2 o = px * 1.15 * max(1.0, uRes.y / 1080.0);

      // Depth gradient -> silhouettes + creases
      float dC = viewDist(vUv);
      float dL = viewDist(vUv - vec2(o.x, 0.0));
      float dR = viewDist(vUv + vec2(o.x, 0.0));
      float dU = viewDist(vUv + vec2(0.0, o.y));
      float dD = viewDist(vUv - vec2(0.0, o.y));
      float dUL = viewDist(vUv + vec2(-o.x, o.y));
      float dUR = viewDist(vUv + vec2(o.x, o.y));
      float dDL = viewDist(vUv + vec2(-o.x, -o.y));
      float dDR = viewDist(vUv + vec2(o.x, -o.y));

      float gx = (dL + 0.5 * (dUL + dDL)) - (dR + 0.5 * (dUR + dDR));
      float gy = (dU + 0.5 * (dUL + dUR)) - (dD + 0.5 * (dDL + dDR));
      float grad = sqrt(gx * gx + gy * gy) * 0.25;
      float nearD = max(0.3, min(dC, min(min(dL, dR), min(dU, dD))));
      float edge = smoothstep(0.045, 0.17, grad / nearD);

      float lap = (abs(dL + dR - 2.0 * dC) + abs(dU + dD - 2.0 * dC)) * 0.5;
      float crease = smoothstep(0.07, 0.26, lap / max(dC, 0.5));

      // Tone edges -> graphic interior linework
      vec3 cL = texture2D(tDiffuse, vUv - vec2(o.x, 0.0)).rgb;
      vec3 cR = texture2D(tDiffuse, vUv + vec2(o.x, 0.0)).rgb;
      vec3 cU = texture2D(tDiffuse, vUv + vec2(0.0, o.y)).rgb;
      vec3 cD = texture2D(tDiffuse, vUv - vec2(0.0, o.y)).rgb;
      float lEdge = abs(luma(cL) - luma(cR)) + abs(luma(cU) - luma(cD));
      float lSum = luma(cL) + luma(cR) + luma(cU) + luma(cD) + 0.25;
      float inkL = smoothstep(0.24, 0.78, lEdge / lSum) * 0.6;

      float ink = clamp(max(edge, max(crease * 0.75, inkL)), 0.0, 1.0);

      // Saturated comic grade with cel-like luminance banding
      vec3 g = max(col, vec3(0.0));
      float L0 = max(luma(g), 1e-4);
      g = mix(vec3(L0), g, 1.34);
      g *= 1.04;
      float L1 = max(luma(g), 1e-4);
      float Lp = pow(L1, 0.4545);
      float q = floor(Lp * 6.5 + 0.5) / 6.5;
      float ratio = pow((q + 0.025) / (Lp + 0.025), 2.2);
      g *= mix(1.0, ratio, 0.46);
      g *= mix(vec3(0.94, 0.99, 1.06), vec3(1.04, 1.0, 0.95), smoothstep(0.08, 0.7, Lp));

      g = mix(g, vec3(0.004, 0.006, 0.013), ink * 0.93);
      gl_FragColor = vec4(max(g, vec3(0.0)), 1.0);
    }
  `,
};
const inkPass = new ShaderPass(InkShader);
inkPass.needsSwap = true;
const _inkRenderBase = inkPass.render.bind(inkPass);
inkPass.render = function (renderer, writeBuffer, readBuffer, deltaTime, maskActive) {
  this.uniforms.tDepth.value = readBuffer.depthTexture;
  _inkRenderBase(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
};
composer.addPass(inkPass);

const bloomPass = new UnrealBloomPass(new THREE.Vector2(W0(), H0()), 0.55, 0.55, 0.72);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

/* ==========================================================================
   Quality profiles
   ========================================================================== */
function detectTouch() {
  if (touchOverride !== null) return touchOverride;
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  if (coarse) return true;
  if (window.innerWidth <= 820) return true;
  if (window.innerHeight <= 520 && window.innerWidth <= 950) return true;
  return false;
}
let touchMode = detectTouch();

const QUALITY = {
  performance: { label: 'PERFORMANCE', bloom: false, shadows: 0, exposure: 1.02, bloomStrength: 0,
    pr: () => Math.min(window.devicePixelRatio || 1, 1) },
  high: { label: 'HIGH', bloom: true, shadows: 2048, exposure: 1.05, bloomStrength: 0.5,
    pr: () => Math.min(window.devicePixelRatio || 1, 1.5, 2560 / W0(), 1440 / H0()) },
  ultra: { label: '4K ULTRA', bloom: true, shadows: 2048, exposure: 1.08, bloomStrength: 0.62,
    pr: () => Math.min(Math.max(window.devicePixelRatio || 1, 1.2), 3840 / W0(), 2160 / H0(), 2.5) },
};
function autoQuality() {
  if (gpu.software) return 'performance';
  const cores = navigator.hardwareConcurrency || 4;
  const mem = navigator.deviceMemory || 4;
  if (touchMode) return window.innerWidth >= 1024 && cores >= 8 && !window.matchMedia('(pointer: coarse)').matches ? 'high' : 'performance';
  if (cores >= 12 && mem >= 8 && Math.min(W0(), H0()) >= 850) return 'ultra';
  return cores >= 4 && W0() >= 1024 ? 'high' : 'performance';
}
let currentQuality = 'performance';
function applyQuality() {
  const q = settings.quality === 'auto' ? autoQuality() : settings.quality;
  currentQuality = QUALITY[q] ? q : 'performance';
  const cfg = QUALITY[currentQuality];
  const pr = clamp(cfg.pr(), 0.5, 4);
  const w = W0(), h = H0();
  renderer.setPixelRatio(pr);
  renderer.setSize(w, h, false);
  composer.setPixelRatio(pr);
  composer.setSize(w, h);
  sun.castShadow = !!cfg.shadows;
  if (cfg.shadows) {
    sun.shadow.mapSize.set(cfg.shadows, cfg.shadows);
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  }
  bloomPass.enabled = cfg.bloom;
  bloomPass.strength = cfg.bloomStrength;
  renderer.toneMappingExposure = cfg.exposure;
  document.querySelectorAll('#qualityGrid .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.quality === settings.quality));
  const rw = Math.round(w * pr), rh = Math.round(h * pr);
  // Attach a depth texture to both composer buffers so the ink pass can read scene depth.
  for (const rt of [composer.renderTarget1, composer.renderTarget2]) {
    rt.depthTexture?.dispose?.();
    const dt = new THREE.DepthTexture(rw, rh);
    dt.type = THREE.UnsignedIntType;
    dt.format = THREE.DepthFormat;
    dt.minFilter = THREE.NearestFilter; dt.magFilter = THREE.NearestFilter;
    rt.depthTexture = dt;
    rt.dispose();
  }
  inkPass.enabled = !!settings.ink;
  inkPass.uniforms.uRes.value.set(rw, rh);
  inkPass.uniforms.uNear.value = camera.near;
  inkPass.uniforms.uFar.value = camera.far;
  const modeTxt = settings.quality === 'auto' ? `AUTO → ${cfg.label}` : cfg.label;
  const gpuTxt = gpu.software ? 'software renderer' : 'hardware accelerated';
  const extras = `${cfg.bloom ? `bloom ${cfg.bloomStrength.toFixed(2)}` : 'bloom off'} · ink ${settings.ink ? 'on' : 'off'}`;
  els.qualityNote.innerHTML = `<b>${modeTxt}</b> · ${w}×${h} CSS → ${rw}×${rh} render (${pr.toFixed(2)}×) · ${extras} · shadows ${cfg.shadows ? cfg.shadows : 'off'}<br>${gpuTxt}${gpu.software ? ' (SwiftShader / CPU — 4K ULTRA is best on a GPU)' : ''}.`;
}

/* ==========================================================================
   Combatants
   ========================================================================== */
const ROSTER = [
  { id: 'player', name: 'VANGUARD', team: 'alpha', isPlayer: true, style: 'vanguard', role: 'POINT BREACHER',
    hp: 100, shield: 50, spawn: { x: -1.9, z: 15.4 }, slot: 0 },
  { id: 'echo', name: 'ECHO', team: 'alpha', style: 'echo', role: 'SUPPORT UNIT',
    hp: 100, shield: 40, spawn: { x: 2.1, z: 15.4 }, slot: 1,
    ai: { damage: 8, fireInterval: 0.24, burst: 4, burstPause: 0.5, spread: 0.042, mag: 26, reload: 1.6, prefMin: 8, prefMax: 15, speed: 5.6, turnRate: 5.5, reaction: 0.42, maxRange: 32 } },
  { id: 'vex', name: 'VEX', team: 'omega', style: 'vex', role: 'FLANKER',
    hp: 100, shield: 35, spawn: { x: -2.1, z: -15.4 }, slot: 2,
    ai: { damage: 7, fireInterval: 0.2, burst: 5, burstPause: 0.65, spread: 0.055, mag: 30, reload: 1.7, prefMin: 6, prefMax: 11, speed: 6.5, turnRate: 6.5, reaction: 0.36, maxRange: 28 } },
  { id: 'rook', name: 'ROOK', team: 'omega', style: 'rook', role: 'JUGGERNAUT',
    hp: 130, shield: 45, spawn: { x: 2.1, z: -15.4 }, slot: 3,
    ai: { damage: 11, fireInterval: 0.4, burst: 3, burstPause: 0.8, spread: 0.065, mag: 18, reload: 2.0, prefMin: 4.5, prefMax: 8.5, speed: 5.0, turnRate: 4.2, reaction: 0.5, maxRange: 26 } },
];

let player = null;
const combatants = [];

function makeCombatant(def) {
  const S = HERO_STYLES[def.style] || HERO_STYLES.vanguard;
  const c = {
    ...def, ai: def.ai ? { ...def.ai, pauseBase: def.ai.burstPause } : null,
    scale: S.scale, width: S.width,
    pos: new THREE.Vector3(def.spawn.x, 0, def.spawn.z),
    vel: new THREE.Vector3(), y: 0, vy: 0, grounded: true,
    yaw: def.team === 'alpha' ? 0 : Math.PI, pitch: 0,
    maxHp: def.hp, maxShield: def.shield, hp: def.hp, shield: def.shield,
    alive: true, respawnTimer: 0, spawnInvuln: 1.4, lastDamageTime: 99, lastDamager: null,
    magSize: def.isPlayer ? gun.mag : def.ai.mag, ammo: def.isPlayer ? gun.mag : def.ai.mag,
    reloadTimer: 0, fireCooldown: 0, dashCooldown: 0, dashTimer: 0, dashDir: new THREE.Vector3(),
    pulseCooldown: 0, overdriveMeter: 0, overdriveTimer: 0,
    kills: 0, deaths: 0, damageDealt: 0, shots: 0, hits: 0, headshots: 0, streak: 0, bestStreak: 0,
    animYaw: def.team === 'alpha' ? 0 : Math.PI, torsoYaw: 0, forwardVis: 0, strafeVis: 0, speedVis: 0,
    char: null, np: null, hitAny: false,
  };
  if (c.ai) Object.assign(c.ai, { target: null, prevTarget: null, goal: null, goalTimer: 0, thinkTimer: Math.random() * 0.2, strafeDir: Math.random() < 0.5 ? 1 : -1, strafeTimer: rnd(0.8, 0.3), reactTimer: 0, wasVisible: false, dodgeCooldown: rnd(2, 0.5), burstLeft: 0, burstPause: 0, stuckTimer: 0, escapeT: 0, escapeX: 0, escapeZ: 0, lastX: c.pos.x, lastZ: c.pos.z });
  c.char = createHero(scene, { style: def.style, x: c.pos.x, z: c.pos.z }, world.glowTex);
  return c;
}

function createNameplate(c) {
  const el = document.createElement('div');
  el.className = 'nameplate' + (c.team === 'alpha' ? ' ally' : '');
  el.innerHTML = '<span class="np-name"></span><span class="np-bar"><i class="np-fill"></i></span><span class="np-hp"></span><span class="np-chev"></span>';
  el.querySelector('.np-name').textContent = c.name;
  els.nameplates.appendChild(el);
  c.np = { el, fill: el.querySelector('.np-fill'), hp: el.querySelector('.np-hp'), shown: false, last: '' };
}

for (const def of ROSTER) {
  const c = makeCombatant(def);
  combatants.push(c);
  if (c.isPlayer) player = c; else createNameplate(c);
}
for (const c of combatants) if (!c.isPlayer) c.char.group.visible = false;

/* build HUD ammo pips (rebuilt whenever the magazine upgrade changes capacity) */
const magPips = [];
let magPipsFor = 0;
function buildMagPips(count) {
  if (!els.magBar || count === magPipsFor) return;
  magPipsFor = count;
  els.magBar.innerHTML = '';
  magPips.length = 0;
  els.magBar.style.gap = count > 32 ? '1px' : '';
  for (let i = 0; i < count; i++) {
    const pip = document.createElement('i');
    els.magBar.appendChild(pip); magPips.push(pip);
  }
}
buildMagPips(gun.mag);

/* ==========================================================================
   Camera rig state
   ========================================================================== */
const cam = {
  yaw: 0, pitch: -0.05, fov: 74, fovCur: 74, fovKick: 0, dist: 3.95, shoulder: 0.78,
  pos: new THREE.Vector3(0, 3, 20), shake: 0, kick: 0, snap: true, deadT: 0, orbit: 0,
  menu: { hx: -1.0, hz: 3.35, yaw: Math.PI, phi: 0.12 },
};
// Aim / soft-lock state (RMB on desktop, AIM button on touch)
const aim = { on: false, lock: null, blend: 0, vis: 0 };

const match = {
  state: 'menu', phase: 'idle', timer: MATCH_TIME, countdown: 0, countStep: 4, endingTimer: 0,
  winner: null, reason: '', scoreA: 0, scoreO: 0, firstBlood: false, elapsed: 0, lastTickSecond: -1,
};

/* ==========================================================================
   Shared scratch vectors
   ========================================================================== */
const _from = new THREE.Vector3(), _dir = new THREE.Vector3(), _pt = new THREE.Vector3();
const _hitChest = new THREE.Vector3(), _muzzle = new THREE.Vector3(), _nrm = new THREE.Vector3();
const _t1 = new THREE.Vector3(), _t2 = new THREE.Vector3(), _t3 = new THREE.Vector3();
const _push = new THREE.Vector3();

/* ==========================================================================
   Combat feedback DOM
   ========================================================================== */
let announceTimer = 0, whiteFlash = 0, vignette = 0, lowFx = 0;
let hurtSfxT = 0, botSfxT = 0;

function announce(kicker, title, sub = '', cls = '', dur = 1.8) {
  els.announceKicker.textContent = kicker || '';
  els.announceKicker.style.display = kicker ? '' : 'none';
  els.announceTitle.textContent = title;
  els.announceSub.textContent = sub;
  els.announce.className = 'announce show' + (cls ? ' ' + cls : '');
  announceTimer = dur;
}
function whiteFlashPulse(a) { whiteFlash = Math.max(whiteFlash, a); }

function showHitmarker(head, kill) {
  const h = els.hitmarker;
  h.classList.remove('show', 'head', 'kill');
  void h.offsetWidth;
  if (head) h.classList.add('head');
  if (kill) h.classList.add('kill');
  h.classList.add('show');
}

function spawnDamageNumber(worldPos, text, cls = '') {
  _hitChest.copy(worldPos).project(camera);
  if (_hitChest.z > 1 || _hitChest.z < -1) return;
  const x = (_hitChest.x * 0.5 + 0.5) * W0();
  const y = (-_hitChest.y * 0.5 + 0.5) * H0();
  spawnDamageAtScreen(x - W0() / 2, y - H0() / 2, text, cls);
}
function spawnDamageAtScreen(dx, dy, text, cls = '') {
  if (els.dmgLayer.children.length > 26) els.dmgLayer.removeChild(els.dmgLayer.firstChild);
  const el = document.createElement('div');
  el.className = 'dmg-num' + (cls ? ' ' + cls : '');
  el.textContent = text;
  el.style.left = (W0() / 2 + dx) + 'px';
  el.style.top = (H0() / 2 + dy) + 'px';
  els.dmgLayer.appendChild(el);
  el.addEventListener('animationend', () => el.remove(), { once: true });
  setTimeout(() => el.remove(), 900);
}

const WEAPON_SVG = '<svg viewBox="0 0 32 16" aria-hidden="true"><path d="M2 7h17l3-3h6v3h2v3h-8l-3 4h-5l1-4h-7l-2 3H2l2-6Z" fill="currentColor"/></svg>';
function addKillFeed(attacker, victim, isHead, kind) {
  const row = document.createElement('div');
  row.className = 'kf-row';
  const a = document.createElement('span');
  a.className = 'kf-a' + (attacker && attacker.team === 'omega' ? ' omega' : '');
  a.textContent = attacker ? (attacker.isPlayer ? 'YOU' : attacker.name) : 'ARENA';
  row.appendChild(a);
  if (kind === 'pulse') { const k = document.createElement('span'); k.className = 'hs'; k.textContent = 'PULSE'; row.appendChild(k); }
  row.insertAdjacentHTML('beforeend', WEAPON_SVG);
  if (isHead) { const k = document.createElement('span'); k.className = 'hs'; k.textContent = 'HS'; row.appendChild(k); }
  const v = document.createElement('span');
  v.className = 'kf-b' + (victim.team === 'alpha' ? ' alpha' : '');
  v.textContent = victim.isPlayer ? 'YOU' : victim.name;
  row.appendChild(v);
  els.killFeed.appendChild(row);
  while (els.killFeed.children.length > 5) els.killFeed.removeChild(els.killFeed.firstChild);
  setTimeout(() => { row.classList.add('out'); setTimeout(() => row.remove(), 380); }, 4200);
}

/* ==========================================================================
   Collision helpers
   ========================================================================== */
// Resolves a circle at pos.x/pos.z against arena cover + boundary. Returns _push (normal * depth).
function resolveCircle(pos, radius) {
  _push.set(0, 0, 0);
  for (const b of world.boxes) {
    const cx = pos.x - b.x, cz = pos.z - b.z;
    const nx = clamp(cx, -b.hw, b.hw), nz = clamp(cz, -b.hd, b.hd);
    let dx = cx - nx, dz = cz - nz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= radius * radius) continue;
    let px, pz;
    if (d2 > 1e-8) {
      const d = Math.sqrt(d2); const k = (radius - d) / d;
      px = dx * k; pz = dz * k;
    } else {
      // circle centre inside the box: push out along the closest face
      const ox = b.hw + radius - Math.abs(cx), oz = b.hd + radius - Math.abs(cz);
      if (ox < oz) { px = Math.sign(cx || 1) * ox; pz = 0; } else { px = 0; pz = Math.sign(cz || 1) * oz; }
    }
    pos.x += px; pos.z += pz; _push.x += px; _push.z += pz;
  }
  for (const c of world.circles) {
    const dx = pos.x - c.x, dz = pos.z - c.z;
    const min = c.r + radius;
    const d2 = dx * dx + dz * dz;
    if (d2 >= min * min) continue;
    const d = Math.sqrt(d2) || 0.0001;
    const k = (min - d) / d;
    const px = dx * k, pz = dz * k;
    pos.x += px; pos.z += pz; _push.x += px; _push.z += pz;
  }
  // arena boundary
  const limit = world.boundaryRadius - 0.65;
  const br = Math.hypot(pos.x, pos.z);
  if (br > limit) {
    const k = (br - limit) / br;
    const px = -pos.x * k, pz = -pos.z * k;
    pos.x += px; pos.z += pz; _push.x += px; _push.z += pz;
  }
  return _push;
}

function isFreePoint(x, z, margin = 0.7) {
  if (Math.hypot(x, z) > world.boundaryRadius - margin - 0.4) return false;
  for (const b of world.boxes) {
    if (Math.abs(x - b.x) < b.hw + margin && Math.abs(z - b.z) < b.hd + margin) return false;
  }
  for (const c of world.circles) if (Math.hypot(x - c.x, z - c.z) < c.r + margin) return false;
  return true;
}

function hasLOS(ax, ay, az, bx, by, bz) {
  _t3.set(bx - ax, by - ay, bz - az);
  const d = _t3.length();
  if (d < 0.05) return true;
  _t3.divideScalar(d);
  _t2.set(ax, ay, az);
  const hit = world.raycast(_t2, _t3, d);
  return !hit || hit.distance >= d - 0.3;
}
function combatantLOS(a, b) {
  // chest to chest + eye check, so low cover still allows seeing a standing target
  const ax = a.pos.x, az = a.pos.z, bx = b.pos.x, bz = b.pos.z;
  const aEye = a.pos.y + 1.85 * a.scale, bEye = b.pos.y + 1.85 * b.scale;
  const bChest = b.pos.y + 1.25 * b.scale;
  return hasLOS(ax, aEye, az, bx, bChest, bz) || hasLOS(ax, aEye, az, bx, bEye, bz);
}

/* ==========================================================================
   Damage, kills, score
   ========================================================================== */
function addScore(team) {
  if (team === 'alpha') match.scoreA++; else if (team === 'omega') match.scoreO++; else return;
  const sA = match.scoreA, sO = match.scoreO;
  els.scoreAlpha.textContent = sA; els.scoreOmega.textContent = sO;
  world.updateScoreboard(sA, sO, formatTime(Math.max(0, match.timer)));
  if (match.phase !== 'live') return;
  if (sA >= SCORE_TO_WIN || sO >= SCORE_TO_WIN) { endMatch(sA >= SCORE_TO_WIN ? 'alpha' : 'omega', 'ELIMINATION LIMIT'); return; }
  if (sA === SCORE_TO_WIN - 1 || sO === SCORE_TO_WIN - 1) {
    const txt = sA === SCORE_TO_WIN - 1 && sO === SCORE_TO_WIN - 1 ? 'BOTH TEAMS AT MATCH POINT' : sA === SCORE_TO_WIN - 1 ? 'ALPHA AT MATCH POINT' : 'OMEGA AT MATCH POINT';
    match.pendingMP = { text: txt, t: 1.5 };
  }
}

function announceStreak(c) {
  const s = c.streak;
  if (s === 2) { announce('MULTI ELIM', 'DOUBLE ELIM', 'TWO DOWN IN ONE LIFE', 'gold', 1.3); audio.announce('info'); }
  else if (s === 3) { announce('ON A RUN', 'TRIPLE THREAT', 'THREE ELIMINATIONS WITHOUT FALLING', 'gold', 1.4); audio.announce('info'); }
  else if (s === 4) { announce('UNSTOPPABLE', 'QUAD ELIM', 'FOUR DOWN · STILL STANDING', 'gold', 1.4); audio.announce('info'); }
  else if (s >= 5) { announce('RAMPAGE', 'LEGENDARY', `${s} ELIMINATIONS THIS LIFE`, 'gold', 1.5); audio.announce('info'); }
}

function handleKill(target, attacker, isHead, kind) {
  target.alive = false; target.hp = 0; target.shield = 0; target.deaths++;
  target.respawnTimer = target.isPlayer ? RESPAWN_TIME : RESPAWN_TIME + 0.4;
  target.streak = 0; target.overdriveTimer = 0; target.overdriveMeter = 0; target.reloadTimer = 0;
  target.vel.set(0, 0, 0); target.dashTimer = 0;
  target.char.group.visible = false;

  const chest = new THREE.Vector3(target.pos.x, target.pos.y + 1.35 * target.scale, target.pos.z);
  const col = target.team === 'alpha' ? 0xffb238 : 0xff2e7a;
  fx.glow(chest, 0xffffff, 0.6, 5.5, 0.24, 1);
  fx.burst(chest, col, 28, 9, 0.75);
  fx.burst(chest, 0xffffff, 10, 6, 0.4);
  fx.ring(target.pos, col, 3.2, 0.55);
  fx.light(chest, col, 160, 13, 0.36);

  if (attacker && attacker !== target && attacker.team !== target.team) {
    attacker.kills++;
    attacker.streak++; attacker.bestStreak = Math.max(attacker.bestStreak, attacker.streak);
    if (attacker.isPlayer && attacker.overdriveTimer <= 0) attacker.overdriveMeter = Math.min(100, attacker.overdriveMeter + 10);
    addKillFeed(attacker, target, isHead, kind);
    if (attacker.isPlayer) { audio.kill(); showHitmarker(isHead, true); }
    addScore(attacker.team);
    if (!match.firstBlood) {
      match.firstBlood = true;
      if (match.phase === 'live') {
        announce('FIRST BLOOD', attacker.isPlayer ? 'YOU DRAW FIRST' : `${attacker.name} DRAWS FIRST`, 'THE HUNT IS ON', 'gold', 1.5);
        audio.announce('info');
      }
    } else if (attacker.isPlayer && target.team === 'omega' && match.phase === 'live') {
      announceStreak(attacker);
    }
  } else {
    addKillFeed(attacker, target, isHead, kind);
  }

  if (target.isPlayer) {
    audio.death(); firingInput = false; resetTouchFire(); resetTouchAim(); resetAimState();
    cam.deadT = 0;
  }
  updateHUD(true);
}

function applyDamage(target, amount, attacker, isHead = false, kind = 'bullet') {
  if (!target.alive || match.phase !== 'live') return 0;
  if (target.spawnInvuln > 0) return 0;
  amount = Math.max(1, amount);
  let shieldDmg = 0, rest = amount;
  if (target.shield > 0) { shieldDmg = Math.min(target.shield, rest); target.shield -= shieldDmg; rest -= shieldDmg; }
  const hpDmg = Math.min(target.hp, rest);
  target.hp = Math.max(0, target.hp - rest);
  const dealt = shieldDmg + hpDmg;
  target.lastDamageTime = 0; target.lastDamager = attacker || null;
  target.char.flash = 1;

  if (attacker && attacker.team !== target.team) {
    attacker.damageDealt += dealt;
    if (attacker.isPlayer && attacker.overdriveTimer <= 0 && target.team === 'omega') {
      attacker.overdriveMeter = Math.min(100, attacker.overdriveMeter + dealt * 0.85);
    }
  }
  if (target.ai && attacker && target.ai.dodgeCooldown <= 0 && target.hp > 0) {
    target.ai.dodgeCooldown = rnd(4.4, 2.8);
    if (Math.random() < 0.4) {
      const a = Math.atan2(target.pos.z - attacker.pos.z, target.pos.x - attacker.pos.x) + (Math.random() < 0.5 ? 1 : -1) * Math.PI / 2;
      target.dashDir.set(Math.cos(a), 0, Math.sin(a)); target.dashTimer = 0.14; target.dashCooldown = Math.max(target.dashCooldown, 0.4);
    }
  }
  if (attacker && attacker.isPlayer) audio.hit(isHead);
  if (target.isPlayer) {
    vignette = Math.min(1, vignette + 0.32 + dealt / 60);
    cam.shake = Math.min(0.85, cam.shake + 0.09 + dealt / 150);
    if (hurtSfxT <= 0) { audio.hurt(); hurtSfxT = 0.11; }
    spawnDamageAtScreen(rnd(46, -46), rnd(-22, -46), '-' + Math.round(dealt), 'taken');
  }
  if (target.hp <= 0) handleKill(target, attacker, isHead, kind);
  return dealt;
}

/* ==========================================================================
   Hitscan
   ========================================================================== */
function raySphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r) {
  const mx = ox - cx, my = oy - cy, mz = oz - cz;
  const b = mx * dx + my * dy + mz * dz;
  const c = mx * mx + my * my + mz * mz - r * r;
  if (c > 0 && b > 0) return -1;
  const disc = b * b - c;
  if (disc < 0) return -1;
  const s = Math.sqrt(disc);
  let t = -b - s;
  if (t < 0.05) t = -b + s;
  return t < 0.05 ? -1 : t;
}

function raycastCombatants(origin, dir, maxDist, shooter) {
  let best = null;
  const ox = origin.x, oy = origin.y, oz = origin.z, dx = dir.x, dy = dir.y, dz = dir.z;
  for (const c of combatants) {
    if (!c.alive || c.team === shooter.team) continue;
    const px = c.pos.x, py = c.pos.y, pz = c.pos.z, s = c.scale, w = c.width;
    const rx = px - ox, ry = py + 1.1 * s - oy, rz = pz - oz;
    const along = rx * dx + ry * dy + rz * dz;
    if (along < -1.8 || along > maxDist + 1.8) continue;
    const hx = rx - dx * along, hy = ry - dy * along, hz = rz - dz * along;
    if (hx * hx + hy * hy + hz * hz > 3.4) continue;
    const tHead = raySphere(ox, oy, oz, dx, dy, dz, px, py + 2.11 * s, pz, 0.30 * s);
    let tBody = -1;
    const b0 = raySphere(ox, oy, oz, dx, dy, dz, px, py + 1.56 * s, pz, 0.50 * w);
    if (b0 > 0) tBody = b0;
    const b1 = raySphere(ox, oy, oz, dx, dy, dz, px, py + 1.06 * s, pz, 0.48 * w);
    if (b1 > 0 && (tBody < 0 || b1 < tBody)) tBody = b1;
    const b2 = raySphere(ox, oy, oz, dx, dy, dz, px, py + 0.50 * s, pz, 0.38 * w);
    if (b2 > 0 && (tBody < 0 || b2 < tBody)) tBody = b2;
    let t = -1, head = false;
    if (tHead > 0 && (tBody < 0 || tHead <= tBody + 0.14)) { t = tHead; head = true; }
    else if (tBody > 0) t = tBody;
    if (t > 0 && t <= maxDist && (!best || t < best.distance)) {
      best = { target: c, distance: t, head, point: new THREE.Vector3(ox + dx * t, oy + dy * t, oz + dz * t) };
    }
  }
  return best;
}

function muzzleOf(c, out) {
  c.char.muzzle.getWorldPosition(out);
  return out;
}

function applyAimAssist(origin, dir, strength = 0.62, cone = 0.16) {
  let best = null, bestAng = cone;
  for (const c of combatants) {
    if (!c.alive || c.team === player.team) continue;
    _pt.set(c.pos.x, c.pos.y + 1.35 * c.scale, c.pos.z).sub(origin);
    const d = _pt.length(); if (d < 1.5) continue;
    _pt.divideScalar(d);
    const ang = Math.acos(clamp(dir.dot(_pt), -1, 1));
    if (ang >= bestAng) continue;
    const wall = world.raycast(origin, _pt, d);
    if (wall && wall.distance < d - 0.6) continue;
    bestAng = ang; best = _pt.clone();
  }
  if (best) dir.lerp(best, strength).normalize();
}

const _aimT = new THREE.Vector3();
function findAimTarget(origin, dir, maxAng) {
  let best = null, bestScore = 1e9;
  for (const c of combatants) {
    if (!c.alive || c.team === player.team) continue;
    _aimT.set(c.pos.x, c.pos.y + 1.32 * c.scale, c.pos.z).sub(origin);
    const d = _aimT.length();
    if (d < 1.4 || d > 52) continue;
    _aimT.divideScalar(d);
    const ang = Math.acos(clamp(dir.dot(_aimT), -1, 1));
    if (ang > maxAng) continue;
    if (world.raycast(origin, _aimT, d - 0.85)) continue;
    const score = ang * 14 + d * 0.012;
    if (score < bestScore) { bestScore = score; best = c; }
  }
  return best;
}

function updateAim(dt) {
  const live = match.state === 'playing' && match.phase === 'live' && player.alive;
  // The fire button doubles as an aim joystick on touch screens.
  if (touchMode && _touchFire && live) {
    const fx = touch.fireX, fy = touch.fireY;
    if (fx !== 0 || fy !== 0) {
      const sens = settings.sensitivity;
      cam.yaw -= fx * 2.45 * sens * dt;
      cam.pitch = clamp(cam.pitch - fy * 1.75 * sens * dt, -1.05, 1.0);
    }
  }
  const held = live && (focusInput || (touchMode && _touchAim));
  if (held !== aim.on) {
    aim.on = held;
    if (held) audio.aimOn(); else audio.aimOff();
  }
  if (!aim.on) {
    aim.lock = null; _aimTarget = null;
    aim.blend = damp(aim.blend, 0, 12, dt);
    document.body.classList.remove('is-aiming');
    return;
  }
  const cp = Math.cos(cam.pitch), sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw);
  _dir.set(-sy * cp, Math.sin(cam.pitch), -cy * cp);
  _from.copy(camera.position);
  let lock = null;
  if (settings.assist) {
    lock = findAimTarget(_from, _dir, 0.19);
    if (lock) {
      const tx = lock.pos.x, ty = lock.pos.y + 1.38 * lock.scale, tz = lock.pos.z;
      const dx = tx - _from.x, dy = ty - _from.y, dz = tz - _from.z;
      const len = Math.hypot(dx, dy, dz) || 1;
      const wantYaw = Math.atan2(-dx, -dz);
      const wantPitch = Math.asin(clamp(dy / len, -1, 1));
      const k = 1 - Math.exp(-4.4 * dt);
      cam.yaw += wrapAngle(wantYaw - cam.yaw) * k;
      cam.pitch = clamp(cam.pitch + (wantPitch - cam.pitch) * k * 0.9, -1.05, 1.0);
    }
  }
  aim.lock = lock;
  if (lock && lock !== _aimTarget) audio.aimLock();
  _aimTarget = lock;
  aim.blend = damp(aim.blend, 1, 13, dt);
  document.body.classList.add('is-aiming');
}

function firingIn() { return firingInput || (touchMode && _touchFire); }

function startReload(c) {
  if (!c.alive || c.reloadTimer > 0 || c.ammo >= c.magSize) return false;
  c.reloadTimer = c.isPlayer ? gun.reload : c.ai.reload;
  if (c.ai) { c.ai.burstLeft = 0; c.ai.burstPause = Math.max(c.ai.burstPause, 0.3); }
  if (c.isPlayer) audio.reloadStart();
  return true;
}

function updatePlayerFire() {
  const c = player;
  if (!c.alive || match.phase !== 'live' || match.state !== 'playing') return;
  if (!firingIn() || c.reloadTimer > 0 || c.fireCooldown > 0) return;
  if (c.ammo <= 0) { startReload(c); return; }
  firePlayerShot();
}

function firePlayerShot() {
  const c = player, od = c.overdriveTimer > 0;
  c.fireCooldown += od ? gun.odInterval : gun.interval;
  c.ammo--; c.shots++;
  camera.getWorldPosition(_from);
  camera.getWorldDirection(_dir);
  if (settings.assist && ((touchMode && _touchFire) || aim.on)) {
    applyAimAssist(_from, _dir, aim.on ? 0.88 : 0.62, aim.on ? 0.21 : 0.16);
  }
  const focus = aim.on || (focusInput && !touchMode);
  const moving = Math.hypot(c.vel.x, c.vel.z) / 6.4;
  const spread = gun.spread * (focus ? 0.4 : 1) * (od ? 0.72 : 1) + moving * 0.0045 + (c.grounded ? 0 : 0.011);
  _dir.x += rnd(spread, -spread); _dir.y += rnd(spread, -spread); _dir.z += rnd(spread, -spread);
  _dir.normalize();
  const wall = world.raycast(_from, _dir, 90);
  const comp = raycastCombatants(_from, _dir, 90, c);
  let end, hit = null;
  if (comp && (!wall || comp.distance < wall.distance - 0.04)) { hit = comp; end = comp.point; }
  else if (wall) end = wall.point;
  else end = _pt.copy(_from).addScaledVector(_dir, 80);

  const mz = muzzleOf(c, _muzzle);
  fx.tracer(mz, end, od ? 0xffc24a : 0x62ecff, od ? 0.048 : 0.034, 0.075);
  triggerMuzzleFlash(c.char, od);
  c.char.recoil = 1;
  audio.shoot('player', od);
  cam.kick = Math.min(0.05, cam.kick + (od ? 0.0036 : 0.006));
  cam.shake = Math.min(0.4, cam.shake + (od ? 0.012 : 0.02));
  c.bloomVis = Math.min(1, (c.bloomVis || 0) + 0.2);

  if (hit) {
    const t = hit.target;
    const falloff = clamp(1 - Math.max(0, hit.distance - 26) / 34, 0.62, 1);
    let dmg = (od ? gun.odDamage : gun.damage) * falloff;
    if (hit.head) dmg *= gun.headMult;
    const dealt = applyDamage(t, dmg, c, hit.head, od ? 'overdrive' : 'bullet');
    _nrm.copy(_dir).negate();
    fx.impact(end, _nrm, t.team === 'omega' ? 0xff6c9a : 0xffd27a, dealt > 0 ? 0.9 : 0.45);
    if (dealt > 0) {
      c.hits++; if (hit.head) c.headshots++;
      _hitChest.copy(t.pos); _hitChest.y += (hit.head ? 2.1 : 1.45) * t.scale;
      spawnDamageNumber(_hitChest, Math.round(dealt), hit.head ? 'head' : (od ? 'od' : ''));
      if (t.alive) showHitmarker(hit.head, false);
    }
  } else if (wall) {
    if (wall.kind === 'ground') _nrm.set(0, 1, 0); else _nrm.copy(_dir).negate();
    fx.impact(wall.point, _nrm, od ? 0xffc24a : 0x62ecff, 0.75);
  }
  if (c.ammo <= 0) startReload(c);
}

function botFire(c, target) {
  const ai = c.ai;
  const eyeY = c.pos.y + 1.6 * c.scale;
  const tx = target.pos.x, ty = target.pos.y + 1.32 * target.scale, tz = target.pos.z;
  let dx = tx - c.pos.x, dy = ty - eyeY, dz = tz - c.pos.z;
  const d = Math.hypot(dx, dy, dz) || 1; dx /= d; dy /= d; dz /= d;
  const tMoving = Math.hypot(target.vel.x, target.vel.z) > 2.2 ? 1.28 : 1;
  const sp = ai.spread * tMoving * (Math.hypot(c.vel.x, c.vel.z) > 2 ? 1.12 : 1);
  dx += rnd(sp, -sp); dy += rnd(sp * 0.6, -sp * 0.6); dz += rnd(sp, -sp);
  _dir.set(dx, dy, dz).normalize();
  _from.set(c.pos.x, eyeY - 0.12, c.pos.z);
  c.ammo--; c.fireCooldown += ai.fireInterval; c.char.recoil = 1;
  triggerMuzzleFlash(c.char, false);
  const wall = world.raycast(_from, _dir, 70);
  const comp = raycastCombatants(_from, _dir, 70, c);
  let end;
  if (comp && (!wall || comp.distance < wall.distance - 0.04)) {
    end = comp.point;
    const falloff = clamp(1 - Math.max(0, comp.distance - 20) / 34, 0.6, 1);
    applyDamage(comp.target, ai.damage * falloff * (comp.head ? 1.25 : 1), c, comp.head, 'bullet');
    _nrm.copy(_dir).negate();
    fx.impact(end, _nrm, c.team === 'omega' ? 0xff6c9a : 0xffd27a, 0.75);
  } else if (wall) {
    end = wall.point;
    if (wall.kind === 'ground') _nrm.set(0, 1, 0); else _nrm.copy(_dir).negate();
    fx.impact(wall.point, _nrm, teamColor(c.team), 0.65);
  } else {
    end = _pt.copy(_from).addScaledVector(_dir, 65);
  }
  const mz = muzzleOf(c, _muzzle);
  fx.tracer(mz, end, teamColor(c.team), 0.03, 0.07);
  if (botSfxT <= 0 && camera.position.distanceToSquared(c.pos) < 34 * 34) { audio.shoot('enemy'); botSfxT = 0.065; }
  if (c.ammo <= 0) startReload(c);
}

/* ==========================================================================
   Abilities + pulse grenade
   ========================================================================== */
function tryDash(c, forcedX, forcedZ) {
  if (!c.alive || c.dashCooldown > 0 || c.dashTimer > 0) return false;
  if (c.isPlayer && (match.state !== 'playing' || match.phase !== 'live')) return false;
  let dx = forcedX, dz = forcedZ;
  if (dx === undefined) {
    if (c.isPlayer) {
      const m = playerMove;
      if (m.mag > 0.2) { dx = m.x / m.mag; dz = m.z / m.mag; }
      else { dx = -Math.sin(cam.yaw); dz = -Math.cos(cam.yaw); }
    } else { return false; }
  }
  const len = Math.hypot(dx, dz) || 1;
  c.dashDir.set(dx / len, 0, dz / len);
  c.dashTimer = DASH_TIME; c.dashCooldown = DASH_CD;
  fx.dashTrail(new THREE.Vector3(c.pos.x, c.pos.y, c.pos.z), c.isPlayer ? 0x35e8ff : teamColor(c.team), c.dashDir.x, c.dashDir.z);
  if (c.isPlayer) { audio.dash(); cam.fovKick = 9; cam.shake = Math.max(cam.shake, 0.12); }
  return true;
}

function tryOverdrive() {
  const c = player;
  if (match.state !== 'playing' || match.phase !== 'live' || !c.alive || c.overdriveTimer > 0 || c.overdriveMeter < 100) return;
  c.overdriveTimer = OD_DURATION; c.overdriveMeter = 100;
  c.shield = Math.min(c.maxShield + 60, Math.max(c.shield, c.maxShield) + 60);
  audio.overdrive(); cam.shake = Math.max(cam.shake, 0.35); cam.fovKick = 6;
  fx.ring(c.pos, 0xffb238, 4.2, 0.55); fx.ring(c.pos, 0xffffff, 2.6, 0.35);
  fx.burst(new THREE.Vector3(c.pos.x, c.pos.y + 1.2, c.pos.z), 0xffb238, 28, 6, 0.6);
  fx.glow(new THREE.Vector3(c.pos.x, c.pos.y + 1.3, c.pos.z), 0xffb238, 1.4, 5.5, 0.4, 0.9);
  whiteFlashPulse(0.32);
  announce('SIGNATURE ABILITY', 'OVERDRIVE', 'RAPID FIRE · SHIELD SURGE', 'gold', 1.5);
  audio.announce('info');
}

const pulse = {
  active: false, fuse: 0, trailT: 0,
  pos: new THREE.Vector3(), vel: new THREE.Vector3(), head: new THREE.Vector3(), tmp: new THREE.Vector3(),
  mesh: null, light: null, halo: null,
};
{
  const g = new THREE.Group();
  const coreMat = new THREE.MeshBasicMaterial({ color: 0x9ff8ff, toneMapped: false });
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.19, 1), coreMat);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: world.glowTex, color: 0x3fe6ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  halo.scale.set(1.7, 1.7, 1);
  const light = new THREE.PointLight(0x3fe6ff, 16, 9, 2);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.025, 6, 20), new THREE.MeshBasicMaterial({ color: 0xffc24a, toneMapped: false, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
  ring.rotation.x = Math.PI / 2;
  g.add(core, halo, light, ring);
  g.visible = false; scene.add(g);
  pulse.mesh = g; pulse.light = light; pulse.halo = halo; pulse.ring = ring;
}

function tryPulse() {
  const c = player;
  if (match.state !== 'playing' || match.phase !== 'live' || !c.alive || c.pulseCooldown > 0 || pulse.active) return;
  c.pulseCooldown = PULSE_CD;
  camera.getWorldPosition(_from); camera.getWorldDirection(_dir);
  pulse.active = true; pulse.fuse = PULSE_FUSE; pulse.trailT = 0;
  pulse.pos.set(c.pos.x - Math.sin(cam.yaw) * 0.75, c.pos.y + 1.75 * c.scale, c.pos.z - Math.cos(cam.yaw) * 0.75);
  pulse.vel.copy(_dir).multiplyScalar(15.5);
  pulse.vel.y += 2.6;
  pulse.vel.x += c.vel.x * 0.3; pulse.vel.z += c.vel.z * 0.3;
  pulse.mesh.position.copy(pulse.pos); pulse.mesh.visible = true;
  audio.grenadeThrow();
  cam.kick = Math.min(0.05, cam.kick + 0.018);
  c.char.recoil = 1;
  fx.glow(pulse.pos, 0x3fe6ff, 0.6, 1.8, 0.2, 0.8);
}

function explodePulse() {
  const P = pulse.pos.clone();
  pulse.active = false; pulse.mesh.visible = false;
  fx.explosion(P, PULSE_RADIUS, 0x4fe8ff, 0xffb238);
  audio.explode();
  const dCam = camera.position.distanceTo(P);
  cam.shake = Math.max(cam.shake, clamp(1.15 - dCam / 20, 0, 0.85));
  const near = clamp(1 - dCam / 16, 0, 1);
  if (near > 0) { cam.kick = Math.max(cam.kick, 0.025 * near); vignette = Math.min(1, vignette + near * 0.25); }
  for (const c of combatants) {
    if (!c.alive || c.team === player.team) continue;
    const dx = c.pos.x - P.x, dz = c.pos.z - P.z, dy = (c.pos.y + 1.05 * c.scale) - P.y;
    const dist = Math.max(0, Math.hypot(dx, dz, dy * 0.7) - 0.35);
    if (dist > PULSE_RADIUS) continue;
    const falloff = clamp(1 - dist / PULSE_RADIUS, 0, 1);
    let dmg = 16 + 44 * falloff;
    _t1.set(c.pos.x, c.pos.y + 1.35 * c.scale, c.pos.z);
    _t2.set(P.x, Math.max(P.y, 0.6), P.z);
    _t3.subVectors(_t1, _t2); const td = _t3.length(); _t3.divideScalar(td || 1);
    const wall = world.raycast(_t2, _t3, td);
    if (wall && wall.distance < td - 0.9) dmg *= 0.32;
    const dealt = applyDamage(c, dmg, player, false, 'pulse');
    if (dealt > 0) {
      _hitChest.set(c.pos.x, c.pos.y + 2.0 * c.scale, c.pos.z);
      spawnDamageNumber(_hitChest, Math.round(dealt), 'pulse');
      player.hits += 0; // accuracy tracks rifle shots only
    }
  }
}

function updatePulse(dt) {
  if (!pulse.active) return;
  pulse.fuse -= dt;
  pulse.vel.y -= 17 * dt;
  // horizontal move + bounce
  pulse.tmp.set(pulse.pos.x + pulse.vel.x * dt, 0, pulse.pos.z + pulse.vel.z * dt);
  const push = resolveCircle(pulse.tmp, 0.26);
  if (push.lengthSq() > 1e-8) {
    const nx = push.x / Math.hypot(push.x, push.z), nz = push.z / Math.hypot(push.x, push.z);
    const vn = pulse.vel.x * nx + pulse.vel.z * nz;
    if (vn < 0) { pulse.vel.x -= 1.6 * vn * nx; pulse.vel.z -= 1.6 * vn * nz; pulse.vel.x *= 0.8; pulse.vel.z *= 0.8; }
  }
  pulse.pos.x = pulse.tmp.x; pulse.pos.z = pulse.tmp.z;
  pulse.pos.y += pulse.vel.y * dt;
  if (pulse.pos.y < 0.24) {
    pulse.pos.y = 0.24;
    if (pulse.vel.y < 0) pulse.vel.y = -pulse.vel.y * 0.34;
    pulse.vel.x *= 0.7; pulse.vel.z *= 0.7;
    if (Math.abs(pulse.vel.y) < 0.8) pulse.vel.y = 0;
  }
  pulse.mesh.position.copy(pulse.pos);
  pulse.ring.rotation.z += dt * 8; pulse.ring.rotation.y += dt * 5;
  pulse.light.intensity = 14 + Math.sin(pulse.fuse * 28) * 5;
  pulse.halo.material.opacity = 0.75 + Math.sin(pulse.fuse * 30) * 0.2;
  pulse.trailT -= dt;
  if (pulse.trailT <= 0) { pulse.trailT = 0.035; fx.glow(pulse.pos, 0x4fe8ff, 0.35, 0.9, 0.28, 0.6); fx.burst(pulse.pos, 0x7ff0ff, 1, 0.6, 0.3, { up: 0.1, grav: -1 }); }
  // proximity trigger
  for (const c of combatants) {
    if (!c.alive || c.team === player.team) continue;
    const dx = c.pos.x - pulse.pos.x, dz = c.pos.z - pulse.pos.z, dy = c.pos.y + 1.0 - pulse.pos.y;
    if (dx * dx + dz * dz + dy * dy < 1.7 * 1.7) { pulse.fuse = Math.min(pulse.fuse, 0.06); break; }
  }
  if (pulse.fuse <= 0) explodePulse();
}

/* ==========================================================================
   Pickups
   ========================================================================== */
function updatePickups(dt) {
  for (const p of world.pickups) {
    if (!p.active) {
      p.respawn -= dt;
      if (p.respawn <= 0) {
        world.setPickupActive(p, true);
        fx.ring({ x: p.x, y: 0.1, z: p.z }, 0x4dffa6, 2.2, 0.5);
        fx.burst({ x: p.x, y: 1.0, z: p.z }, 0x4dffa6, 12, 3, 0.5);
      }
      continue;
    }
    for (const c of combatants) {
      if (!c.alive) continue;
      const dx = c.pos.x - p.x, dz = c.pos.z - p.z;
      if (dx * dx + dz * dz > 1.5 * 1.5) continue;
      const shMax = c.overdriveTimer > 0 && c.isPlayer ? c.maxShield + 60 : c.maxShield;
      if (c.hp >= c.maxHp - 0.5 && c.shield >= shMax - 0.5) continue;
      c.hp = Math.min(c.maxHp, c.hp + 55);
      c.shield = Math.min(shMax, c.shield + 45);
      world.setPickupActive(p, false); p.respawn = 16;
      const fp = new THREE.Vector3(p.x, 1.0, p.z);
      fx.ring({ x: p.x, y: 0.1, z: p.z }, 0x4dffa6, 2.6, 0.55);
      fx.burst(fp, 0x4dffa6, 18, 5, 0.55);
      fx.glow(fp, 0x7dffc0, 0.6, 3.2, 0.3, 0.9);
      if (c.isPlayer) {
        audio.pickup();
        spawnDamageAtScreen(0, -70, '+55 HULL · +45 SHIELD', 'heal');
      }
      break;
    }
  }
}

/* ==========================================================================
   Match / lifecycle
   ========================================================================== */
const keys = new Set();
let firingInput = false, focusInput = false, lastFrame = performance.now();
let _touchFire = false, _touchAim = false;
let _aimTarget = null;

function resetCombatant(c, full) {
  c.alive = true; c.hp = c.maxHp; c.shield = c.maxShield; c.spawnInvuln = 1.6;
  c.pos.set(c.spawn.x, 0, c.spawn.z); c.y = 0; c.vy = 0; c.vel.set(0, 0, 0);
  c.yaw = c.team === 'alpha' ? 0 : Math.PI; c.pitch = 0; c.animYaw = c.yaw;
  if (c.isPlayer) c.magSize = gun.mag;
  c.ammo = c.magSize; c.reloadTimer = 0; c.fireCooldown = 0; c.dashTimer = 0; c.overdriveTimer = 0;
  c.lastDamageTime = 99; c.lastDamager = null; c.respawnTimer = 0;
  c.forwardVis = 0; c.strafeVis = 0; c.speedVis = 0;
  if (c.ai) Object.assign(c.ai, { target: null, prevTarget: null, goal: null, goalTimer: 0, thinkTimer: Math.random() * 0.2, reactTimer: 0, wasVisible: false, dodgeCooldown: rnd(2.2, 0.6), burstLeft: 0, burstPause: 0, stuckTimer: 0, escapeT: 0, escapeX: 0, escapeZ: 0, lastX: c.pos.x, lastZ: c.pos.z });
  if (full) { c.dashCooldown = 0; c.pulseCooldown = 0; c.overdriveMeter = 0; }
  c.char.flash = 0; c.char.recoil = 0; c.char.muzzleTimer = 0; c.char.muzzleFlash.visible = false;
  c.char.group.visible = true;
  c.char.group.position.set(c.pos.x, 0, c.pos.z); c.char.group.rotation.y = c.yaw;
}

function respawnCombatant(c) {
  resetCombatant(c, false);
  c.spawnInvuln = 1.8;
  const col = teamColor(c.team);
  const p = new THREE.Vector3(c.pos.x, 0, c.pos.z);
  fx.ring(p, col, 3.0, 0.55); fx.ring(p, 0xffffff, 1.8, 0.35);
  fx.burst(new THREE.Vector3(c.pos.x, 1.1, c.pos.z), col, 20, 5, 0.55);
  fx.glow(new THREE.Vector3(c.pos.x, 1.3, c.pos.z), col, 1.2, 4.5, 0.4, 0.85);
  fx.light(new THREE.Vector3(c.pos.x, 2, c.pos.z), col, 90, 12, 0.4);
  if (c.isPlayer) {
    cam.yaw = 0; cam.pitch = -0.055; cam.snap = true; cam.shake = 0; cam.kick = 0; cam.fovKick = 0; cam.deadT = 0;
    audio.respawn(); whiteFlashPulse(0.3);
  }
}

function resetMatch() {
  fx.clear();
  pulse.active = false; pulse.mesh.visible = false;
  match.scoreA = 0; match.scoreO = 0; match.timer = MATCH_TIME; match.elapsed = 0; match.firstBlood = false;
  match.lastTickSecond = -1; match.winner = null; match.reason = ''; match.pendingMP = null; match.countdown = 0; match.endingTimer = 0;
  for (const c of combatants) {
    c.kills = c.deaths = c.damageDealt = c.shots = c.hits = c.headshots = c.streak = c.bestStreak = 0;
    resetCombatant(c, true);
    if (c.np) { c.np.shown = false; c.np.el.style.display = 'none'; }
  }
  els.killFeed.innerHTML = '';
  els.dmgLayer.innerHTML = '';
  els.hitmarker.className = 'hitmarker';
  els.announce.className = 'announce';
  announceTimer = 0;
  world.resetPickups();
  cam.yaw = 0; cam.pitch = -0.055; cam.snap = true; cam.shake = 0; cam.kick = 0; cam.fovKick = 0; cam.shoulder = 0.78; cam.deadT = 0;
  whiteFlash = 0; vignette = 0; lowFx = 0; hurtSfxT = 0; botSfxT = 0;
  firingInput = false; focusInput = false; _touchFire = false; _touchAim = false; keys.clear(); resetTouch(); resetAimState();
  buildMagPips(gun.mag);
  els.scoreAlpha.textContent = '0'; els.scoreOmega.textContent = '0';
  world.updateScoreboard(0, 0, formatTime(MATCH_TIME));
  updateHUD(true);
}

function startMatch() {
  audio.init();
  audio.setVolume(settings.volume); audio.setMuted(settings.muted);
  audioUnlocked = true;
  audio.startMusic('match');
  closeAllModals();
  resetMatch();
  match.phase = 'countdown'; match.countdown = 2.4; match.countStep = 3;
  setState('playing');
  announce('MATCH START', '3', 'FIRST TO 10 ELIMINATIONS · 2V2', '', 0.85);
  audio.announce('info');
  requestLock();
  syncHeroesInstant();
  syncCameraInstant();
  lastFrame = performance.now();
}

function endMatch(winner, reason) {
  if (match.phase !== 'live' && match.phase !== 'countdown') return;
  match.phase = 'ending'; match.winner = winner; match.reason = reason; match.endingTimer = 1.7;
  firingInput = false; focusInput = false; _touchFire = false; resetTouch(); resetAimState();
  const isDraw = winner === 'draw';
  const title = winner === 'alpha' ? 'VICTORY' : winner === 'omega' ? 'DEFEAT' : 'DRAW';
  announce('MATCH COMPLETE', title, reason, winner === 'alpha' ? 'gold' : winner === 'omega' ? 'danger' : '', 1.8);
  audio.announce(winner === 'omega' ? 'danger' : 'info');
}

function showGameOver() {
  if (match.phase === 'gameover') return;
  match.phase = 'gameover';
  setState('gameover');
  if (document.pointerLockElement === canvasEl) document.exitPointerLock();
  const won = match.winner === 'alpha', lost = match.winner === 'omega';
  els.gameover.classList.remove('victory', 'defeat');
  if (won) els.gameover.classList.add('victory'); else if (lost) els.gameover.classList.add('defeat');
  els.goTitle.textContent = won ? 'VICTORY' : lost ? 'DEFEAT' : 'DRAW';
  els.goKicker.textContent = match.reason === 'TIME EXPIRED' ? 'TIME EXPIRED' : 'MATCH COMPLETE';
  els.goA.textContent = match.scoreA; els.goO.textContent = match.scoreO;
  let mvp = null, best = -1;
  for (const c of combatants) {
    const score = c.kills * 120 + c.damageDealt * 0.85 + c.hits * 2;
    if (score > best) { best = score; mvp = c; }
  }
  els.goMvpName.textContent = mvp ? mvp.name : '—';
  const acc = player.shots > 0 ? Math.round((player.hits / player.shots) * 100) : 0;
  els.statKills.textContent = player.kills;
  els.statDamage.textContent = Math.round(player.damageDealt);
  els.statAccuracy.textContent = acc + '%';
  els.statHeadshots.textContent = player.headshots;
  els.statStreak.textContent = player.bestStreak;
  els.statTime.textContent = formatTime(match.elapsed);
  // Cores payout: eliminations + damage + victory bonus.
  const earned = Math.max(12, Math.round(player.kills * 12 + player.damageDealt * 0.1 + (won ? 50 : player.kills > 0 ? 15 : 0)));
  profile.cores += earned;
  saveProfile();
  updateCoreDisplays(true);
  els.goReward.innerHTML = `CORES EARNED <b>+${earned}</b> · BANK <span>${profile.cores}</span>`;
  if (won) audio.victory(); else if (lost) audio.defeat();
  hideAnnounce();
  lastFrame = performance.now();
}

const SCENE_BY_STATE = { menu: 'menu', playing: 'match', paused: 'paused', gameover: 'gameover' };
let audioUnlocked = false;
function unlockAudio() {
  audio.init();
  const sc = SCENE_BY_STATE[match.state] || 'menu';
  if (!audioUnlocked) {
    audioUnlocked = true;
    audio.startMusic(sc);
  } else {
    audio.setScene(sc);
    if (!audio.musicOn) audio.startMusic(sc);
  }
}
function sceneAudio() {
  const sc = SCENE_BY_STATE[match.state] || 'menu';
  if (audioUnlocked) {
    if (!audio.musicOn) audio.startMusic(sc);
    else audio.setScene(sc);
  } else {
    audio.setScene(sc);
  }
}
function armAudioUnlock() {
  const unlock = () => {
    unlockAudio();
    window.removeEventListener('pointerdown', unlock, true);
    window.removeEventListener('keydown', unlock, true);
    window.removeEventListener('touchstart', unlock, true);
  };
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('keydown', unlock, true);
  window.addEventListener('touchstart', unlock, true);
}

function setState(s) {
  match.state = s;
  const b = document.body.classList;
  b.remove('state-menu', 'state-playing', 'state-paused', 'state-gameover');
  b.add('state-' + s);
  els.menu.classList.toggle('hidden', s !== 'menu');
  els.pause.classList.toggle('hidden', s !== 'paused');
  els.gameover.classList.toggle('hidden', s !== 'gameover');
  els.hud.setAttribute('aria-hidden', s === 'menu' || s === 'gameover' ? 'true' : 'false');
  els.nameplates.style.display = s === 'menu' || s === 'gameover' ? 'none' : '';
  if (s !== 'playing') {
    firingInput = false; focusInput = false;
    resetTouch();
    resetAimState();
  }
  sceneAudio();
}

function pauseMatch() {
  if (match.state !== 'playing' || match.phase === 'ending') return;
  setState('paused');
  closeAllModals();
  els.pauseA.textContent = match.scoreA; els.pauseO.textContent = match.scoreO;
  const pauseDesc = $('pauseDesc');
  if (pauseDesc) pauseDesc.textContent = touchMode
    ? 'Touch controls released. Jump back in when you are ready.'
    : 'Pointer lock released. Jump back in when you\'re ready.';
  if (document.pointerLockElement === canvasEl) document.exitPointerLock();
  keys.clear(); resetTouch();
  audio.uiBack();
}
function resumeMatch() {
  if (match.state !== 'paused') return;
  closeAllModals();
  setState('playing');
  audio.init(); audio.ui();
  requestLock();
  lastFrame = performance.now();
}
function quitToMenu() {
  if (document.pointerLockElement === canvasEl) document.exitPointerLock();
  keys.clear(); firingInput = false; focusInput = false; _touchFire = false; resetTouch();
  closeAllModals();
  match.phase = 'idle'; match.winner = null;
  fx.clear(); pulse.active = false; pulse.mesh.visible = false;
  whiteFlash = 0; vignette = 0; lowFx = 0; hurtSfxT = 0; botSfxT = 0; announceTimer = 0; hideAnnounce();
  els.whiteFlash.style.opacity = '0'; els.damageVignette.style.opacity = '0'; els.lowHealth.style.opacity = '0';
  setState('menu');
  resetMenuShowcase();
  audio.uiBack();
  lastFrame = performance.now();
}
function requestLock() {
  if (touchMode) return;
  try {
    const p = canvasEl.requestPointerLock?.();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch { /* relative mousemove fallback */ }
}

/* ==========================================================================
   Per-combatant timers
   ========================================================================== */
function updateTimers(c, dt) {
  c.fireCooldown = Math.max(-0.05, c.fireCooldown - dt);
  if (c.spawnInvuln > 0) c.spawnInvuln -= dt;
  c.lastDamageTime += dt;
  if (c.dashCooldown > 0) c.dashCooldown = Math.max(0, c.dashCooldown - dt);
  if (c.pulseCooldown > 0) c.pulseCooldown = Math.max(0, c.pulseCooldown - dt);
  if (c.dashTimer > 0) c.dashTimer = Math.max(0, c.dashTimer - dt);
  if (c.reloadTimer > 0) {
    c.reloadTimer -= dt;
    if (c.reloadTimer <= 0) { c.reloadTimer = 0; c.ammo = c.magSize; if (c.isPlayer) audio.reloadEnd(); }
  }
  if (c.overdriveTimer > 0) {
    c.overdriveTimer -= dt;
    if (c.overdriveTimer <= 0) {
      c.overdriveTimer = 0; c.overdriveMeter = 0; c.shield = Math.min(c.shield, c.maxShield);
      if (c.isPlayer) { cam.shake = Math.max(cam.shake, 0.14); }
    } else if (c.isPlayer) {
      c.overdriveMeter = 100 * (c.overdriveTimer / OD_DURATION);
    }
  }
  if (c.alive && c.hp > 0) {
    const regenMax = c.isPlayer && c.overdriveTimer > 0 ? c.maxShield + 60 : c.maxShield;
    if (c.lastDamageTime > 4.5 && c.shield < regenMax) c.shield = Math.min(regenMax, c.shield + 20 * dt);
  }
  if (c.bloomVis) c.bloomVis = Math.max(0, c.bloomVis - dt * 3.2);
}

/* ==========================================================================
   Input state & touch controls
   ========================================================================== */
const SENS_MOUSE = 0.00215, SENS_TOUCH = 0.0054;
const PLAYER_SPEED = 6.35, JUMP_VEL = 7.9;
const playerMove = { x: 0, z: 0, mag: 0 };
let jumpBuffer = 0;
let simTime = 0;
let menuSwayLock = false;

const touch = { joyId: null, lookId: null, fireId: null, joyCx: 0, joyCy: 0, joyR: 42, lookX: 0, lookY: 0, joyX: 0, joyY: 0, fireX: 0, fireY: 0 };

function resetJoyBase() {
  if (!els.joyBase) return;
  els.joyBase.style.left = ''; els.joyBase.style.top = ''; els.joyBase.style.bottom = '';
}
function resetTouchAim() {
  _touchAim = false;
  els.btnAim?.classList.remove('active', 'down');
  els.btnAim?.setAttribute('aria-pressed', 'false');
}
function resetAimState() {
  aim.on = false; aim.lock = null; aim.blend = 0; _aimTarget = null;
  resetTouchAim();
  document.body.classList.remove('is-aiming');
  els.crosshair?.classList.remove('aiming', 'locked');
  els.aimTag?.classList.remove('show');
}
function resetTouchFire() {
  _touchFire = false;
  touch.fireX = 0; touch.fireY = 0;
  els.btnFire?.classList.remove('down');
  if (els.fireStick) els.fireStick.style.transform = '';
  els.btnFire?.querySelectorAll('.fire-dir').forEach(d => d.classList.remove('active'));
}
function resetTouch() {
  touch.joyId = null; touch.lookId = null; touch.fireId = null;
  touch.joyX = touch.joyY = 0;
  resetTouchFire();
  resetTouchAim();
  els.joyZone?.classList.remove('active');
  if (els.joyStick) els.joyStick.style.transform = '';
  resetJoyBase();
  document.querySelectorAll('.tbtn.down').forEach(b => b.classList.remove('down'));
}

function applyTouchMode(on) {
  touchMode = on;
  document.body.classList.toggle('touch-mode', on);
  firingInput = false; focusInput = false;
  resetTouch(); resetAimState();
  if (on && document.pointerLockElement === canvasEl) document.exitPointerLock?.();
}

function updateJoyFromEvent(e) {
  const rect = els.joyZone.getBoundingClientRect();
  const dx = (e.clientX - rect.left) - touch.joyCx;
  const dy = (e.clientY - rect.top) - touch.joyCy;
  const len = Math.hypot(dx, dy);
  const dead = 0.13;
  let nx = dx / touch.joyR, ny = dy / touch.joyR;
  const nl = Math.hypot(nx, ny);
  if (nl > 1) { nx /= nl; ny /= nl; }
  if (nl < dead) { nx = 0; ny = 0; }
  touch.joyX = nx; touch.joyY = ny;
  const lim = Math.min(1, len / touch.joyR);
  const ux = len > 1e-4 ? dx / len : 0, uy = len > 1e-4 ? dy / len : 0;
  const moved = Math.hypot(nx, ny) > 0;
  const vx = moved ? ux * lim * touch.joyR : 0, vy = moved ? uy * lim * touch.joyR : 0;
  els.joyStick.style.transform = `translate(${vx.toFixed(1)}px, ${vy.toFixed(1)}px)`;
}

function bindTouch() {
  if (!els.joyZone || !els.lookZone) return;

  els.joyZone.addEventListener('pointerdown', e => {
    if (match.state !== 'playing' || !touchMode || touch.joyId !== null) return;
    touch.joyId = e.pointerId;
    try { els.joyZone.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    const rect = els.joyZone.getBoundingClientRect();
    touch.joyCx = e.clientX - rect.left; touch.joyCy = e.clientY - rect.top;
    const w = els.joyBase.offsetWidth || 118;
    touch.joyR = w * 0.37;
    els.joyBase.style.left = (touch.joyCx - w / 2) + 'px';
    els.joyBase.style.top = (touch.joyCy - w / 2) + 'px';
    els.joyBase.style.bottom = 'auto';
    els.joyZone.classList.add('active');
    updateJoyFromEvent(e);
    e.preventDefault();
  });
  els.joyZone.addEventListener('pointermove', e => {
    if (e.pointerId !== touch.joyId) return;
    updateJoyFromEvent(e);
    e.preventDefault();
  });
  const endJoy = e => {
    if (e.pointerId !== touch.joyId) return;
    touch.joyId = null; touch.joyX = touch.joyY = 0;
    els.joyZone.classList.remove('active');
    if (els.joyStick) els.joyStick.style.transform = '';
    resetJoyBase();
  };
  els.joyZone.addEventListener('pointerup', endJoy);
  els.joyZone.addEventListener('pointercancel', endJoy);
  els.joyZone.addEventListener('lostpointercapture', endJoy);

  els.lookZone.addEventListener('pointerdown', e => {
    if (match.state !== 'playing' || !touchMode || touch.lookId !== null) return;
    touch.lookId = e.pointerId;
    touch.lookX = e.clientX; touch.lookY = e.clientY;
    try { els.lookZone.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    e.preventDefault();
  });
  els.lookZone.addEventListener('pointermove', e => {
    if (e.pointerId !== touch.lookId) return;
    const dx = e.clientX - touch.lookX, dy = e.clientY - touch.lookY;
    touch.lookX = e.clientX; touch.lookY = e.clientY;
    if (match.state === 'playing') {
      cam.yaw -= dx * SENS_TOUCH * settings.sensitivity;
      cam.pitch = clamp(cam.pitch - dy * SENS_TOUCH * 0.82 * settings.sensitivity, -1.05, 1.0);
    }
    e.preventDefault();
  });
  const endLook = e => { if (e.pointerId === touch.lookId) touch.lookId = null; };
  els.lookZone.addEventListener('pointerup', endLook);
  els.lookZone.addEventListener('pointercancel', endLook);
  els.lookZone.addEventListener('lostpointercapture', endLook);

  const updateFireStick = e => {
    const rect = els.btnFire.getBoundingClientRect();
    const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
    const R = Math.max(22, Math.min(rect.width, rect.height) * 0.42);
    let dx = e.clientX - cx, dy = e.clientY - cy;
    let nx = dx / R, ny = dy / R;
    const len = Math.hypot(nx, ny);
    if (len > 1) { nx /= len; ny /= len; dx = nx * R; dy = ny * R; }
    const dead = 0.16;
    const mag = Math.hypot(nx, ny);
    touch.fireX = mag < dead ? 0 : nx;
    touch.fireY = mag < dead ? 0 : ny;
    if (els.fireStick) els.fireStick.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    const dirs = els.btnFire.querySelectorAll('.fire-dir');
    if (dirs.length === 4) {
      dirs[0].classList.toggle('active', touch.fireY < -0.25);
      dirs[1].classList.toggle('active', touch.fireY > 0.25);
      dirs[2].classList.toggle('active', touch.fireX < -0.25);
      dirs[3].classList.toggle('active', touch.fireX > 0.25);
    }
  };
  const fireDown = e => {
    if (match.state !== 'playing' || !touchMode) return;
    e.preventDefault(); e.stopPropagation();
    touch.fireId = e.pointerId;
    try { els.btnFire.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    _touchFire = true; els.btnFire.classList.add('down');
    updateFireStick(e);
  };
  const fireMove = e => {
    if (e.pointerId !== touch.fireId) return;
    e.preventDefault();
    updateFireStick(e);
  };
  const fireUp = e => {
    if (e.pointerId !== undefined && touch.fireId !== null && e.pointerId !== touch.fireId) return;
    touch.fireId = null; resetTouchFire();
  };
  els.btnFire.addEventListener('pointerdown', fireDown);
  els.btnFire.addEventListener('pointermove', fireMove);
  els.btnFire.addEventListener('pointerup', fireUp);
  els.btnFire.addEventListener('pointercancel', fireUp);
  els.btnFire.addEventListener('lostpointercapture', fireUp);

  // AIM: tap to toggle zoom / soft-lock on touch so the firing thumb stays free.
  els.btnAim?.setAttribute('aria-pressed', 'false');
  els.btnAim?.addEventListener('pointerdown', e => {
    if (match.state !== 'playing' || !touchMode) return;
    e.preventDefault(); e.stopPropagation();
    if (match.phase !== 'live' || !player.alive) return;
    _touchAim = !_touchAim;
    els.btnAim.classList.toggle('active', _touchAim);
    els.btnAim.classList.add('down');
    els.btnAim.setAttribute('aria-pressed', String(_touchAim));
    setTimeout(() => els.btnAim?.classList.remove('down'), 110);
    audio.init();
  });

  const bindAction = (el, fn) => {
    if (!el) return;
    el.addEventListener('pointerdown', e => {
      if (match.state !== 'playing') return;
      e.preventDefault(); e.stopPropagation();
      el.classList.add('down');
      try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      fn();
    });
    const up = () => el.classList.remove('down');
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
  };
  bindAction(els.btnJump, () => { if (match.phase === 'live' && player.alive) jumpBuffer = 0.15; });
  bindAction(els.btnDash, () => tryDash(player));
  bindAction(els.btnPulse, () => tryPulse());
  bindAction(els.btnSuper, () => tryOverdrive());
  bindAction(els.btnPauseMobile, () => pauseMatch());
}

function bindDesktopInput() {
  window.addEventListener('keydown', e => {
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (e.code === 'Escape') {
      if (match.state === 'playing') { pauseMatch(); e.preventDefault(); }
      else if (anyModalOpen()) { closeAllModals(); audio.uiBack(); e.preventDefault(); }
      else if (match.state === 'paused') { resumeMatch(); e.preventDefault(); }
      return;
    }
    if (match.state !== 'playing') return;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) e.preventDefault();
    keys.add(e.code);
    if (e.repeat) return;
    if (match.phase !== 'live' || !player.alive) return;
    if (e.code === 'Space') jumpBuffer = 0.15;
    else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') tryDash(player);
    else if (e.code === 'KeyQ') tryPulse();
    else if (e.code === 'KeyF') tryOverdrive();
    else if (e.code === 'KeyR') startReload(player);
  });
  window.addEventListener('keyup', e => { keys.delete(e.code); });
  window.addEventListener('blur', () => { keys.clear(); firingInput = false; focusInput = false; });

  canvasEl.addEventListener('mousedown', e => {
    if (match.state !== 'playing' || touchMode) return;
    if (e.button === 0) {
      firingInput = true;
      if (document.pointerLockElement !== canvasEl) requestLock();
    } else if (e.button === 2) {
      focusInput = true;
    }
    e.preventDefault();
  });
  window.addEventListener('mouseup', e => {
    if (e.button === 0) firingInput = false;
    else if (e.button === 2) focusInput = false;
  });
  window.addEventListener('contextmenu', e => {
    if (e.target === canvasEl || els.stage.contains(e.target)) e.preventDefault();
  });
  window.addEventListener('mousemove', e => {
    if (match.state !== 'playing' || touchMode) return;
    const locked = document.pointerLockElement === canvasEl;
    if (!locked && !(e.buttons & 1) && !(e.buttons & 2)) return;
    const mx = e.movementX || 0, my = e.movementY || 0;
    if (Math.abs(mx) > 420 || Math.abs(my) > 420) return;
    cam.yaw -= mx * SENS_MOUSE * settings.sensitivity;
    cam.pitch = clamp(cam.pitch - my * SENS_MOUSE * 0.9 * settings.sensitivity, -1.05, 1.0);
  });

  let hadLock = false;
  document.addEventListener('pointerlockchange', () => {
    const locked = document.pointerLockElement === canvasEl;
    if (locked) { hadLock = true; return; }
    if (hadLock && match.state === 'playing' && !touchMode && match.phase !== 'ending') {
      pauseMatch();
    }
    if (!locked) hadLock = false;
  });
  document.addEventListener('pointerlockerror', () => { hadLock = false; });
}

/* ==========================================================================
   Modals, settings & UI wiring
   ========================================================================== */
function closeAllModals() {
  els.howto?.classList.add('hidden');
  els.settings?.classList.add('hidden');
  els.armory?.classList.add('hidden');
}
function anyModalOpen() {
  return [els.howto, els.settings, els.armory].some(el => el && !el.classList.contains('hidden'));
}
function openModal(el) {
  if (!el) return;
  closeAllModals();
  if (el === els.armory) renderArmory();
  el.classList.remove('hidden');
  audio.init();
  audio.ui();
  keys.clear(); firingInput = false; focusInput = false;
  resetTouchFire(); resetTouchAim(); resetAimState();
}

/* ---- Cores + Armory workbench ---- */
function updateCoreDisplays(pulse = false) {
  const txt = String(profile.cores);
  const b = els.menuCores?.querySelector('b');
  if (b) b.textContent = txt;
  if (els.armoryCores) els.armoryCores.textContent = txt;
  if (pulse) {
    for (const el of [els.menuCores, els.armoryBank]) {
      if (!el) continue;
      el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump');
    }
  }
}

function renderArmory() {
  if (!els.armoryGrid) return;
  if (typeof gun === 'undefined') gun = computeGun();
  const tier = weaponTier();
  const total = tier.total;
  const maxedAll = total >= TOTAL_UPGRADES;
  els.armoryCores.textContent = String(profile.cores);
  els.armoryTierName.textContent = tierLabel(tier.tier);
  const into = maxedAll ? 5 : total % 5;
  els.armoryTierFill.style.width = (into / 5 * 100).toFixed(1) + '%';
  els.armoryTierSub.textContent = maxedAll ? 'ALL UPGRADES MASTERED' : `${tier.nextAt - total} upgrade${tier.nextAt - total === 1 ? '' : 's'} to ${tierLabel(tier.tier + 1)}`;
  els.armoryStats.textContent = `DMG ${gun.damage.toFixed(1)} · ${(1 / gun.interval).toFixed(1)} RPS · MAG ${gun.mag} · RELOAD ${gun.reload.toFixed(2)}s`;
  els.armoryGrid.innerHTML = '';
  for (const def of UPGRADE_DEFS) {
    const lv = profile.upgrades[def.id] || 0;
    const isMax = lv >= def.max;
    const cost = isMax ? 0 : def.costs[lv];
    const afford = !isMax && profile.cores >= cost;
    const card = document.createElement('div');
    card.className = 'up-card' + (isMax ? ' maxed' : '') + (afford ? ' affordable' : '');
    card.dataset.upgrade = def.id;
    card.innerHTML = `
      <div class="up-head">
        <span class="up-icon"><svg viewBox="0 0 32 32" aria-hidden="true">${def.icon}</svg></span>
        <div class="up-title"><span>${def.tag}</span><b>${def.name}</b></div>
        <span class="up-lv">LV <b>${lv}</b>/${def.max}</span>
      </div>
      <p class="up-desc">${def.desc}</p>
      <div class="up-pips">${Array.from({ length: def.max }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</div>
      <div class="up-foot">
        <span class="up-cost">${isMax ? '<b>MAXED</b>' : `<i>◈</i><b>${cost}</b>`}</span>
        <button class="up-buy" ${isMax || !afford ? 'disabled' : ''}>${isMax ? 'MAX LEVEL' : (afford ? 'UPGRADE' : 'NEED CORES')}</button>
      </div>`;
    if (!isMax) {
      const btn = card.querySelector('.up-buy');
      btn?.addEventListener('click', () => buyUpgrade(def.id));
    }
    els.armoryGrid.appendChild(card);
  }
}

function buyUpgrade(id) {
  const def = UPGRADE_DEFS.find(d => d.id === id);
  if (!def) return;
  const lv = profile.upgrades[id] || 0;
  if (lv >= def.max) return;
  const cost = def.costs[lv];
  audio.init();
  if (profile.cores < cost) { audio.deny(); return; }
  const beforeTier = weaponTier().tier;
  profile.cores -= cost;
  profile.upgrades[id] = lv + 1;
  saveProfile();
  applyGunUpgradeToPlayer();
  buildMagPips(gun.mag);
  const afterTier = weaponTier().tier;
  updateCoreDisplays(true);
  renderArmory();
  updateHUD(true);
  audio.upgrade();
  if (afterTier > beforeTier) {
    els.armoryTierName?.classList.remove('bump');
    void els.armoryTierName?.offsetWidth;
    els.armoryTierName?.classList.add('bump');
    audio.core();
    if (match.state === 'playing') announce('WEAPON TIER UP', tierLabel(afterTier), 'VX-9 PULSE RIFLE UPGRADED', 'gold', 1.5);
  }
  const again = els.armoryGrid.querySelector(`[data-upgrade="${id}"] .up-buy`);
  if (again && !again.disabled) again.focus({ preventScroll: true });
}
function initSettingsUI() {
  els.sensRange.value = String(settings.sensitivity);
  els.sensLabel.textContent = settings.sensitivity.toFixed(2) + '×';
  els.volRange.value = String(settings.volume);
  els.volLabel.textContent = Math.round(settings.volume * 100) + '%';
  els.btnAssist.classList.toggle('on', settings.assist);
  els.btnAssist.setAttribute('aria-checked', String(settings.assist));
  els.btnInk?.classList.toggle('on', settings.ink);
  els.btnInk?.setAttribute('aria-checked', String(settings.ink));
  els.btnMenuSound.classList.toggle('muted', settings.muted);
  els.btnMenuSound.setAttribute('aria-pressed', String(settings.muted));
  els.btnAssist.addEventListener('click', () => {
    settings.assist = !settings.assist;
    els.btnAssist.classList.toggle('on', settings.assist);
    els.btnAssist.setAttribute('aria-checked', String(settings.assist));
    saveSettings(); audio.init(); audio.ui();
  });
  els.btnInk?.addEventListener('click', () => {
    settings.ink = !settings.ink;
    els.btnInk.classList.toggle('on', settings.ink);
    els.btnInk.setAttribute('aria-checked', String(settings.ink));
    applyQuality(); saveSettings(); audio.init(); audio.ui();
    lastFrame = performance.now();
  });
  els.btnMenuSound.addEventListener('click', () => {
    settings.muted = !settings.muted;
    audio.init(); audio.setMuted(settings.muted);
    els.btnMenuSound.classList.toggle('muted', settings.muted);
    els.btnMenuSound.setAttribute('aria-pressed', String(settings.muted));
    saveSettings();
    if (!settings.muted) audio.ui();
  });
}
function initUI() {
  const click = (el, fn) => { if (el) el.addEventListener('click', fn); };
  click($('btnPlay'), () => { audio.init(); audio.ui(); startMatch(); });
  click($('btnHow'), () => openModal(els.howto));
  click($('btnSettings'), () => openModal(els.settings));
  click($('btnArmory'), () => openModal(els.armory));
  click($('btnPauseSettings'), () => openModal(els.settings));
  click($('btnPauseArmory'), () => openModal(els.armory));
  click($('btnGoArmory'), () => openModal(els.armory));
  click($('btnResume'), () => resumeMatch());
  click($('btnQuit'), () => quitToMenu());
  click($('btnAgain'), () => startMatch());
  click($('btnMenu'), () => quitToMenu());

  document.querySelectorAll('[data-close]').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.close;
      if (id && els[id]) els[id].classList.add('hidden');
      audio.init(); audio.uiBack();
      lastFrame = performance.now();
    });
  });
  [els.howto, els.settings, els.armory].forEach(modal => {
    if (!modal) return;
    modal.addEventListener('pointerdown', e => {
      if (e.target === modal) {
        modal.classList.add('hidden');
        audio.uiBack();
        lastFrame = performance.now();
      }
    });
  });

  document.querySelectorAll('#qualityGrid .seg-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const q = btn.dataset.quality;
      if (!['auto', 'performance', 'high', 'ultra'].includes(q)) return;
      settings.quality = q;
      applyQuality(); saveSettings(); audio.init(); audio.ui();
    });
  });
  els.sensRange.addEventListener('input', () => {
    settings.sensitivity = clamp(parseFloat(els.sensRange.value) || 1, 0.3, 2.2);
    els.sensLabel.textContent = settings.sensitivity.toFixed(2) + '×';
    saveSettings();
  });
  els.volRange.addEventListener('input', () => {
    settings.volume = clamp(parseFloat(els.volRange.value) || 0, 0, 1);
    els.volLabel.textContent = Math.round(settings.volume * 100) + '%';
    audio.init(); audio.setVolume(settings.volume);
    saveSettings();
  });
  initSettingsUI();
  bindTouch();
  bindDesktopInput();
}

/* ==========================================================================
   Movement physics + bot AI
   ========================================================================== */
function moveBody(c, dt) {
  const dashMul = c.isPlayer ? 1 : 0.82;
  if (c.dashTimer > 0) {
    c.vel.x = c.dashDir.x * DASH_SPEED * dashMul;
    c.vel.z = c.dashDir.z * DASH_SPEED * dashMul;
  }
  c.pos.x += c.vel.x * dt;
  c.pos.z += c.vel.z * dt;
  const push = resolveCircle(c.pos, c.isPlayer ? PLAYER_RADIUS : 0.5);
  if (push.x !== 0 || push.z !== 0) {
    const pl = Math.hypot(push.x, push.z);
    if (pl > 1e-6) {
      const nx = push.x / pl, nz = push.z / pl;
      const vn = c.vel.x * nx + c.vel.z * nz;
      if (vn < 0) { c.vel.x -= vn * nx; c.vel.z -= vn * nz; }
    }
  }
  if (!c.grounded || c.vy > 0) {
    c.vy -= GRAVITY * dt;
    c.y += c.vy * dt;
    if (c.y <= 0) { c.y = 0; c.vy = 0; c.grounded = true; }
  }
  c.pos.y = c.y;
}

function separateCombatants() {
  for (let i = 0; i < combatants.length; i++) {
    const a = combatants[i];
    if (!a.alive) continue;
    for (let j = i + 1; j < combatants.length; j++) {
      const b = combatants[j];
      if (!b.alive) continue;
      let dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
      const minD = 0.95;
      const d2 = dx * dx + dz * dz;
      if (d2 >= minD * minD) continue;
      let d = Math.sqrt(d2);
      if (d < 1e-4) { dx = 1; dz = 0; d = 1; }
      const push = (minD - d) * 0.5;
      const ux = dx / d, uz = dz / d;
      a.pos.x -= ux * push; a.pos.z -= uz * push;
      b.pos.x += ux * push; b.pos.z += uz * push;
      resolveCircle(a.pos, a.isPlayer ? PLAYER_RADIUS : 0.5);
      resolveCircle(b.pos, b.isPlayer ? PLAYER_RADIUS : 0.5);
    }
  }
}

const _probe = { x: 0, z: 0 };
function probeBlock(x, z, dx, dz, dist) {
  _probe.x = x + dx * dist; _probe.z = z + dz * dist;
  resolveCircle(_probe, 0.55);
  return Math.hypot(_probe.x - (x + dx * dist), _probe.z - (z + dz * dist));
}
const _steerOut = { x: 0, z: 0 };
function steerBot(c, desiredX, desiredZ) {
  const base = Math.atan2(desiredX, desiredZ);
  const offs = [0, 0.34, -0.34, 0.72, -0.72, 1.15, -1.15, 1.62, -1.62, 2.3, -2.3, Math.PI];
  let bestA = base, bestScore = -1e9;
  for (let i = 0; i < offs.length; i++) {
    const a = base + offs[i];
    const dx = Math.sin(a), dz = Math.cos(a);
    const p1 = probeBlock(c.pos.x, c.pos.z, dx, dz, 1.2);
    const p2 = probeBlock(c.pos.x, c.pos.z, dx, dz, 2.4);
    const p3 = probeBlock(c.pos.x, c.pos.z, dx, dz, 3.9);
    const block = (p1 > 0.03 ? 2.6 : 0) + (p2 > 0.03 ? 1.5 : 0) + (p3 > 0.03 ? 0.7 : 0);
    const score = Math.cos(offs[i]) * 1.7 - block;
    if (score > bestScore) { bestScore = score; bestA = a; }
  }
  _steerOut.x = Math.sin(bestA); _steerOut.z = Math.cos(bestA);
  return _steerOut;
}

function botThink(c) {
  const ai = c.ai;
  let best = null, bestScore = 1e9;
  for (const t of combatants) {
    if (!t.alive || t.team === c.team) continue;
    const d = Math.hypot(t.pos.x - c.pos.x, t.pos.z - c.pos.z);
    const vis = d < 46 && combatantLOS(c, t);
    const score = d - (vis ? 6.5 : 0) - (t === ai.target ? 2.2 : 0);
    if (score < bestScore) { bestScore = score; best = t; }
  }
  if (best !== ai.target) {
    ai.target = best; ai.reactTimer = 0; ai.wasVisible = false; ai.burstLeft = 0;
  }
  if (!best) { ai.goal = null; return; }
  const dx = best.pos.x - c.pos.x, dz = best.pos.z - c.pos.z;
  const d = Math.hypot(dx, dz) || 1;
  const ux = dx / d, uz = dz / d;
  const want = (ai.prefMin + ai.prefMax) * 0.5;
  const flank = 2.3 + Math.random() * 1.3;
  const px = -uz * ai.strafeDir, pz = ux * ai.strafeDir;
  let gx = best.pos.x - ux * want + px * flank;
  let gz = best.pos.z - uz * want + pz * flank;
  if (!isFreePoint(gx, gz, 0.95)) {
    gx = best.pos.x - ux * want; gz = best.pos.z - uz * want;
    if (!isFreePoint(gx, gz, 0.9)) {
      gx = c.pos.x + px * 2.2 - ux * 0.6; gz = c.pos.z + pz * 2.2 - uz * 0.6;
      if (!isFreePoint(gx, gz, 0.9)) { gx = c.pos.x; gz = c.pos.z; }
    }
  }
  ai.goal = { x: gx, z: gz };
  ai.goalTimer = rnd(0.55, 0.32);
}

function updateBot(c, dt, live) {
  const ai = c.ai;
  if (!c.alive) return;
  if (!live) {
    c.vel.x = damp(c.vel.x, 0, 12, dt); c.vel.z = damp(c.vel.z, 0, 12, dt);
    moveBody(c, dt);
    return;
  }
  const t = ai.target && ai.target.alive ? ai.target : null;
  let visible = false, dist = 999, yawToT = c.yaw;
  if (t) {
    const dx = t.pos.x - c.pos.x, dz = t.pos.z - c.pos.z;
    dist = Math.hypot(dx, dz);
    visible = dist <= ai.maxRange + 6 && combatantLOS(c, t);
    yawToT = Math.atan2(-dx, -dz);
  }
  ai.dist = dist;

  ai.thinkTimer -= dt; ai.strafeTimer -= dt; ai.goalTimer -= dt;
  if (ai.strafeTimer <= 0) {
    ai.strafeTimer = rnd(1.9, 0.75);
    if (Math.random() < 0.72) ai.strafeDir *= -1;
  }
  if (ai.goalTimer <= 0) ai.goal = null;
  if (ai.thinkTimer <= 0) { ai.thinkTimer = rnd(0.42, 0.24); botThink(c); }
  if (!t) {
    c.vel.x = damp(c.vel.x, 0, 10, dt); c.vel.z = damp(c.vel.z, 0, 10, dt);
    moveBody(c, dt);
    return;
  }

  if (visible) {
    if (!ai.wasVisible) { ai.reactTimer = 0; ai.burstLeft = 0; }
    ai.reactTimer += dt; ai.wasVisible = true;
  } else {
    if (ai.wasVisible) ai.burstLeft = 0;
    ai.reactTimer = 0; ai.wasVisible = false;
  }

  /* ---------- choose desired steering direction ---------- */
  let dx = 0, dz = 0;
  let escaping = false;
  if (ai.escapeT > 0) {
    ai.escapeT -= dt;
    const ex = ai.escapeX - c.pos.x, ez = ai.escapeZ - c.pos.z;
    const el = Math.hypot(ex, ez);
    if (el < 0.7) ai.escapeT = 0;
    else { dx = ex / el; dz = ez / el; escaping = true; }
  }
  if (!escaping) {
    const tx = (t.pos.x - c.pos.x) / (dist || 1), tz = (t.pos.z - c.pos.z) / (dist || 1);
    if (visible) {
      if (ai.goal) {
        const gx = ai.goal.x - c.pos.x, gz = ai.goal.z - c.pos.z;
        const gl = Math.hypot(gx, gz);
        if (gl > 0.15) { dx += (gx / gl) * 0.7; dz += (gz / gl) * 0.7; }
      }
      const perpX = -tz * ai.strafeDir, perpZ = tx * ai.strafeDir;
      dx += perpX * 0.9; dz += perpZ * 0.9;
      const want = (ai.prefMin + ai.prefMax) * 0.5;
      let radial = clamp((dist - want) * 0.18, -0.35, 0.35);
      if (dist < ai.prefMin * 0.72) radial = -1.2;
      else if (dist > ai.prefMax * 1.25) radial = 1.2;
      dx += tx * radial; dz += tz * radial;
    } else if (ai.goal && ai.goalTimer > 0) {
      const gx = ai.goal.x - c.pos.x, gz = ai.goal.z - c.pos.z;
      const gl = Math.hypot(gx, gz) || 1;
      dx = gx / gl; dz = gz / gl;
    } else {
      dx = tx; dz = tz;
    }
  }
  let dl = Math.hypot(dx, dz);
  if (dl < 0.05) {
    const perpX = -((t.pos.z - c.pos.z) / (dist || 1)) * ai.strafeDir;
    const perpZ = ((t.pos.x - c.pos.x) / (dist || 1)) * ai.strafeDir;
    dx = perpX; dz = perpZ; dl = 1;
  }
  dx /= dl; dz /= dl;

  /* ---------- obstacle clearance ---------- */
  const st = steerBot(c, dx, dz);
  const acc = c.grounded ? 9 : 3;
  const top = ai.speed * (visible ? 1 : 0.94);
  c.vel.x = damp(c.vel.x, st.x * top, acc, dt);
  c.vel.z = damp(c.vel.z, st.z * top, acc, dt);

  /* ---------- stuck recovery ---------- */
  const speedNow = Math.hypot(c.vel.x, c.vel.z);
  if (speedNow < ai.speed * 0.22) ai.stuckTimer += dt; else ai.stuckTimer = Math.max(0, ai.stuckTimer - dt * 2.2);
  if (ai.stuckTimer > 0.42) {
    ai.stuckTimer = 0;
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * TAU, r = rnd(6.4, 3.2);
      const ex = c.pos.x + Math.sin(a) * r, ez = c.pos.z + Math.cos(a) * r;
      if (isFreePoint(ex, ez, 0.95) && hasLOS(c.pos.x, 1.4, c.pos.z, ex, 1.4, ez)) {
        ai.escapeX = ex; ai.escapeZ = ez; ai.escapeT = 1.25;
        break;
      }
    }
    if (c.grounded && Math.random() < 0.35) { c.vy = 6.6; c.grounded = false; c.y = 0.01; }
  }

  /* ---------- facing / aim ---------- */
  const faceYaw = (visible || dist < 16) ? yawToT : (speedNow > 0.5 ? Math.atan2(-c.vel.x, -c.vel.z) : c.yaw);
  c.yaw = dampAngle(c.yaw, faceYaw, ai.turnRate, dt);
  const eyeY = c.pos.y + 1.6 * c.scale;
  const ty = t.pos.y + 1.25 * t.scale;
  const targetPitch = Math.atan2(ty - eyeY, Math.max(1.5, dist));
  c.pitch = damp(c.pitch, clamp(targetPitch, -0.55, 0.55), 8, dt);

  /* ---------- firing ---------- */
  if (ai.burstPause > 0) ai.burstPause = Math.max(0, ai.burstPause - dt);
  const angDiff = Math.abs(wrapAngle(yawToT - c.yaw));
  if (visible && dist <= ai.maxRange && ai.reactTimer >= ai.reaction && angDiff < 0.24 && c.reloadTimer <= 0) {
    if (c.ammo <= 0) startReload(c);
    else if (ai.burstPause <= 0) {
      if (ai.burstLeft <= 0) ai.burstLeft = ai.burst;
      if (c.fireCooldown <= 0 && ai.burstLeft > 0) {
        botFire(c, t);
        ai.burstLeft--;
        if (ai.burstLeft <= 0) {
          ai.burstPause = (ai.pauseBase || 0.55) * rnd(1.35, 0.8);
          if (ai.ammo <= 0) startReload(c);
        }
      }
    }
  } else if ((!visible || dist > ai.maxRange) && c.reloadTimer <= 0 && c.ammo < c.magSize * 0.4) {
    startReload(c);
  }

  moveBody(c, dt);
}

/* ==========================================================================
   Player controller
   ========================================================================== */
function updatePlayerMoveInput() {
  let fwd = 0, strafe = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) fwd += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) fwd -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) strafe += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) strafe -= 1;
  if (touchMode) { strafe += touch.joyX; fwd += -touch.joyY; }
  let mag = Math.hypot(fwd, strafe);
  if (mag > 0.08) {
    if (mag > 1) { fwd /= mag; strafe /= mag; mag = 1; }
    const sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw);
    const fx = -sy, fz = -cy, rx = cy, rz = -sy;
    playerMove.x = fx * fwd + rx * strafe;
    playerMove.z = fz * fwd + rz * strafe;
    playerMove.mag = mag;
  } else {
    playerMove.x = 0; playerMove.z = 0; playerMove.mag = 0;
  }
}

function updatePlayer(dt, live) {
  const c = player;
  if (!c.alive) return;
  if (live && c.dashTimer <= 0) {
    const spd = PLAYER_SPEED + (c.overdriveTimer > 0 ? 0.45 : 0);
    const accel = c.grounded ? 15 : 4.6;
    c.vel.x = damp(c.vel.x, playerMove.x * spd, accel, dt);
    c.vel.z = damp(c.vel.z, playerMove.z * spd, accel, dt);
  } else if (!live) {
    c.vel.x = damp(c.vel.x, 0, 12, dt);
    c.vel.z = damp(c.vel.z, 0, 12, dt);
  }
  if (jumpBuffer > 0) jumpBuffer = Math.max(0, jumpBuffer - dt);
  if (live && jumpBuffer > 0 && c.grounded && c.dashTimer <= 0) {
    c.vy = JUMP_VEL; c.grounded = false; c.y = 0.01; jumpBuffer = 0;
    audio.jump();
    fx.ring({ x: c.pos.x, y: 0.08, z: c.pos.z }, 0x35e8ff, 0.9, 0.26);
  }
  const wasGrounded = c.grounded;
  moveBody(c, dt);
  if (!wasGrounded && c.grounded) {
    fx.ring({ x: c.pos.x, y: 0.07, z: c.pos.z }, 0x62ecff, 0.85, 0.24);
  }
  c.yaw = cam.yaw;
  c.pitch = cam.pitch;
}

/* ==========================================================================
   Camera rig
   ========================================================================== */
const _camPivot = new THREE.Vector3(), _camWant = new THREE.Vector3(), _camBack = new THREE.Vector3();
function updateCamera(dt, time) {
  cam.kick = damp(cam.kick, 0, 15, dt);
  cam.shake = Math.max(0, cam.shake - dt * (1.5 + cam.shake * 2.4));
  cam.fovKick = damp(cam.fovKick, 0, 6.5, dt);

  if (match.state === 'playing') {
    if (player.alive) {
      const s = player.scale;
      const aimK = clamp(aim.blend, 0, 1);
      cam.shoulder = damp(cam.shoulder, lerp(0.82, 0.58, aimK), 10, dt);
      const distBase = lerp(3.95, 3.3, aimK);
      _camPivot.set(player.pos.x, player.pos.y + 1.52 * s, player.pos.z);
      const sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw);
      const sp = Math.sin(cam.pitch), cp = Math.cos(cam.pitch);
      const fx = -sy * cp, fy = sp, fz = -cy * cp;
      const rx = cy, rz = -sy;
      _camWant.set(_camPivot.x + rx * cam.shoulder, _camPivot.y + 0.09, _camPivot.z + rz * cam.shoulder);
      _camBack.set(-fx, -fy, -fz);
      const hit = world.raycast(_camWant, _camBack, distBase + 0.4);
      let dist = distBase;
      if (hit && hit.kind !== 'ground' && hit.distance < distBase + 0.4) {
        dist = Math.max(0.72, hit.distance - 0.3);
      }
      _camWant.addScaledVector(_camBack, dist);
      if (_camWant.y < 0.34) _camWant.y = 0.34;
      const k = cam.snap ? 1 : 1 - Math.exp(-22 * dt);
      cam.pos.lerp(_camWant, k);
      cam.snap = false;
      const sh = cam.shake;
      camera.position.set(
        cam.pos.x + (Math.random() * 2 - 1) * sh * 0.085,
        cam.pos.y + (Math.random() * 2 - 1) * sh * 0.085,
        cam.pos.z + (Math.random() * 2 - 1) * sh * 0.085
      );
      camera.rotation.set(
        cam.pitch + cam.kick + (Math.random() * 2 - 1) * sh * 0.024,
        cam.yaw + (Math.random() * 2 - 1) * sh * 0.024,
        (Math.random() * 2 - 1) * sh * 0.02,
        'YXZ'
      );
      const targetFov = 74 + cam.fovKick - aimK * 15 - (player.overdriveTimer > 0 ? 2 : 0);
      cam.fovCur = damp(cam.fovCur, targetFov, 11, dt);
      if (Math.abs(camera.fov - cam.fovCur) > 0.01) {
        camera.fov = cam.fovCur; camera.updateProjectionMatrix();
      }
    } else {
      cam.deadT += dt;
      const a = cam.yaw + 0.4 + cam.deadT * 0.36;
      const cx = player.pos.x, cz = player.pos.z;
      _camWant.set(cx + Math.sin(a) * 5.4, 2.25 + Math.min(2.6, cam.deadT * 0.85), cz + Math.cos(a) * 5.4);
      _camPivot.set(cx, 1.5, cz);
      _camBack.subVectors(_camWant, _camPivot);
      const dl = _camBack.length() || 1;
      _camBack.divideScalar(dl);
      const hit = world.raycast(_camPivot, _camBack, dl);
      if (hit && hit.kind !== 'ground' && hit.distance < dl) {
        _camWant.copy(_camPivot).addScaledVector(_camBack, Math.max(1.2, hit.distance - 0.3));
      }
      cam.pos.lerp(_camWant, 1 - Math.exp(-5 * dt));
      cam.snap = false;
      camera.position.copy(cam.pos);
      camera.up.set(0, 1, 0);
      camera.lookAt(cx, 1.3, cz);
      cam.fovCur = damp(cam.fovCur, 62, 4, dt);
      if (Math.abs(camera.fov - cam.fovCur) > 0.01) { camera.fov = cam.fovCur; camera.updateProjectionMatrix(); }
    }
  } else if (match.state === 'menu') {
    updateMenuCamera(dt, time);
  } else if (match.state === 'gameover') {
    updateGameOverCamera(dt, time);
  }
}

const MENU_POSES = [
  { x: 0.72, z: 7.3, yaw: Math.PI - 0.1 },
  { x: 0.05, z: 8.7, yaw: Math.PI + 0.2 },
  { x: 1.35, z: 8.2, yaw: Math.PI + 0.05 },
  { x: 2.0, z: 6.4, yaw: Math.PI - 0.18 },
];
function updateMenuCamera(dt, time) {
  const aspect = W0() / Math.max(1, H0());
  const portrait = aspect < 0.9;
  const sway = Math.sin(time * 0.13);
  if (portrait) {
    camera.position.set(1.35 + sway * 0.5, 2.75 + Math.sin(time * 0.19) * 0.14, 14.4 + Math.cos(time * 0.13) * 0.3);
    camera.up.set(0, 1, 0);
    camera.lookAt(1.05, 2.0, 7.6);
    camera.fov = 64;
  } else {
    camera.position.set(0.3 + sway * 0.55, 2.05 + Math.sin(time * 0.18) * 0.12, 13.3 + Math.cos(time * 0.13) * 0.3);
    camera.up.set(0, 1, 0);
    camera.lookAt(0.08, 1.4, 7.8);
    camera.fov = 58;
  }
  camera.updateProjectionMatrix();
  camera.rotation.z += Math.sin(time * 0.21) * 0.008;
}
function updateGameOverCamera(dt, time) {
  const a = time * 0.09 + 0.55;
  camera.position.set(Math.sin(a) * 12.2, 7.4 + Math.sin(time * 0.27) * 0.45, Math.cos(a) * 12.2);
  camera.up.set(0, 1, 0);
  camera.lookAt(0, 1.6, 0);
  camera.fov = 60; camera.updateProjectionMatrix();
}
function syncHeroesInstant() {
  for (const c of combatants) {
    c.char.group.visible = c.alive;
    if (!c.alive) continue;
    updateHero(c.char, 1 / 60, {
      time: simTime, x: c.pos.x, y: c.pos.y, z: c.pos.z, yaw: c.yaw, speed: 0, maxSpeed: 7,
      grounded: true, forward: 0, strafe: 0, aimPitch: c.isPlayer ? cam.pitch : 0, ringVisible: true,
    });
  }
}
function syncCameraInstant() {
  cam.snap = true;
  updateCamera(1 / 60, simTime);
}
function resetMenuShowcase() {
  for (let i = 0; i < combatants.length; i++) {
    const c = combatants[i], p = MENU_POSES[i % MENU_POSES.length];
    c.char.group.visible = true;
    c.char.flash = 0; c.char.recoil = 0; c.char.muzzleTimer = 0; c.char.muzzleFlash.visible = false; c.char.overdriveVis = 0;
    c.char.group.position.set(p.x, 0, p.z); c.char.group.rotation.y = p.yaw;
  }
  els.nameplates.style.display = 'none';
}
function updateMenuShowcase(dt, time) {
  for (let i = 0; i < combatants.length; i++) {
    const c = combatants[i], p = MENU_POSES[i % MENU_POSES.length];
    updateHero(c.char, dt, {
      time, x: p.x + Math.sin(time * 0.32 + i * 1.9) * 0.07, y: 0, z: p.z,
      yaw: p.yaw + Math.sin(time * 0.42 + i * 1.3) * 0.08,
      speed: 0, maxSpeed: 1, grounded: true, aimPitch: 0.03 + Math.sin(time * 0.5 + i) * 0.02,
      forward: 0, strafe: 0, ringVisible: true,
    });
  }
}
function updateCombatantVisual(c, dt, time) {
  if (!c.alive) { c.char.group.visible = false; return; }
  const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw);
  const rx = Math.cos(c.yaw), rz = -Math.sin(c.yaw);
  const vx = c.vel.x, vz = c.vel.z;
  const sp = Math.hypot(vx, vz);
  const fwd = vx * fx + vz * fz, str = vx * rx + vz * rz;
  const k = 1 - Math.exp(-10 * dt);
  c.forwardVis += ((sp > 0.15 ? clamp(fwd / Math.max(1, sp), -1, 1) : 0) - c.forwardVis) * k;
  c.strafeVis += ((sp > 0.15 ? clamp(str / 6.2, -1, 1) : 0) - c.strafeVis) * k;
  updateHero(c.char, dt, {
    time, x: c.pos.x, y: c.pos.y, z: c.pos.z, yaw: c.yaw, speed: sp,
    maxSpeed: c.isPlayer ? PLAYER_SPEED : c.ai.speed, grounded: c.grounded,
    forward: c.forwardVis, strafe: c.strafeVis, aimPitch: c.pitch, torsoYaw: 0,
    reloading: c.reloadTimer > 0, overdrive: c.overdriveTimer > 0, spawning: c.spawnInvuln > 0,
    dead: false, dashing: c.dashTimer > 0, ringVisible: true,
  });
}

/* ==========================================================================
   Feedback, HUD, nameplates & radar
   ========================================================================== */
let hudCache = {};
const hud = {
  txt(key, el, val) { if (el && hudCache[key] !== val) { hudCache[key] = val; el.textContent = val; } },
  style(key, el, prop, val) { if (el && hudCache[key] !== val) { hudCache[key] = val; el.style.setProperty(prop, val); } },
  toggle(key, el, cls, on) { on = !!on; if (el && hudCache[key] !== on) { hudCache[key] = on; el.classList.toggle(cls, on); } },
  attr(key, el, name, val) { if (el && hudCache[key] !== val) { hudCache[key] = val; el.setAttribute(name, val); } },
};

function hideAnnounce() { els.announce.classList.remove('show'); }

function updateFeedback(dt) {
  if (announceTimer > 0) {
    announceTimer -= dt;
    if (announceTimer <= 0) { announceTimer = 0; hideAnnounce(); }
  }
  if (dt > 0) {
    whiteFlash = Math.max(0, whiteFlash - dt * (1.8 + whiteFlash * 2.6));
    vignette = Math.max(0, vignette - dt * 1.45);
    hurtSfxT = Math.max(0, hurtSfxT - dt);
    botSfxT = Math.max(0, botSfxT - dt);
  }
  const lowTarget = (match.state === 'playing' && player.alive && player.hp < player.maxHp * 0.36)
    ? clamp(1 - player.hp / (player.maxHp * 0.36), 0, 1) * 0.9 + Math.sin(performance.now() * 0.009) * 0.07
    : 0;
  lowFx = dt > 0 ? damp(lowFx, lowTarget, 8, dt) : lowTarget;
  els.whiteFlash.style.opacity = clamp(whiteFlash, 0, 1).toFixed(3);
  els.damageVignette.style.opacity = clamp(vignette, 0, 1).toFixed(3);
  els.lowHealth.style.opacity = clamp(lowFx, 0, 1).toFixed(3);
}

const _cf = new THREE.Vector3(), _cd = new THREE.Vector3();
function aimingAtEnemy() {
  if (!player.alive) return false;
  camera.getWorldPosition(_cf); camera.getWorldDirection(_cd);
  const comp = raycastCombatants(_cf, _cd, 72, player);
  if (!comp) return false;
  const wall = world.raycast(_cf, _cd, comp.distance);
  return !wall || wall.distance > comp.distance - 0.1;
}

const radarCtx = els.radar ? els.radar.getContext('2d') : null;
function drawRadar(time) {
  if (!radarCtx || touchMode) return;
  const ctx = radarCtx, cx = 180, cy = 180, R = 168;
  const sc = 150 / world.boundaryRadius;
  ctx.clearRect(0, 0, 360, 360);
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.clip();
  ctx.fillStyle = 'rgba(4, 10, 24, 0.5)'; ctx.fillRect(0, 0, 360, 360);

  ctx.save();
  ctx.translate(cx, cy);
  // view cone
  const cone = ctx.createRadialGradient(0, 0, 6, 0, 0, 150);
  cone.addColorStop(0, 'rgba(34, 230, 255, 0.22)'); cone.addColorStop(1, 'rgba(34, 230, 255, 0)');
  ctx.fillStyle = cone;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 152, -Math.PI / 2 - 0.62, -Math.PI / 2 + 0.62); ctx.closePath(); ctx.fill();
  // range rings
  ctx.strokeStyle = 'rgba(120, 180, 255, 0.15)'; ctx.lineWidth = 1.5;
  for (const rr of [0.34, 0.67, 1]) { ctx.beginPath(); ctx.arc(0, 0, 150 * rr, 0, TAU); ctx.stroke(); }
  ctx.rotate(cam.yaw);
  // arena boundary
  ctx.strokeStyle = 'rgba(80, 200, 255, 0.55)'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(0, 0, world.boundaryRadius * sc, 0, TAU); ctx.stroke();
  // cover
  ctx.fillStyle = 'rgba(120, 170, 255, 0.22)'; ctx.strokeStyle = 'rgba(140, 200, 255, 0.4)'; ctx.lineWidth = 1.5;
  for (const b of world.boxes) {
    const x = (b.x - b.hw) * sc, y = (b.z - b.hd) * sc, w = b.hw * 2 * sc, h = b.hd * 2 * sc;
    ctx.fillRect(x, y, w, h); ctx.strokeRect(x, y, w, h);
  }
  for (const cc of world.circles) {
    ctx.beginPath(); ctx.arc(cc.x * sc, cc.z * sc, cc.r * sc, 0, TAU); ctx.fill(); ctx.stroke();
  }
  // pickups
  for (const p of world.pickups) {
    if (!p.active) continue;
    ctx.fillStyle = 'rgba(77, 255, 166, 0.95)';
    ctx.beginPath(); ctx.arc(p.x * sc, p.z * sc, 5.5, 0, TAU); ctx.fill();
  }
  // combatants
  for (const c of combatants) {
    if (!c.alive || c.isPlayer) continue;
    const enemy = c.team !== player.team;
    ctx.fillStyle = enemy ? '#ff4189' : '#ffbd4a';
    ctx.shadowColor = enemy ? '#ff2e7a' : '#ffbd4a'; ctx.shadowBlur = 8;
    ctx.beginPath(); ctx.arc(c.pos.x * sc, c.pos.z * sc, enemy ? 5.2 : 4.8, 0, TAU); ctx.fill();
    ctx.shadowBlur = 0;
  }
  ctx.restore();

  // player arrow (fixed centre, always pointing up)
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = '#ffffff'; ctx.shadowColor = '#7ff4ff'; ctx.shadowBlur = 10;
  ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(7, 7.5); ctx.lineTo(0, 3.5); ctx.lineTo(-7, 7.5); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.restore();

  ctx.strokeStyle = 'rgba(120, 220, 255, 0.42)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.stroke();
}

const _np = new THREE.Vector3();
function updateNameplates() {
  const show = match.state === 'playing';
  for (const c of combatants) {
    if (!c.np) continue;
    if (!show || !c.alive) {
      if (c.np.shown) { c.np.shown = false; c.np.el.style.display = 'none'; }
      continue;
    }
    _np.set(c.pos.x, c.pos.y + 2.48 * c.scale, c.pos.z);
    const camDist = camera.position.distanceTo(_np);
    _np.project(camera);
    const maxDist = c.team === player.team ? 44 : 34;
    const onScreen = _np.z < 1 && _np.z > -1 && Math.abs(_np.x) < 1.12 && Math.abs(_np.y) < 1.18;
    if (!onScreen || camDist > maxDist) {
      if (c.np.shown) { c.np.shown = false; c.np.el.style.display = 'none'; }
      continue;
    }
    if (!c.np.shown) { c.np.shown = true; c.np.el.style.display = ''; }
    const x = (_np.x * 0.5 + 0.5) * W0();
    const y = (-_np.y * 0.5 + 0.5) * H0();
    const pct = clamp(((Math.max(0, c.hp) + Math.max(0, c.shield)) / (c.maxHp + c.maxShield)) * 100, 0, 100);
    const key = Math.round(pct) + '|' + Math.ceil(c.hp) + '|' + Math.ceil(c.shield);
    if (key !== c.np.last) {
      c.np.last = key;
      c.np.fill.style.width = pct.toFixed(0) + '%';
      c.np.hp.textContent = c.shield > 0.5 ? `${Math.ceil(c.hp)} + ${Math.ceil(c.shield)}` : `${Math.ceil(c.hp)}`;
    }
    c.np.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%)`;
    c.np.el.style.opacity = (clamp((maxDist - camDist) / 5, 0, 1) * (c.alive ? 1 : 0)).toFixed(2);
  }
}

function updateHUD(force = false, dt = 0) {
  if (force) hudCache = {};
  const c = player;
  const od = c.overdriveTimer > 0;
  const shMax = c.maxShield + (od ? 60 : 0);

  /* vitals */
  hud.style('shieldW', els.shieldFill, 'width', clamp(c.shield / shMax * 100, 0, 100).toFixed(1) + '%');
  hud.txt('shieldV', els.shieldVal, String(Math.max(0, Math.ceil(c.shield))));
  hud.style('healthW', els.healthFill, 'width', clamp(c.hp / c.maxHp * 100, 0, 100).toFixed(1) + '%');
  hud.txt('healthV', els.healthVal, String(Math.max(0, Math.ceil(c.hp))));
  hud.toggle('healthLow', els.healthBar, 'low', c.alive && c.hp <= c.maxHp * 0.32);
  hud.txt('hullTotal', els.hullTotal, String(Math.max(0, Math.ceil(c.hp + c.shield))));
  const invuln = c.alive && c.spawnInvuln > 0;
  hud.toggle('spawnReady', els.spawnChip, 'ready', invuln);
  hud.txt('spawnTxt', els.spawnChip, invuln ? 'SPAWN SHIELD' : 'DEPLOYED');
  const odReady = c.alive && c.overdriveMeter >= 99.5 && !od;
  hud.toggle('hudOd', els.hud, 'overdrive', od);
  hud.toggle('odChipReady', els.overdriveChip, 'ready', od || odReady);
  hud.txt('odChipTxt', els.overdriveChip, od ? 'OVERDRIVE ACTIVE' : odReady ? 'OVERDRIVE READY' : 'OVERDRIVE');

  /* abilities */
  const dashFrac = clamp(c.dashCooldown / DASH_CD, 0, 1);
  hud.toggle('abDashCool', els.abDash, 'cooling', dashFrac > 0.001);
  hud.style('dashCd', els.abDash, '--cd', dashFrac.toFixed(3));
  const pulseFrac = clamp(c.pulseCooldown / PULSE_CD, 0, 1);
  hud.toggle('abPulseCool', els.abPulse, 'cooling', pulseFrac > 0.001);
  hud.style('pulseCd', els.abPulse, '--cd', pulseFrac.toFixed(3));
  const meter = od ? clamp(100 * (c.overdriveTimer / OD_DURATION), 0, 100) : clamp(c.overdriveMeter, 0, 100);
  hud.style('superW', els.superFill, 'width', meter.toFixed(1) + '%');
  hud.txt('superPct', els.superPct, od ? 'ACTIVE' : Math.round(meter) + '%');
  hud.toggle('abSuperReady', els.abSuper, 'ready', odReady);
  hud.toggle('abSuperCool', els.abSuper, 'cooling', !od && !odReady);

  /* touch buttons */
  hud.toggle('tDashCool', els.btnDash, 'cooling', dashFrac > 0.001);
  hud.toggle('tPulseCool', els.btnPulse, 'cooling', pulseFrac > 0.001);
  hud.toggle('tSuperReady', els.btnSuper, 'ready', odReady || od);
  hud.toggle('tSuperCool', els.btnSuper, 'cooling', !od && !odReady);
  hud.style('tSuperP', els.superRing, '--p', (meter / 100).toFixed(3));
  hud.txt('mobileAmmo', els.mobileAmmo, String(c.ammo));

  /* weapon */
  hud.txt('ammoNow', els.ammoNow, String(c.ammo));
  hud.txt('ammoMax', els.ammoMax, String(c.magSize));
  hud.toggle('ammoLow', els.ammoNow.parentElement, 'low', c.ammo <= Math.ceil(c.magSize * 0.22) || c.reloadTimer > 0);
  hud.txt('weaponMode', els.weaponMode, od ? 'OVERDRIVE' : 'AUTO');
  hud.txt('weaponTier', els.weaponTier, tierLabel());
  const reloading = c.reloadTimer > 0;
  hud.txt('reloadHint', els.reloadHint, reloading ? 'RELOADING' : c.ammo <= 0 ? 'R · EMPTY' : 'R · RELOAD');
  const pipKey = c.ammo + (od ? 's' : '');
  if (hudCache.pips !== pipKey) {
    hudCache.pips = pipKey;
    for (let i = 0; i < magPips.length; i++) {
      const pip = magPips[i];
      pip.classList.toggle('spent', i >= c.ammo);
      pip.classList.toggle('super', od && i < c.ammo);
    }
  }
  hud.toggle('reloadActive', els.reloadTrack, 'active', reloading);
  hud.style('reloadW', els.reloadFill, 'width', reloading ? (clamp(1 - c.reloadTimer / gun.reload, 0, 1) * 100).toFixed(1) + '%' : '0%');

  /* scoreboard + timer */
  hud.txt('scoreA', els.scoreAlpha, String(match.scoreA));
  hud.txt('scoreO', els.scoreOmega, String(match.scoreO));
  hud.txt('timer', els.matchTimer, formatTime(match.timer));
  hud.toggle('timerUrgent', els.matchTimer, 'urgent', match.timer <= 30 && match.phase === 'live');
  const pips = [els.pipA1, els.pipA2, els.pipO1, els.pipO2];
  for (let i = 0; i < 4; i++) hud.toggle('pip' + i, pips[i], 'down', !combatants[i] || !combatants[i].alive);

  /* crosshair + aim + respawn */
  hud.toggle('chAim', els.crosshair, 'aiming', aim.on);
  hud.toggle('chLock', els.crosshair, 'locked', aim.on && !!aim.lock);
  hud.toggle('chOd', els.crosshair, 'overdrive', od);
  hud.toggle('chEnemy', els.crosshair, 'enemy', (aim.on && !!aim.lock) || aimingAtEnemy());
  hud.toggle('aimTagShow', els.aimTag, 'show', aim.on);
  hud.txt('aimTagTxt', els.aimTag, aim.on && aim.lock ? 'LOCK' : (aim.on ? 'AIM' : 'AIM'));
  hud.toggle('tAimOn', els.btnAim, 'active', touchMode && _touchAim);
  hud.style('chVis', els.crosshair, 'opacity', c.alive && match.phase !== 'ending' ? '1' : '0');
  hud.toggle('tFireDown', els.btnFire, 'down', touchMode && _touchFire);
  const deadNow = !c.alive && match.phase === 'live';
  hud.toggle('respawnShow', els.respawn, 'show', deadNow);
  if (deadNow) {
    const remain = Math.max(0, c.respawnTimer);
    const prog = clamp(1 - remain / RESPAWN_TIME, 0, 1);
    hud.style('respawnArc', els.respawnArc, 'stroke-dashoffset', (194.8 * prog).toFixed(1));
    hud.txt('respawnCnt', els.respawnCount, String(Math.max(1, Math.ceil(remain))));
  }

  /* announcement */
  hud.toggle('annShow', els.announce, 'show', announceTimer > 0);
}

/* ==========================================================================
   Match lifecycle + main loop
   ========================================================================== */
function updateMatch(dt) {
  if (match.state !== 'playing') return;
  if (match.phase === 'countdown') {
    match.countdown -= dt;
    if (match.countdown <= 0) {
      match.countdown = 0;
      match.phase = 'live';
      announce('ENGAGE', 'FIGHT!', 'FIRST TO 10 ELIMINATIONS', 'gold', 0.95);
      audio.announce('info');
    } else {
      const step = Math.max(1, Math.ceil(match.countdown / 0.8));
      if (step !== match.countStep) {
        match.countStep = step;
        announce('MATCH START', String(step), 'FIRST TO 10 ELIMINATIONS · 2V2', '', 0.78);
        audio.tick(false);
      }
    }
  } else if (match.phase === 'live') {
    match.timer -= dt; match.elapsed += dt;
    const sec = Math.ceil(Math.max(0, match.timer));
    if (sec !== match.lastTickSecond) {
      match.lastTickSecond = sec;
      world.updateScoreboard(match.scoreA, match.scoreO, formatTime(Math.max(0, match.timer)));
      if (match.timer <= 10.5 && match.timer > 0) audio.tick(true);
    }
    if (match.pendingMP) {
      match.pendingMP.t -= dt;
      if (match.pendingMP.t <= 0) {
        const txt = match.pendingMP.text; match.pendingMP = null;
        announce('MATCH POINT', txt, 'NEXT ELIMINATION DECIDES IT', 'gold', 1.65);
        audio.announce('info');
      }
    }
    if (match.timer <= 0) {
      match.timer = 0;
      const w = match.scoreA > match.scoreO ? 'alpha' : match.scoreO > match.scoreA ? 'omega' : 'draw';
      endMatch(w, 'TIME EXPIRED');
    }
  } else if (match.phase === 'ending') {
    match.endingTimer -= dt;
    if (match.endingTimer <= 0) showGameOver();
  }
}

function updateGameplay(dt) {
  const live = match.phase === 'live';
  for (const c of combatants) updateTimers(c, dt);
  if (live) {
    for (const c of combatants) {
      if (c.alive) continue;
      c.respawnTimer -= dt;
      if (c.respawnTimer <= 0) respawnCombatant(c);
    }
  }
  updatePlayerMoveInput();
  updateAim(dt);
  if (live) updatePlayerFire();
  updatePlayer(dt, live);
  for (const c of combatants) if (c.ai) updateBot(c, dt, live);
  separateCombatants();
  updatePulse(dt);
  if (live) updatePickups(dt);
  for (const c of combatants) updateCombatantVisual(c, dt, simTime);
}

let booted = false;
function render() {
  composer.render();
  if (!booted) {
    booted = true;
    setTimeout(() => els.loader.classList.add('done'), 260);
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - lastFrame) / 1000;
  lastFrame = now;
  if (!Number.isFinite(dt) || dt <= 0) dt = 1 / 60;
  dt = Math.min(dt, 0.05);
  const state = match.state;

  if (state === 'playing') {
    simTime += dt;
    updateMatch(dt);
    updateGameplay(dt);
    updateCamera(dt, simTime);
    fx.update(dt);
    world.update(dt, simTime);
    updateFeedback(dt);
    updateHUD(false, dt);
    updateNameplates();
    drawRadar(simTime);
  } else if (state === 'menu') {
    simTime += dt;
    world.update(dt, simTime);
    updateMenuShowcase(dt, simTime);
    updateCamera(dt, simTime);
    updateFeedback(dt);
  } else if (state === 'gameover') {
    simTime += dt;
    world.update(dt, simTime);
    fx.update(dt);
    updateFeedback(dt);
    updateCamera(dt, simTime);
  }
  render();
}

function onResize() {
  const w = W0(), h = H0();
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
  applyQuality();
  if (touchOverride === null) {
    const nt = detectTouch();
    if (nt !== touchMode && match.state !== 'playing' && match.state !== 'paused') applyTouchMode(nt);
  }
  lastFrame = performance.now();
}

function boot() {
  applyTouchMode(detectTouch());
  applyQuality();
  initUI();
  updateCoreDisplays();
  armAudioUnlock();
  resetMatch();
  match.phase = 'idle';
  setState('menu');
  resetMenuShowcase();
  updateFeedback(0);
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', () => setTimeout(onResize, 150));
  lastFrame = performance.now();
  requestAnimationFrame(frame);
}

boot();
