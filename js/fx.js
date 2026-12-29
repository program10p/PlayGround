// Lightweight pooled combat effects: tracers, sparks, glow flashes, shockwaves, lights.
// Every effect is pooled and additive so no allocations happen during a firefight.
import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);
const _dir = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _col = new THREE.Color();

const ADD = (opts = {}) => new THREE.MeshBasicMaterial({
  transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, ...opts,
});

export function createFx(scene, glowTex) {
  const root = new THREE.Group();
  root.name = 'fx';
  scene.add(root);

  /* ---------------- tracers ---------------- */
  const tracerGeo = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true);
  tracerGeo.translate(0, 0.5, 0);
  const tracers = [];
  for (let i = 0; i < 30; i++) {
    const mat = ADD({ side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(tracerGeo, mat);
    mesh.visible = false; mesh.frustumCulled = false;
    root.add(mesh);
    tracers.push({ mesh, mat, life: 0, max: 1 });
  }
  function tracer(from, to, color = 0x62ecff, width = 0.035, life = 0.085) {
    _dir.subVectors(to, from);
    const len = _dir.length();
    if (len < 0.05) return;
    _dir.divideScalar(len);
    let slot = tracers.find(t => t.life <= 0) || tracers.reduce((a, b) => (a.life < b.life ? a : b));
    slot.max = slot.life = life;
    slot.mat.color.setHex(color);
    slot.mat.opacity = 0.95;
    _mid.addVectors(from, to).multiplyScalar(0.5);
    slot.mesh.position.copy(_mid);
    slot.mesh.quaternion.setFromUnitVectors(UP, _dir);
    slot.mesh.scale.set(width, len, width);
    slot.mesh.visible = true;
  }

  /* ---------------- glow sprites ---------------- */
  const glows = [];
  for (let i = 0; i < 64; i++) {
    const mat = new THREE.SpriteMaterial({ map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const sprite = new THREE.Sprite(mat);
    sprite.visible = false; root.add(sprite);
    glows.push({ sprite, mat, life: 0, max: 1, s0: 1, s1: 1, peak: 1 });
  }
  function glow(pos, color = 0xffffff, s0 = 0.4, s1 = 1.6, life = 0.2, peak = 0.95) {
    let slot = glows.find(g => g.life <= 0);
    if (!slot) slot = glows.reduce((a, b) => (a.life < b.life ? a : b));
    slot.max = slot.life = life; slot.s0 = s0; slot.s1 = s1; slot.peak = peak;
    slot.mat.color.setHex(color);
    slot.sprite.position.copy(pos);
    slot.sprite.scale.set(s0, s0, 1);
    slot.mat.opacity = peak;
    slot.sprite.visible = true;
  }

  /* ---------------- sparks (single Points cloud) ---------------- */
  const SPARKS = 320;
  const spPos = new Float32Array(SPARKS * 3);
  const spCol = new Float32Array(SPARKS * 3);
  const sp = [];
  for (let i = 0; i < SPARKS; i++) {
    sp.push({ life: 0, max: 1, vx: 0, vy: 0, vz: 0, r: 1, g: 1, b: 1, grav: 10, drag: 1.2, size: 1 });
    spPos[i * 3 + 1] = -100;
  }
  const spGeo = new THREE.BufferGeometry();
  spGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3));
  spGeo.setAttribute('color', new THREE.BufferAttribute(spCol, 3));
  const spMat = new THREE.PointsMaterial({ map: glowTex, size: 0.2, transparent: true, opacity: 0.95, vertexColors: true, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true, toneMapped: false });
  const points = new THREE.Points(spGeo, spMat);
  points.frustumCulled = false; root.add(points);
  let spCursor = 0;
  function spark(x, y, z, vx, vy, vz, color, life, grav = 10, drag = 1.2, size = 1) {
    let slot = null;
    for (let n = 0; n < SPARKS; n++) {
      const c = sp[(spCursor + n) % SPARKS];
      if (c.life <= 0) { slot = c; spCursor = (spCursor + n + 1) % SPARKS; break; }
    }
    if (!slot) { slot = sp[spCursor]; spCursor = (spCursor + 1) % SPARKS; }
    slot.life = slot.max = life; slot.vx = vx; slot.vy = vy; slot.vz = vz; slot.grav = grav; slot.drag = drag; slot.size = size;
    _col.setHex(color);
    slot.r = _col.r; slot.g = _col.g; slot.b = _col.b;
    slot.px = x; slot.py = y; slot.pz = z;
  }
  function burst(pos, color = 0x62ecff, count = 12, speed = 6, life = 0.45, opts = {}) {
    const { up = 0.6, spread = 1, grav = 10, drag = 1.6 } = opts;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const el = (Math.random() * 1.25 - 0.25) * Math.PI * 0.5;
      const s = speed * (0.35 + Math.random() * 0.85);
      const vx = Math.cos(a) * Math.cos(el) * s * spread;
      const vz = Math.sin(a) * Math.cos(el) * s * spread;
      const vy = (Math.sin(el) * s + speed * up * Math.random()) * (0.4 + Math.random() * 0.8);
      spark(pos.x, pos.y, pos.z, vx, vy, vz, color, life * (0.55 + Math.random() * 0.7), grav, drag);
    }
  }

  /* ---------------- shockwave rings ---------------- */
  const ringGeo = new THREE.RingGeometry(0.74, 1.0, 64);
  const rings = [];
  for (let i = 0; i < 10; i++) {
    const mat = ADD({ side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(ringGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false; root.add(mesh);
    rings.push({ mesh, mat, life: 0, max: 1, r0: 0.3, r1: 2 });
  }
  function ring(pos, color = 0x62ecff, maxR = 3, life = 0.5, flat = true) {
    let slot = rings.find(r => r.life <= 0) || rings.reduce((a, b) => (a.life < b.life ? a : b));
    slot.max = slot.life = life; slot.r0 = maxR * 0.12; slot.r1 = maxR;
    slot.mat.color.setHex(color);
    slot.mesh.position.set(pos.x, flat ? Math.max(0.055, Math.min(pos.y, 0.2)) : pos.y, pos.z);
    slot.mesh.rotation.set(flat ? -Math.PI / 2 : 0, 0, 0);
    slot.mesh.scale.setScalar(slot.r0);
    slot.mat.opacity = 0.9;
    slot.mesh.visible = true;
  }

  /* ---------------- flash lights ---------------- */
  const lights = [];
  for (let i = 0; i < 4; i++) {
    const l = new THREE.PointLight(0xffffff, 0, 16, 2);
    scene.add(l);
    lights.push({ l, life: 0, max: 1, peak: 0 });
  }
  function light(pos, color = 0x62ecff, intensity = 120, dist = 16, life = 0.3) {
    let slot = lights.find(x => x.life <= 0) || lights.reduce((a, b) => (a.life < b.life ? a : b));
    slot.max = slot.life = life; slot.peak = intensity;
    slot.l.color.setHex(color); slot.l.distance = dist;
    slot.l.position.copy(pos);
    slot.l.intensity = intensity;
  }

  /* ---------------- composites ---------------- */
  function impact(pos, normal, color = 0x62ecff, scale = 1) {
    glow(pos, color, 0.18 * scale, 0.95 * scale, 0.16, 0.95);
    glow(pos, 0xffffff, 0.1 * scale, 0.4 * scale, 0.09, 0.9);
    const n = Math.max(3, Math.round(5 * scale));
    for (let i = 0; i < n; i++) {
      const dx = normal.x * 0.7 + (Math.random() * 2 - 1) * 0.8;
      const dy = Math.abs(normal.y) * 0.7 + Math.random() * 0.7;
      const dz = normal.z * 0.7 + (Math.random() * 2 - 1) * 0.8;
      const s = (2.5 + Math.random() * 5) * scale;
      spark(pos.x, pos.y, pos.z, dx * s, dy * s + 1.2, dz * s, Math.random() < 0.3 ? 0xffffff : color, 0.22 + Math.random() * 0.22, 12, 1.6);
    }
  }
  function explosion(pos, radius = 4.6, colorA = 0x62ecff, colorB = 0xffb238) {
    glow(pos, colorA, radius * 0.5, radius * 2.6, 0.5, 1);
    glow(pos, colorB, radius * 0.25, radius * 1.5, 0.36, 0.95);
    glow(pos, 0xffffff, radius * 0.15, radius * 0.9, 0.22, 1);
    ring(pos, colorA, radius * 1.2, 0.6);
    ring(pos, colorB, radius * 0.78, 0.42);
    ring({ x: pos.x, y: pos.y + 0.6, z: pos.z }, 0xffffff, radius * 0.5, 0.3, false);
    burst(pos, colorA, 24, radius * 2.6, 0.75, { up: 0.45, grav: 12, drag: 1.4 });
    burst(pos, colorB, 14, radius * 1.9, 0.6, { up: 0.7, grav: 9, drag: 1.6 });
    light(pos, colorA, 320, radius * 5.5, 0.5);
  }
  function dashTrail(pos, color, dirX, dirZ) {
    burst({ x: pos.x - dirX * 0.2, y: pos.y + 0.9, z: pos.z - dirZ * 0.2 }, color, 10, 2.2, 0.34, { up: 0.15, grav: 2, drag: 2.4 });
    glow({ x: pos.x, y: pos.y + 1.0, z: pos.z }, color, 1.5, 0.6, 0.22, 0.5);
  }

  function update(dt) {
    for (const t of tracers) {
      if (t.life <= 0) continue;
      t.life -= dt;
      if (t.life <= 0) { t.mesh.visible = false; continue; }
      const k = t.life / t.max;
      t.mat.opacity = 0.95 * k;
      t.mesh.scale.x = t.mesh.scale.z *= 0.985;
    }
    for (const g of glows) {
      if (g.life <= 0) continue;
      g.life -= dt;
      if (g.life <= 0) { g.sprite.visible = false; continue; }
      const t = 1 - g.life / g.max;
      const s = g.s0 + (g.s1 - g.s0) * (1 - Math.pow(1 - t, 2));
      g.sprite.scale.set(s, s, 1);
      g.mat.opacity = g.peak * Math.pow(g.life / g.max, 1.15);
    }
    let anySpark = false;
    for (let i = 0; i < SPARKS; i++) {
      const p = sp[i];
      if (p.life <= 0) continue;
      anySpark = true;
      p.life -= dt;
      if (p.life <= 0) { spPos[i * 3 + 1] = -100; spCol[i * 3] = spCol[i * 3 + 1] = spCol[i * 3 + 2] = 0; continue; }
      p.vy -= p.grav * dt;
      const dragK = Math.exp(-p.drag * dt);
      p.vx *= dragK; p.vz *= dragK;
      p.px += p.vx * dt; p.py += p.vy * dt; p.pz += p.vz * dt;
      if (p.py < 0.04 && p.vy < 0) { p.py = 0.04; p.vy = -p.vy * 0.35; p.vx *= 0.6; p.vz *= 0.6; }
      const k = p.life / p.max;
      spPos[i * 3] = p.px; spPos[i * 3 + 1] = p.py; spPos[i * 3 + 2] = p.pz;
      const f = k * k;
      spCol[i * 3] = p.r * f; spCol[i * 3 + 1] = p.g * f; spCol[i * 3 + 2] = p.b * f;
    }
    if (anySpark || points.userData.wasAlive) {
      spGeo.attributes.position.needsUpdate = true;
      spGeo.attributes.color.needsUpdate = true;
    }
    points.userData.wasAlive = anySpark;
    for (const r of rings) {
      if (r.life <= 0) continue;
      r.life -= dt;
      if (r.life <= 0) { r.mesh.visible = false; continue; }
      const t = 1 - r.life / r.max;
      const s = r.r0 + (r.r1 - r.r0) * (1 - Math.pow(1 - t, 2.4));
      r.mesh.scale.setScalar(s);
      r.mat.opacity = 0.9 * Math.pow(1 - t, 1.4);
    }
    for (const l of lights) {
      if (l.life <= 0) continue;
      l.life -= dt;
      if (l.life <= 0) { l.l.intensity = 0; continue; }
      const k = l.life / l.max;
      l.l.intensity = l.peak * k * k;
    }
  }

  function clear() {
    for (const t of tracers) { t.life = 0; t.mesh.visible = false; }
    for (const g of glows) { g.life = 0; g.sprite.visible = false; }
    for (const r of rings) { r.life = 0; r.mesh.visible = false; }
    for (const l of lights) { l.life = 0; l.l.intensity = 0; }
    for (let i = 0; i < SPARKS; i++) { sp[i].life = 0; spPos[i * 3 + 1] = -100; spCol[i * 3] = spCol[i * 3 + 1] = spCol[i * 3 + 2] = 0; }
    spGeo.attributes.position.needsUpdate = true;
    spGeo.attributes.color.needsUpdate = true;
  }

  return { tracer, glow, burst, ring, light, impact, explosion, dashTrail, update, clear };
}
