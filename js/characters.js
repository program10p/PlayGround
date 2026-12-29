// Stylised, fully procedural hero rigs with a lightweight hand-keyed animation system.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const TAU = Math.PI * 2;

export const HERO_STYLES = {
  vanguard: {
    armor: 0xe4ecfa, plate: 0x2a86ff, dark: 0x101727, glow: 0x22e6ff, visor: 0xffc857, ring: 0x22e6ff,
    scale: 1.0, width: 1.0, gun: 1.0,
  },
  echo: {
    armor: 0xffb238, plate: 0x30364f, dark: 0x121622, glow: 0xffc857, visor: 0x7df7ff, ring: 0xffc857,
    scale: 0.93, width: 0.92, gun: 0.88,
  },
  vex: {
    armor: 0x3d1749, plate: 0xff2e6e, dark: 0x150a1b, glow: 0xff2e7a, visor: 0xff3b7f, ring: 0xff3b6b,
    scale: 1.0, width: 0.94, gun: 0.96,
  },
  rook: {
    armor: 0x4a2358, plate: 0x982f58, dark: 0x170d1f, glow: 0xff6238, visor: 0xff8a3d, ring: 0xff6238,
    scale: 1.14, width: 1.16, gun: 1.22,
  },
};

function rbox(w, h, d, r = 0.08) {
  return new RoundedBoxGeometry(w, h, d, 2, Math.min(r, Math.min(w, h, d) * 0.48));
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

function makeFlashTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.2, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  x.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 4; i++) {
    x.save(); x.translate(64, 64); x.rotate(i * Math.PI / 4);
    const rg = x.createLinearGradient(-64, 0, 64, 0);
    rg.addColorStop(0, 'rgba(255,255,255,0)'); rg.addColorStop(0.5, 'rgba(255,255,255,0.95)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = rg; x.beginPath(); x.moveTo(-64, 0); x.lineTo(0, -5); x.lineTo(64, 0); x.lineTo(0, 5); x.closePath(); x.fill(); x.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createHero(scene, def, glowTex) {
  const S = HERO_STYLES[def.style] || HERO_STYLES.vanguard;
  const hero = def.style;
  const w = S.width;

  const group = new THREE.Group();
  group.position.set(def.x || 0, 0, def.z || 0);
  scene.add(group);

  const rig = new THREE.Group();
  group.add(rig);

  // Every hero owns its materials so hit flashes and overdrive glow are independent.
  const armorMat = new THREE.MeshStandardMaterial({ color: S.armor, metalness: 0.58, roughness: 0.31, envMapIntensity: 0.9 });
  const plateMat = new THREE.MeshStandardMaterial({ color: S.plate, metalness: 0.72, roughness: 0.28, envMapIntensity: 0.9 });
  const darkMat = new THREE.MeshStandardMaterial({ color: S.dark, metalness: 0.78, roughness: 0.4, envMapIntensity: 0.8 });
  const rubberMat = new THREE.MeshStandardMaterial({ color: 0x070a11, metalness: 0.15, roughness: 0.82 });
  const gunMat = new THREE.MeshStandardMaterial({ color: 0x1a2236, metalness: 0.92, roughness: 0.24, envMapIntensity: 1.0 });
  const gunTrimMat = new THREE.MeshStandardMaterial({ color: S.plate, metalness: 0.75, roughness: 0.26 });
  const glowMat = new THREE.MeshStandardMaterial({ color: S.glow, emissive: S.glow, emissiveIntensity: 2.8, metalness: 0.3, roughness: 0.22 });
  const visorMat = new THREE.MeshStandardMaterial({ color: S.visor, emissive: S.visor, emissiveIntensity: 3.0, metalness: 0.45, roughness: 0.15 });
  const ringMat = new THREE.MeshBasicMaterial({ color: S.ring, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });

  // ---------- Legs ----------
  const legPivotL = new THREE.Group(), legPivotR = new THREE.Group();
  const kneeL = new THREE.Group(), kneeR = new THREE.Group();
  const hipX = 0.235 * w;
  legPivotL.position.set(-hipX, 1.03, 0); legPivotR.position.set(hipX, 1.03, 0);
  rig.add(legPivotL, legPivotR);
  function buildLeg(pivot, knee, side) {
    add(pivot, rbox(0.26 * w, 0.44, 0.3, 0.09), darkMat, 0, -0.21, 0);
    add(pivot, rbox(0.28 * w, 0.26, 0.12, 0.06), armorMat, 0, -0.18, -0.16);
    add(pivot, new THREE.CylinderGeometry(0.115, 0.115, 0.3, 10), rubberMat, 0, 0, 0, { rz: Math.PI / 2, cast: false });
    knee.position.y = -0.43; pivot.add(knee);
    add(knee, rbox(0.25 * w, 0.2, 0.36, 0.08), plateMat, 0, 0.0, -0.05);
    add(knee, rbox(0.22 * w, 0.4, 0.26, 0.08), armorMat, 0, -0.21, 0);
    add(knee, rbox(0.13 * w, 0.24, 0.07, 0.03), glowMat, 0, -0.22, -0.145, { cast: false });
    add(knee, rbox(0.28 * w, 0.2, 0.45, 0.09), darkMat, 0, -0.47, -0.07);
    add(knee, rbox(0.24 * w, 0.08, 0.3, 0.035), plateMat, 0, -0.46, -0.19);
    add(knee, rbox(0.26 * w, 0.05, 0.1, 0.02), glowMat, 0, -0.57, 0.08, { cast: false });
  }
  buildLeg(legPivotL, kneeL, -1); buildLeg(legPivotR, kneeR, 1);

  // ---------- Torso ----------
  const torso = new THREE.Group(); torso.position.y = 1.0; rig.add(torso);
  add(torso, rbox(0.56 * w, 0.24, 0.42, 0.09), darkMat, 0, 0.06, 0);
  add(torso, rbox(0.66 * w, 0.2, 0.48, 0.08), plateMat, 0, 0.18, 0);
  add(torso, rbox(0.86 * w, 0.62, 0.52, 0.17), armorMat, 0, 0.42, 0);
  add(torso, rbox(0.68 * w, 0.3, 0.13, 0.07), plateMat, 0, 0.55, -0.26);
  add(torso, rbox(0.54 * w, 0.1, 0.08, 0.03), glowMat, 0, 0.36, -0.3, { cast: false });
  // chest reactor emblem
  add(torso, new THREE.CylinderGeometry(0.11, 0.11, 0.06, 8), gunMat, 0, 0.5, -0.33, { rx: Math.PI / 2 });
  add(torso, new THREE.CylinderGeometry(0.068, 0.068, 0.075, 8), glowMat, 0, 0.5, -0.34, { rx: Math.PI / 2, cast: false });
  // side vents
  for (const sx of [-1, 1]) {
    add(torso, rbox(0.06, 0.34, 0.28, 0.025), glowMat, sx * 0.435 * w, 0.42, 0.02, { cast: false });
    add(torso, rbox(0.05, 0.27, 0.09, 0.02), darkMat, sx * 0.458 * w, 0.42, -0.09, { cast: false });
    add(torso, rbox(0.05, 0.27, 0.09, 0.02), darkMat, sx * 0.458 * w, 0.42, 0.13, { cast: false });
  }
  // collar
  add(torso, new THREE.CylinderGeometry(0.21 * w, 0.25 * w, 0.14, 12), darkMat, 0, 0.8, 0);
  // backpack + thrusters
  add(torso, rbox(0.62 * w, 0.52, 0.28, 0.11), darkMat, 0, 0.44, 0.33);
  add(torso, rbox(0.44 * w, 0.16, 0.09, 0.035), plateMat, 0, 0.55, 0.48);
  for (const sx of [-1, 1]) {
    add(torso, new THREE.CylinderGeometry(0.085, 0.115, 0.34, 10), gunMat, sx * 0.22 * w, 0.33, 0.43, { rx: 0.15 });
    add(torso, new THREE.CylinderGeometry(0.068, 0.09, 0.06, 10), glowMat, sx * 0.22 * w, 0.155, 0.46, { rx: 0.15, cast: false });
    add(torso, rbox(0.08, 0.5, 0.16, 0.035), armorMat, sx * 0.315 * w, 0.44, 0.33);
  }

  // ---------- Head ----------
  const head = new THREE.Group(); head.position.y = 0.85; torso.add(head);
  add(head, rbox(0.52 * w, 0.46, 0.5, 0.16), armorMat, 0, 0.25, 0);
  add(head, rbox(0.42 * w, 0.15, 0.09, 0.055), visorMat, 0, 0.29, -0.235, { cast: false });
  add(head, rbox(0.4 * w, 0.13, 0.1, 0.045), darkMat, 0, 0.12, -0.225);
  add(head, new THREE.BoxGeometry(0.045, 0.11, 0.06), glowMat, 0, 0.12, -0.28, { cast: false });
  add(head, rbox(0.2 * w, 0.08, 0.08, 0.03), plateMat, 0, 0.45, -0.21);
  // ear modules
  for (const sx of [-1, 1]) {
    add(head, new THREE.CylinderGeometry(0.115, 0.115, 0.09, 10), plateMat, sx * 0.29 * w, 0.26, 0.02, { rz: Math.PI / 2 });
    add(head, new THREE.CylinderGeometry(0.06, 0.06, 0.1, 8), glowMat, sx * 0.3 * w, 0.26, 0.02, { rz: Math.PI / 2, cast: false });
  }

  if (hero === 'vanguard') {
    // swept crest + comm antenna
    const crest = add(head, rbox(0.085, 0.2, 0.52, 0.04), plateMat, 0, 0.54, 0.02, { rx: -0.18 });
    add(head, new THREE.BoxGeometry(0.03, 0.015, 0.34), glowMat, 0, 0.63, 0.02, { rx: -0.18, cast: false });
    add(head, new THREE.CylinderGeometry(0.018, 0.018, 0.3, 6), gunMat, 0.25 * w, 0.44, 0.06, { rz: -0.25 });
    add(head, new THREE.SphereGeometry(0.04, 8, 6), glowMat, 0.285 * w, 0.57, 0.06, { cast: false });
    add(head, rbox(0.06, 0.2, 0.3, 0.025), plateMat, 0, 0.1, -0.25, { rx: 0.25 });
  } else if (hero === 'echo') {
    // friendly robot: antenna, cheek discs, glowing smile-bar
    add(head, new THREE.CylinderGeometry(0.022, 0.026, 0.42, 6), gunMat, 0.17, 0.62, 0.03, { rz: -0.16 });
    add(head, new THREE.SphereGeometry(0.065, 10, 8), glowMat, 0.205, 0.82, 0.03, { cast: false });
    add(head, new THREE.SphereGeometry(0.065, 10, 8), glowMat, -0.205, 0.82, 0.03, { cast: false });
    for (const sx of [-1, 1]) {
      add(head, new THREE.CylinderGeometry(0.145, 0.145, 0.06, 14), armorMat, sx * 0.29 * w, 0.25, 0.02, { rz: Math.PI / 2 });
      add(head, new THREE.BoxGeometry(0.05, 0.05, 0.12), glowMat, sx * 0.33 * w, 0.25, -0.04, { cast: false });
    }
    add(head, rbox(0.24, 0.06, 0.05, 0.02), glowMat, 0, 0.07, -0.25, { cast: false });
    add(torso, rbox(0.5, 0.16, 0.1, 0.04), armorMat, 0, 0.33, 0.48);
  } else if (hero === 'vex') {
    // twin crescent horns and a split visor
    for (const sx of [-1, 1]) {
      const horn = add(head, new THREE.ConeGeometry(0.085, 0.48, 8), plateMat, sx * 0.24 * w, 0.58, 0.03, { rz: -sx * 0.48, rx: -0.12 });
      add(head, new THREE.SphereGeometry(0.038, 8, 6), glowMat, sx * 0.36 * w, 0.79, 0.02, { cast: false });
      add(head, rbox(0.08, 0.22, 0.36, 0.035), plateMat, 0, 0.25, 0.26, { rz: 0.2 });
    }
    add(head, new THREE.BoxGeometry(0.05, 0.16, 0.06), armorMat, 0, 0.29, -0.27);
    // shoulder blades
    for (const sx of [-1, 1]) {
      add(torso, rbox(0.1, 0.46, 0.38, 0.04), plateMat, sx * 0.5 * w, 0.78, 0.06, { rz: sx * 0.32 });
      add(torso, new THREE.ConeGeometry(0.07, 0.3, 5), glowMat, sx * 0.62 * w, 0.96, 0.04, { rz: sx * 0.42, cast: false });
    }
  } else if (hero === 'rook') {
    // heavy juggernaut helm + reactor hump
    add(head, rbox(0.64 * w, 0.18, 0.56, 0.07), plateMat, 0, 0.49, 0);
    add(head, rbox(0.3, 0.14, 0.12, 0.05), darkMat, 0, 0.06, -0.25);
    for (const sx of [-1, 1]) {
      add(head, new THREE.CylinderGeometry(0.09, 0.13, 0.22, 8), gunMat, sx * 0.3 * w, 0.46, 0.06, { rz: -sx * 0.25 });
      add(head, new THREE.SphereGeometry(0.05, 8, 6), glowMat, sx * 0.34 * w, 0.58, 0.04, { cast: false });
    }
    add(torso, rbox(0.74 * w, 0.34, 0.16, 0.08), armorMat, 0, 0.56, -0.26);
    add(torso, new THREE.CylinderGeometry(0.2, 0.24, 0.5, 10), gunMat, 0, 0.72, 0.44);
    add(torso, new THREE.BoxGeometry(0.3, 0.06, 0.06), glowMat, 0, 0.78, 0.65, { cast: false });
    add(torso, new THREE.BoxGeometry(0.06, 0.26, 0.06), glowMat, 0, 0.72, 0.66, { cast: false });
  }

  // ---------- Shoulders & arms ----------
  const armR = new THREE.Group(), armL = new THREE.Group();
  armR.position.set(0.52 * w, 0.62, 0); armL.position.set(-0.52 * w, 0.62, 0);
  torso.add(armR, armL);
  const padW = hero === 'rook' ? 0.36 : 0.28;
  const padH = hero === 'rook' ? 0.3 : 0.24;
  add(torso, rbox(padW, padH, 0.52, 0.1), plateMat, 0.5 * w, 0.67, 0, { rz: -0.18 });
  add(torso, rbox(padW, padH, 0.52, 0.1), plateMat, -0.5 * w, 0.67, 0, { rz: 0.18 });
  add(torso, rbox(padW * 0.5, 0.07, 0.34, 0.03), glowMat, 0.6 * w, 0.77, 0, { rz: -0.18, cast: false });
  add(torso, rbox(padW * 0.5, 0.07, 0.34, 0.03), glowMat, -0.6 * w, 0.77, 0, { rz: 0.18, cast: false });

  function buildArm(arm, elbow, side) {
    add(arm, rbox(0.22 * w, 0.34, 0.25, 0.085), darkMat, 0, -0.17, 0);
    add(arm, rbox(0.25 * w, 0.2, 0.28, 0.08), armorMat, 0, -0.13, 0);
    elbow.position.y = -0.32; arm.add(elbow);
    add(elbow, new THREE.SphereGeometry(0.105, 10, 8), gunMat, 0, 0, 0);
    add(elbow, rbox(0.21 * w, 0.34, 0.23, 0.08), armorMat, 0, -0.18, 0);
    add(elbow, rbox(0.08, 0.2, 0.06, 0.025), glowMat, 0, -0.18, -0.13, { cast: false });
    add(elbow, new THREE.SphereGeometry(0.115, 10, 8), darkMat, 0, -0.36, 0);
  }
  const elbowR = new THREE.Group(), elbowL = new THREE.Group();
  buildArm(armR, elbowR, 1); buildArm(armL, elbowL, -1);

  // ---------- Weapon ----------
  const weapon = new THREE.Group(); torso.add(weapon);
  const gw = S.gun;
  weapon.position.set(0.2, 0.5, -0.64);
  weapon.scale.setScalar(gw);
  add(weapon, rbox(0.17, 0.21, 0.62, 0.055), gunMat, 0, 0, -0.08);
  add(weapon, rbox(0.19, 0.08, 0.42, 0.03), gunTrimMat, 0, 0.13, -0.1);
  add(weapon, rbox(0.12, 0.11, 0.34, 0.045), armorMat, 0, -0.015, -0.43);
  add(weapon, rbox(0.1, 0.06, 0.26, 0.025), glowMat, 0, 0.06, -0.46, { cast: false });
  add(weapon, new THREE.CylinderGeometry(0.042, 0.058, 0.58, 12), gunMat, 0, 0.015, -0.66, { rx: Math.PI / 2 });
  add(weapon, new THREE.CylinderGeometry(0.068, 0.068, 0.12, 12), gunMat, 0, 0.015, -0.92, { rx: Math.PI / 2 });
  add(weapon, new THREE.CylinderGeometry(0.072, 0.072, 0.035, 12), glowMat, 0, 0.015, -0.875, { rx: Math.PI / 2, cast: false });
  add(weapon, rbox(0.1, 0.17, 0.28, 0.045), gunMat, 0, -0.015, 0.33);
  add(weapon, rbox(0.09, 0.11, 0.15, 0.035), darkMat, 0, 0.0, 0.46);
  add(weapon, rbox(0.085, 0.22, 0.11, 0.03), gunMat, 0, -0.17, 0.07, { rx: -0.22 });
  add(weapon, rbox(0.11, 0.25, 0.15, 0.035), gunTrimMat, 0, -0.19, -0.13, { rx: 0.14 });
  add(weapon, new THREE.CylinderGeometry(0.04, 0.04, 0.32, 8), glowMat, 0.105, 0.03, -0.08, { rx: Math.PI / 2, cast: false });
  add(weapon, new THREE.CylinderGeometry(0.04, 0.04, 0.32, 8), glowMat, -0.105, 0.03, -0.08, { rx: Math.PI / 2, cast: false });
  // holo sight
  add(weapon, rbox(0.11, 0.1, 0.17, 0.03), gunMat, 0, 0.21, -0.08);
  add(weapon, rbox(0.075, 0.06, 0.03, 0.015), glowMat, 0, 0.23, -0.17, { cast: false });
  if (hero === 'rook') {
    add(weapon, rbox(0.26, 0.16, 0.26, 0.05), gunTrimMat, 0, 0.0, -0.5);
    add(weapon, new THREE.CylinderGeometry(0.085, 0.085, 0.16, 10), gunMat, 0, 0.015, -0.99, { rx: Math.PI / 2 });
  } else if (hero === 'echo') {
    add(weapon, new THREE.SphereGeometry(0.08, 10, 8), glowMat, 0, -0.14, 0.16, { cast: false });
  } else if (hero === 'vex') {
    add(weapon, new THREE.ConeGeometry(0.05, 0.26, 6), gunTrimMat, 0, 0.02, -1.02, { rx: -Math.PI / 2 });
  }
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.02, -1.0); weapon.add(muzzle);

  const flashMat = new THREE.SpriteMaterial({ map: makeFlashTexture(), color: S.glow, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, toneMapped: false });
  const muzzleFlash = new THREE.Sprite(flashMat);
  muzzleFlash.position.set(0, 0.02, -1.08); muzzleFlash.scale.set(1.15, 1.15, 1); muzzleFlash.visible = false; weapon.add(muzzleFlash);
  const muzzleGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: S.glow, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false }));
  muzzleGlow.position.set(0, 0.02, -1.04); muzzleGlow.scale.set(0.72, 0.72, 1); weapon.add(muzzleGlow);

  // ---------- Underfoot ring, aura ----------
  const ring = add(group, new THREE.RingGeometry(0.56, 0.72, 48), ringMat, 0, 0.035, 0, { rx: -Math.PI / 2, cast: false, receive: false });
  add(group, new THREE.RingGeometry(0.78, 0.81, 4, 1, Math.PI / 4, Math.PI / 2), ringMat, 0, 0.034, 0, { rx: -Math.PI / 2, cast: false, receive: false });

  const aura = new THREE.Group(); aura.position.y = 1.25; rig.add(aura); aura.visible = false;
  const auraMat = new THREE.MeshBasicMaterial({ color: S.glow, wireframe: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const auraShellMat = new THREE.MeshBasicMaterial({ color: S.glow, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const auraWire = new THREE.Mesh(new THREE.IcosahedronGeometry(1.18, 1), auraMat); auraWire.scale.set(1, 1.25, 1); aura.add(auraWire);
  const auraShell = new THREE.Mesh(new THREE.SphereGeometry(1.2, 24, 16), auraShellMat); auraShell.scale.set(1, 1.25, 1); aura.add(auraShell);

  const char = {
    ...def, style: S, group, rig, torso, head, weapon, muzzle, muzzleFlash, muzzleGlow,
    legPivotL, legPivotR, kneeL, kneeR, armR, armL, elbowR, elbowL,
    armorMat, plateMat, glowMat, visorMat, ringMat, gunTrimMat,
    aura, auraMat, auraShellMat, ring,
    baseWeaponPos: weapon.position.clone(),
    aimPitch: 0, recoil: 0, flash: 0, muzzleTimer: 0, runPhase: Math.random() * TAU,
    speedVis: 0, deadPhase: 0, spawnGlow: 0, overdriveVis: 0,
  };

  // Default hold pose (tuned by eye at third-person camera distance).
  armR.rotation.set(1.12, -0.05, -0.46); elbowR.rotation.set(0.72, 0, 0.1);
  armL.rotation.set(1.18, 0.12, 0.96); elbowL.rotation.set(0.62, 0, -0.1);
  rig.scale.setScalar(S.scale);
  group.userData.char = char;
  return char;
}

export function triggerMuzzleFlash(char, strong = false) {
  char.muzzleTimer = strong ? 0.075 : 0.052;
  char.muzzleFlash.visible = true;
  char.muzzleFlash.material.rotation = Math.random() * TAU;
  const s = (strong ? 1.55 : 1.15) * (0.85 + Math.random() * 0.3);
  char.muzzleFlash.scale.set(s, s, 1);
  char.muzzleFlash.material.opacity = 1;
}

export function updateHero(char, dt, s) {
  const S = char.style;
  const time = s.time;
  const speed = s.speed || 0;
  const maxSpeed = s.maxSpeed || 7;
  const dead = !!s.dead;
  char.group.visible = !dead;
  if (dead) return;

  // ---- hit flash ----
  char.flash = Math.max(0, char.flash - dt * 8.5);
  const f = char.flash;
  char.armorMat.emissive.setRGB(f * 0.95, f * 0.85, f * 0.9);
  char.plateMat.emissive.setRGB(f * 0.55, f * 0.35, f * 0.5);

  // ---- locomotion ----
  const speedFactor = THREE.MathUtils.clamp(speed / maxSpeed, 0, 1.15);
  char.speedVis += (speedFactor - char.speedVis) * (1 - Math.exp(-dt * 12));
  const moving = char.speedVis > 0.04;
  char.runPhase += dt * (moving ? 4.2 + 7.4 * Math.min(1, char.speedVis) : 0.85);
  const p = char.runPhase;
  const amp = moving ? 0.78 * Math.min(1, char.speedVis) : 0;
  const grounded = s.grounded !== false;
  const air = grounded ? 0 : 1;
  const legL = Math.sin(p) * amp, legR = -Math.sin(p) * amp;
  char.legPivotL.rotation.x = legL + air * 0.38;
  char.legPivotR.rotation.x = legR + air * 0.12;
  char.kneeL.rotation.x = -Math.max(0, -Math.sin(p)) * 1.15 * amp - air * 0.85;
  char.kneeR.rotation.x = -Math.max(0, Math.sin(p)) * 1.15 * amp - air * 0.55;

  const bob = grounded ? Math.abs(Math.sin(p)) * 0.06 * Math.min(1, char.speedVis) + Math.sin(time * 2.1 + char.runPhase * 0.01) * 0.012 : 0.03;
  char.rig.position.y = bob;
  const sf = s.forward || 0, st = s.strafe || 0;
  const dashLean = s.dashing ? -0.34 : 0;
  char.rig.rotation.x += ((grounded ? -sf * 0.085 * char.speedVis : -0.05) + dashLean - char.rig.rotation.x) * (1 - Math.exp(-dt * 10));
  char.rig.rotation.z += ((-st * 0.1 * char.speedVis) - char.rig.rotation.z) * (1 - Math.exp(-dt * 10));
  char.rig.rotation.y += ((s.leanYaw || 0) - char.rig.rotation.y) * (1 - Math.exp(-dt * 10));

  // ---- aim ----
  const targetPitch = THREE.MathUtils.clamp(s.aimPitch || 0, -0.85, 0.7);
  char.aimPitch += (targetPitch - char.aimPitch) * (1 - Math.exp(-dt * 16));
  char.torso.rotation.x = char.aimPitch * 0.62;
  char.torso.rotation.y = Math.sin(p) * 0.055 * Math.min(1, char.speedVis) + (s.torsoYaw || 0);
  char.torso.rotation.z = st * 0.035 * char.speedVis;
  char.head.rotation.x = char.aimPitch * 0.24 * 0.9;
  char.head.rotation.y = Math.sin(time * 0.7 + char.runPhase * 0.02) * 0.035 - (s.torsoYaw || 0) * 0.7;
  char.head.rotation.z = -st * 0.035;

  // ---- weapon sway, recoil & reload ----
  char.recoil = Math.max(0, char.recoil - dt * 11);
  const rec = char.recoil;
  const reloading = !!s.reloading;
  const reloadT = reloading ? 1 : 0;
  const swayX = Math.sin(time * 1.55 + char.runPhase * 0.011) * 0.009 * (1 - char.speedVis * 0.6);
  const swayY = Math.sin(time * 2.0 + 0.4) * 0.007 * (1 - char.speedVis * 0.6);
  char.weapon.position.x += (char.baseWeaponPos.x + swayX - char.weapon.position.x) * (1 - Math.exp(-dt * 14));
  char.weapon.position.y += (char.baseWeaponPos.y + swayY - rec * 0.025 - reloadT * 0.08 - char.weapon.position.y) * (1 - Math.exp(-dt * 16));
  char.weapon.position.z += (char.baseWeaponPos.z + rec * 0.14 - char.weapon.position.z) * (1 - Math.exp(-dt * 22));
  const targetRz = reloadT * 0.55;
  const targetRx = rec * 0.09 - reloadT * 0.3;
  char.weapon.rotation.z += (targetRz - char.weapon.rotation.z) * (1 - Math.exp(-dt * 14));
  char.weapon.rotation.x += (targetRx - char.weapon.rotation.x) * (1 - Math.exp(-dt * 18));

  // ---- muzzle flash ----
  if (char.muzzleTimer > 0) {
    char.muzzleTimer -= dt;
    if (char.muzzleTimer <= 0) char.muzzleFlash.visible = false;
    else char.muzzleFlash.material.opacity = Math.min(1, char.muzzleTimer / 0.05);
  } else if (char.muzzleFlash.visible) char.muzzleFlash.visible = false;
  const od = s.overdrive ? 1 : 0;
  char.muzzleGlow.material.opacity = 0.55 + Math.sin(time * 4 + 1) * 0.15 + od * 0.3;

  // ---- overdrive / spawn shield aura ----
  char.overdriveVis += ((od || s.spawning ? 1 : 0) - char.overdriveVis) * (1 - Math.exp(-dt * 10));
  const showAura = char.overdriveVis > 0.02;
  char.aura.visible = showAura;
  if (showAura) {
    const a = char.overdriveVis;
    const col = od ? 0xffb238 : (s.spawning ? 0x22e6ff : S.glow);
    char.auraMat.color.setHex(col); char.auraShellMat.color.setHex(col);
    char.auraMat.opacity = a * (0.34 + Math.sin(time * 9) * 0.1);
    char.auraShellMat.opacity = a * (0.07 + Math.sin(time * 6.5) * 0.025);
    char.aura.rotation.y += dt * (od ? 2.2 : 0.9);
    const sc = 1 + (od ? Math.sin(time * 7) * 0.025 : 0);
    char.aura.scale.setScalar(sc);
  }
  char.glowMat.emissiveIntensity = 2.8 + od * (0.9 + Math.sin(time * 12) * 0.5);
  char.ringMat.opacity = (dead ? 0 : 0.58 + Math.sin(time * 3.2 + char.runPhase * 0.05) * 0.14) * (s.ringVisible === false ? 0 : 1);
  char.ring.visible = s.ringVisible !== false;

  // ---- body placement ----
  char.group.position.set(s.x, s.y || 0, s.z);
  char.group.rotation.y = s.yaw || 0;
}

export function disposeHero(char) {
  char.group.traverse(o => {
    if (o.isMesh) {
      o.geometry?.dispose?.();
    }
  });
  for (const m of [char.armorMat, char.plateMat, char.darkMat, char.gunMat, char.glowMat, char.visorMat, char.ringMat, char.auraMat, char.auraShellMat]) m?.dispose?.();
  char.group.parent?.remove(char.group);
}
