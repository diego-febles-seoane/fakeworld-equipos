const D2R = Math.PI / 180;
const toT = v => new THREE.Vector3(-v[0], v[1], v[2]);
let model = null, bones = {}, material = null;

function faceUV(geo, faceIndex, r, tw, th, flipU, flipV) {
  // r = [u, v, w, h] en píxeles
  let [u, v, w, h] = r;
  let uL = u / tw, uR = (u + w) / tw, vT = 1 - v / th, vB = 1 - (v + h) / th;
  if (flipU) [uL, uR] = [uR, uL];
  if (flipV) [vT, vB] = [vB, vT];
  const uv = geo.attributes.uv, o = faceIndex * 4;
  uv.setXY(o, uL, vT); uv.setXY(o + 1, uR, vT); uv.setXY(o + 2, uL, vB); uv.setXY(o + 3, uR, vB);
}
function buildCube(c, tw, th) {
  const inf = c.inflate || 0, s = c.size, o = c.origin;
  const geo = new THREE.BoxGeometry(Math.max(s[0] + 2 * inf, 0.001), Math.max(s[1] + 2 * inf, 0.001), Math.max(s[2] + 2 * inf, 0.001));
  // orden de caras de BoxGeometry: +x, -x, +y, -y, +z, -z. El espacio de three es el de Blockbench (x de Bedrock invertida): +x = este
  const map = { px: 'east', nx: 'west', py: 'up', ny: 'down', pz: 'south', nz: 'north' };
  const order = ['px', 'nx', 'py', 'ny', 'pz', 'nz'];
  if (Array.isArray(c.uv)) {
    const [u, v] = c.uv, w = Math.floor(s[0]), h = Math.floor(s[1]), d = Math.floor(s[2]);
    // mismo reparto que el box UV de Blockbench: arriba invertida en U y V, abajo en U; el espejo intercambia este/oeste e invierte U
    const R = { east: [u, v + d, d, h, 0, 0], west: [u + d + w, v + d, d, h, 0, 0], up: [u + d, v, w, d, 1, 1], down: [u + d + w, v, w, d, 1, 0],
                south: [u + 2 * d + w, v + d, w, h, 0, 0], north: [u + d, v + d, w, h, 0, 0] };
    const m = !!c.mirror;
    order.forEach((k, i) => {
      let face = map[k];
      if (m && (face === 'east' || face === 'west')) face = face === 'east' ? 'west' : 'east';
      const r = R[face];
      faceUV(geo, i, r.slice(0, 4), tw, th, !!r[4] !== m, !!r[5]);
    });
  } else if (c.uv && typeof c.uv === 'object') {
    order.forEach((k, i) => {
      const f = c.uv[map[k]];
      if (!f) { faceUV(geo, i, [0, 0, 0, 0], tw, th); return; }
      const sz = f.uv_size || [0, 0];
      let r = [f.uv[0], f.uv[1], sz[0], sz[1]];
      let flipU = false, flipV = false;
      if (r[2] < 0) { r = [r[0] + r[2], r[1], -r[2], r[3]]; flipU = true; }
      if (r[3] < 0) { r = [r[0], r[1] + r[3], r[2], -r[3]]; flipV = true; }
      faceUV(geo, i, r, tw, th, flipU, flipV);
    });
  }
  geo.attributes.uv.needsUpdate = true;
  const mesh = new THREE.Mesh(geo, material);
  const center = new THREE.Vector3(-(o[0] + s[0] / 2), o[1] + s[1] / 2, o[2] + s[2] / 2);
  return { mesh, center };
}
function eulerOf(r) { const e = new THREE.Euler((-(r ? r[0] : 0)) * D2R, (-(r ? r[1] : 0)) * D2R, ((r ? r[2] : 0)) * D2R, 'ZYX'); return e; }

function buildModel(geoJson, tex) {
  let g = geoJson['minecraft:geometry'] ? geoJson['minecraft:geometry'][0] : null, tw, th, bl;
  if (g) { tw = g.description.texture_width; th = g.description.texture_height; bl = g.bones || []; }
  else { const k = Object.keys(geoJson).find(k => k.startsWith('geometry.')); g = geoJson[k]; tw = g.texturewidth; th = g.textureheight; bl = g.bones || []; }
  material = new THREE.MeshLambertMaterial({ map: tex, transparent: true, alphaTest: 0.1, side: THREE.DoubleSide });
  const root = new THREE.Group(); bones = {};
  const byName = {}; bl.forEach(b => byName[b.name] = b);
  bl.forEach(b => {
    const grp = new THREE.Group(); grp.name = b.name;
    const piv = b.pivot || [0, 0, 0];
    grp.userData = { piv, rest: eulerOf(b.rotation) };
    grp.rotation.copy(grp.userData.rest);
    (b.cubes || []).forEach(c => {
      const { mesh, center } = buildCube(c, tw, th);
      if (c.rotation) {
        const cp = c.pivot || piv, cg = new THREE.Group();
        cg.position.copy(toT(cp).sub(toT(piv))); cg.rotation.copy(eulerOf(c.rotation));
        mesh.position.copy(center.sub(toT(cp))); cg.add(mesh); grp.add(cg);
      } else { mesh.position.copy(center.sub(toT(piv))); grp.add(mesh); }
    });
    bones[b.name] = grp;
  });
  bl.forEach(b => {
    const grp = bones[b.name], piv = b.pivot || [0, 0, 0];
    const par = b.parent && bones[b.parent];
    const ppiv = par ? (byName[b.parent].pivot || [0, 0, 0]) : [0, 0, 0];
    grp.position.copy(toT(piv).sub(toT(ppiv))); grp.userData.restPos = grp.position.clone();
    (par || root).add(grp);
  });
  return root;
}

// ---------- molang y animaciones ----------
const M = { sin: x => Math.sin(x * D2R), cos: x => Math.cos(x * D2R), abs: Math.abs, floor: Math.floor, ceil: Math.ceil, round: Math.round, sqrt: Math.sqrt,
  min: Math.min, max: Math.max, pow: Math.pow, exp: Math.exp, pi: Math.PI, clamp: (v, a, b) => Math.min(Math.max(v, a), b), lerp: (a, b, t) => a + (b - a) * t,
  mod: (a, b) => a % b, random: (a, b) => (a + b) / 2, random_integer: (a, b) => Math.round((a + b) / 2), asin: x => Math.asin(x) / D2R, acos: x => Math.acos(x) / D2R,
  atan: x => Math.atan(x) / D2R, atan2: (a, b) => Math.atan2(a, b) / D2R, trunc: Math.trunc, sign: Math.sign, hermite_blend: x => 3 * x * x - 2 * x * x * x, die_roll: () => 0 };
const mcache = {};
function molang(e) {
  if (typeof e === 'number') return () => e;
  if (mcache[e]) return mcache[e];
  let s = String(e).toLowerCase().replace(/query\./g, 'q.').replace(/variable\./g, 'v.').replace(/math\./g, 'M.').replace(/context\./g, 'c.').replace(/temp\./g, 't_.');
  s = s.replace(/q\.anim_time|q\.life_time/g, 'T').replace(/\b(q|v|c|t_)\.[a-z0-9_.]+(\([^)]*\))?/g, '0').replace(/\breturn\b/g, '').replace(/;\s*$/, '');
  let f; try { f = new Function('T', 'M', 'return (' + s + ');'); f(0, M); } catch (err) { f = () => 0; }
  return mcache[e] = t => { try { const v = f(t, M); return isFinite(v) ? v : 0; } catch (x) { return 0; } };
}
function vec(v, t) { if (!Array.isArray(v)) v = [v, v, v]; return v.map(x => molang(x)(t)); }
function channel(ch, t) {
  if (ch == null) return null;
  if (Array.isArray(ch) || typeof ch !== 'object' || ch.vector) return vec(ch.vector || ch, t);
  const keys = Object.keys(ch).map(Number).sort((a, b) => a - b);
  if (!keys.length) return null;
  const val = (k, side) => { const x = ch[Object.keys(ch).find(z => Number(z) === k)]; if (Array.isArray(x) || typeof x !== 'object') return vec(x, t); return vec(x[side] || x.post || x.pre || x.vector, t); };
  if (t <= keys[0]) return val(keys[0], 'pre');
  if (t >= keys[keys.length - 1]) return val(keys[keys.length - 1], 'post');
  for (let i = 0; i < keys.length - 1; i++) if (t >= keys[i] && t < keys[i + 1]) {
    const a = val(keys[i], 'post'), b = val(keys[i + 1], 'pre'), k = (t - keys[i]) / (keys[i + 1] - keys[i]);
    return a.map((x, j) => x + (b[j] - x) * k);
  }
  return null;
}
let anims = {}, animName = null, clock = 0, last = performance.now();
function applyAnim(t) {
  for (const n in bones) { const b = bones[n]; b.rotation.copy(b.userData.rest); b.position.copy(b.userData.restPos); b.scale.set(1, 1, 1); }
  const a = anims[animName]; if (!a) return;
  const len = a.animation_length || 0;
  const tt = len > 0 ? (a.loop === false ? Math.min(t, len) : t % len) : t;
  for (const bn in (a.bones || {})) {
    const b = bones[bn] || bones[Object.keys(bones).find(k => k.toLowerCase() === bn.toLowerCase())]; if (!b) continue;
    const d = a.bones[bn];
    const r = channel(d.rotation, tt); if (r) { b.rotation.x += -r[0] * D2R; b.rotation.y += -r[1] * D2R; b.rotation.z += r[2] * D2R; }
    const p = channel(d.position, tt); if (p) { b.position.x += -p[0]; b.position.y += p[1]; b.position.z += p[2]; }
    const s = channel(d.scale, tt); if (s) b.scale.set(s[0], s[1], s[2]);
  }
}
