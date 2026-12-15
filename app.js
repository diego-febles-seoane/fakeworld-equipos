'use strict';
const $ = id => document.getElementById(id);
const STAT_N = ['PS', 'Ataque', 'Defensa', 'At. Esp.', 'Def. Esp.', 'Velocidad'];
const STAT_SD = ['HP', 'Atk', 'Def', 'SpA', 'SpD', 'Spe'];
const LEVEL = 50, EV_MAX = 510, EV_STAT = 252;
// orden de iconos en types.png (Cobblemon + Gravel's Extended Battles)
const TYPE_IDX = ['normal', 'fire', 'water', 'grass', 'electric', 'ice', 'fighting', 'poison', 'ground', 'flying', 'psychic', 'bug', 'rock', 'ghost', 'dragon', 'dark', 'steel', 'fairy',
  'cosmic', 'crystal', 'digital', 'light', 'nuclear', 'plastic', 'mystery', 'shadow', 'slime', 'sound', 'wind', 'eldritch', 'blood'];
const TYPE_COL = { normal: '#c9c9b0', fire: '#ff8a4a', water: '#5f9dff', grass: '#72d05a', electric: '#ffd83a', ice: '#7fe0ea', fighting: '#d8544a', poison: '#b45fc0', ground: '#e0b866',
  flying: '#a4a8ff', psychic: '#ff6f9a', bug: '#b6c832', rock: '#c8ae5a', ghost: '#8270b6', dragon: '#7f5af6', dark: '#7f6a5e', steel: '#b6b8d0', fairy: '#ff9fd6',
  cosmic: '#8a5ad8', crystal: '#5fd8c8', digital: '#4fbf6a', light: '#fff09a', nuclear: '#b8e04a', plastic: '#ff9a5a', mystery: '#8a9aa0', shadow: '#5a4a8a', slime: '#7ad04a',
  sound: '#9ab0d0', wind: '#9ad8c0', eldritch: '#c04a5a', blood: '#b02a2a' };
const CAT_Y = { Ph: 0, Sp: 8, St: 16 };
const CAT_N = { Ph: 'Físico', Sp: 'Especial', St: 'Estado' };
let D, MODELS, monById = {}, moveById = {}, itemById = {};
const blank = () => ({ id: null, ability: '', item: '', nature: 'serious', moves: ['', '', '', ''], ivs: [31, 31, 31, 31, 31, 31], evs: [0, 0, 0, 0, 0, 0], shiny: false, free: false });
let team = Array.from({ length: 6 }, blank), cur = 0, tab = 'info', selMove = 0, statMode = 'stats';

function toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('show'), 2600); }
function esc(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
const typeName = t => D.types[t] || t;
function typeIcon(t, size = 18) { const i = Math.max(0, TYPE_IDX.indexOf(t)); return `<i class="ti" title="${esc(typeName(t))}" style="background-position:${-i * size}px 0"></i>`; }

// ------------------------------------------------------------------ escala de la interfaz
function layout() {
  const w = document.documentElement.clientWidth - 16;
  const gui = $('gui'); let z;
  if (w >= 331 * 2) { gui.classList.remove('stack'); z = Math.min(4, Math.floor(w / 331 * 2) / 2); }
  else { gui.classList.add('stack'); z = Math.min(4, Math.max(1, Math.floor(w / 134 * 4) / 4)); }
  document.documentElement.style.setProperty('--z', z);
  if (!NO3D) renderer.setPixelRatio(z * Math.min(2, devicePixelRatio || 1)), renderer.setSize(66, 66, false);
}
addEventListener('resize', () => { closePick(); layout(); });

// ------------------------------------------------------------------ visor 3D (ventana del retrato)
const stage = $('stage');
let renderer, NO3D = false;
try { renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true }); stage.appendChild(renderer.domElement); }
catch (e) { NO3D = true; renderer = { domElement: document.createElement('canvas'), setSize() {}, render() {}, setPixelRatio() {} }; }
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 5000);
const controls = new THREE.OrbitControls(camera, renderer.domElement); controls.enableDamping = true; controls.autoRotate = true; controls.autoRotateSpeed = 1.5; controls.enablePan = false;
scene.add(new THREE.AmbientLight(0xffffff, 0.8));
const sun = new THREE.DirectionalLight(0xffffff, 0.45); sun.position.set(-1, 2, -1.5); scene.add(sun);
const texLoader = new THREE.TextureLoader(), cache = {};
function getJSON(u) { return cache[u] || (cache[u] = fetch(u).then(r => { if (!r.ok) throw new Error(u); return r.json(); })); }
function getTex(u) {
  return cache[u] || (cache[u] = new Promise((ok, ko) => texLoader.load(u, t => { t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; ok(t); }, undefined, ko)));
}
let showToken = 0;
async function showModel(id, shiny) {
  const msg = $('stageMsg'), tok = ++showToken;
  if (model) { scene.remove(model); model = null; }
  anims = {}; animName = null;
  const rec = id && MODELS[id];
  if (!id) { msg.textContent = 'Toca un hueco del equipo'; msg.style.display = 'flex'; return; }
  if (NO3D || !rec) {
    msg.textContent = ''; msg.style.display = 'flex';
    const url = rec && await Portrait.get(id, shiny);
    if (tok === showToken) msg.innerHTML = url ? `<img src="${url}" style="position:static;width:60px;height:60px;image-rendering:pixelated">` : 'Sin modelo';
    return;
  }
  msg.textContent = 'Cargando…'; msg.style.display = 'flex';
  try {
    const [geo, tex, an] = await Promise.all([getJSON(`m/g/${rec.g}.json`), getTex(`m/t/${shiny ? rec.s : rec.t}.png`), rec.an ? getJSON(`m/a/${rec.an}.json`) : null]);
    if (tok !== showToken) return;
    model = buildModel(geo, tex); scene.add(model);
    if (an) { anims = an.animations; animName = 'animation.x.idle'; }
    clock = 0; applyAnim(0); model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model), c = box.getCenter(new THREE.Vector3()), r = Math.max(box.getSize(new THREE.Vector3()).length() / 2, 4);
    controls.target.copy(c); camera.position.set(c.x - r * 1.2, c.y + r * 0.45, c.z - r * 2.3); camera.near = r / 50; camera.far = r * 50; camera.updateProjectionMatrix(); controls.update();
    msg.style.display = 'none';
  } catch (e) { if (tok === showToken) msg.textContent = 'No se pudo cargar el modelo'; }
}
let lastT = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - lastT) / 1000); lastT = now; clock += dt;
  if (model && animName) applyAnim(clock);
  controls.update(); renderer.render(scene, camera); requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ------------------------------------------------------------------ estadísticas y reglas
function natMult(nat, i) { const n = D.nat.find(x => x[0] === nat); if (!n || n[2] === n[3]) return 1; return n[2] === i ? 1.1 : n[3] === i ? 0.9 : 1; }
function calcStats(s) {
  const m = monById[s.id]; if (!m) return [0, 0, 0, 0, 0, 0];
  return m.s.map((b, i) => {
    const core = Math.floor((2 * b + s.ivs[i] + Math.floor(s.evs[i] / 4)) * LEVEL / 100);
    return i === 0 ? (b === 1 ? 1 : core + LEVEL + 10) : Math.floor((core + 5) * natMult(s.nature, i));
  });
}
const evTotal = s => s.evs.reduce((a, b) => a + b, 0);
function legalMoves(s) { const m = monById[s.id]; if (!m) return []; return s.free ? D.moves.map(x => x[0]) : m.m.map(i => D.moves[i][0]); }
function legalAbils(s) { const m = monById[s.id]; if (!m) return []; return s.free ? Object.keys(D.abil) : [...m.a, ...m.h]; }
function problems(s, i, t = team) {
  const out = []; const m = monById[s.id]; if (!m) return out;
  if (t.some((o, j) => j !== i && o.id && monById[o.id] && monById[o.id].sp === m.sp)) out.push('Pokémon repetido');
  if (!s.ability) out.push('Sin habilidad'); else if (!legalAbils(s).includes(s.ability)) out.push('Habilidad no permitida');
  const lm = new Set(legalMoves(s)), mv = s.moves.filter(Boolean);
  if (!mv.length) out.push('Sin movimientos');
  if (mv.some(x => !lm.has(x))) out.push('Movimiento que no aprende');
  if (new Set(mv).size !== mv.length) out.push('Movimiento repetido');
  if (evTotal(s) > EV_MAX || s.evs.some(e => e > EV_STAT || e < 0)) out.push('EVs fuera de límite');
  if (s.ivs.some(v => v < 0 || v > 31)) out.push('IVs fuera de límite');
  if (s.item && !itemById[s.item]) out.push('Objeto desconocido');
  return out;
}

// ------------------------------------------------------------------ desplegable con buscador
const pop = document.createElement('div'); pop.id = 'pickPop';
pop.innerHTML = '<div class="top"><input placeholder="Escribe para buscar…" autocomplete="off"><button class="x mcbtn" type="button">✕</button></div><ul></ul>';
document.body.appendChild(pop);
const popIn = pop.querySelector('input'), popUl = pop.querySelector('ul');
let popState = null;
function openPick(host, o) {
  popState = { host, o, sel: 0, list: [] };
  if (innerWidth < 700) { pop.className = 'sheet'; pop.style.cssText = 'display:block'; }
  else {
    pop.className = ''; pop.style.cssText = 'display:block';
    const r = host.getBoundingClientRect(), w = Math.min(Math.max(r.width, 300), innerWidth - 16);
    pop.style.width = w + 'px'; pop.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + 'px';
    const below = innerHeight - r.bottom;
    if (below < 300 && r.top > below) pop.style.bottom = (innerHeight - r.top + 4) + 'px'; else pop.style.top = (r.bottom + 4) + 'px';
  }
  popIn.value = ''; filterPick(); if (innerWidth >= 700) popIn.focus();
}
function closePick() { pop.style.display = 'none'; popState = null; }
function filterPick() {
  const { o } = popState, q = norm(popIn.value.trim());
  let list = o.options;
  if (q) {
    const g = [[], [], [], []];
    for (const x of list) {
      const n = x._n || (x._n = norm(x.t)), k = x._k || (x._k = norm(x.k || ''));
      if (n.startsWith(q)) g[0].push(x); else if (n.includes(' ' + q) || n.includes('(' + q)) g[1].push(x); else if (n.includes(q)) g[2].push(x); else if (k.includes(q)) g[3].push(x);
    }
    list = g.flat();
  }
  popState.list = list; popState.sel = q ? 0 : Math.max(0, list.findIndex(x => x.v === o.value));
  popUl.innerHTML = list.length ? list.map((x, i) => `<li data-i="${i}" class="${i === popState.sel ? 'on' : ''}${x.v === o.value ? ' cur' : ''}">${x.h || esc(x.t)}${x.sub ? `<small>${x.sub}</small>` : ''}</li>`).join('') : '<li class="none">Nada coincide</li>';
  const on = popUl.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest' });
}
function choosePick(i) { const st = popState, x = st && st.list[i]; if (!x) return; closePick(); st.o.onPick(x.v); }
popIn.oninput = filterPick;
popIn.onkeydown = e => {
  if (!popState) return;
  const n = popState.list.length;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault(); popState.sel = (popState.sel + (e.key === 'ArrowDown' ? 1 : n - 1)) % Math.max(n, 1);
    [...popUl.children].forEach((li, i) => li.classList.toggle('on', i === popState.sel));
    const on = popUl.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest' });
  } else if (e.key === 'Enter') { e.preventDefault(); choosePick(popState.sel); }
  else if (e.key === 'Escape') closePick();
};
popUl.onclick = e => { const li = e.target.closest('li[data-i]'); if (li) choosePick(+li.dataset.i); };
document.addEventListener('pointerdown', e => { if (popState && !pop.contains(e.target) && !popState.host.contains(e.target)) closePick(); });
pop.querySelector('.x').onclick = closePick;

// opciones de cada desplegable
const moveOpt = x => ({ v: x[0], t: x[1], k: typeName(x[2]) + ' ' + CAT_N[x[3]], h: typeIcon(x[2], 14) + esc(x[1]), sub: `${esc(typeName(x[2]))} · ${CAT_N[x[3]] || ''}${x[4] ? ' · Pot. ' + x[4] : ''}${x[5] ? ' · Prec. ' + x[5] + '%' : ''} · PP ${x[6]}` });
function pickMon(host) {
  const s = team[cur];
  const used = new Set(team.filter((o, j) => j !== cur && o.id && monById[o.id]).map(o => monById[o.id].sp));
  openPick(host, {
    options: D.mons.map(m => ({ v: m.id, t: m.n, k: m.t.map(typeName).join(' ') + ' ' + m.dex, h: m.t.map(t => typeIcon(t, 14)).join('') + esc(m.n) + (used.has(m.sp) ? ' <small style="display:inline;color:#ff8a8a">(ya en el equipo)</small>' : ''), sub: `N.º ${String(m.dex || 0).padStart(4, '0')}` })),
    value: s.id,
    onPick: v => {
      const m = monById[v]; if (used.has(m.sp)) { toast('Ya tienes ese Pokémon en el equipo'); return; }
      team[cur] = Object.assign(blank(), { id: m.id, ability: m.a[0] || m.h[0] || '', shiny: s.shiny });
      tab = 'info'; renderAll(true);
    }
  });
}
function pickMove(host, k) {
  const s = team[cur], m = monById[s.id]; if (!m) return;
  const pool = (s.free ? D.moves : m.m.map(i => D.moves[i])).slice().sort((a, b) => a[1].localeCompare(b[1]));
  const taken = new Set(s.moves.filter((x, j) => x && j !== k));
  openPick(host, { options: [{ v: '', t: '— Ninguno —' }, ...pool.filter(x => !taken.has(x[0])).map(moveOpt)], value: s.moves[k],
    onPick: v => { s.moves[k] = v; selMove = k; renderAll(false); } });
}
function pickAbility(host) {
  const s = team[cur], m = monById[s.id]; if (!m) return;
  const hid = new Set(m.h);
  const opts = legalAbils(s).map(a => ({ v: a, t: (D.abil[a] ? D.abil[a][0] : a) + (hid.has(a) && !s.free ? ' (oculta)' : ''), sub: D.abil[a] ? esc(D.abil[a][1]).slice(0, 160) : '' }));
  if (s.free) opts.sort((x, y) => x.t.localeCompare(y.t));
  openPick(host, { options: opts, value: s.ability, onPick: v => { s.ability = v; renderAll(false); } });
}
function pickNature(host) {
  const s = team[cur]; if (!monById[s.id]) return;
  openPick(host, { options: D.nat.map(n => ({ v: n[0], t: n[1], sub: n[2] !== n[3] ? `+${STAT_N[n[2]]}  −${STAT_N[n[3]]}` : 'Sin efecto' })), value: s.nature,
    onPick: v => { s.nature = v; renderAll(false); } });
}
function pickItem(host) {
  const s = team[cur]; if (!monById[s.id]) return;
  openPick(host, { options: [{ v: '', t: 'Ninguno' }, ...D.items.map(x => ({ v: x[0], t: x[1] }))], value: s.item,
    onPick: v => { s.item = v; renderAll(false); } });
}

// ------------------------------------------------------------------ panel izquierdo
function renderLeft(reload) {
  const s = team[cur], m = monById[s.id];
  $('monName').textContent = m ? m.n : '— Vacío —';
  $('shinyBtn').classList.toggle('on', !!s.shiny);
  $('itemBtn').textContent = m ? (s.item ? (itemById[s.item] || [, s.item])[1] : 'Sin objeto') : '';
  $('ltypes').innerHTML = m ? m.t.map(t => typeIcon(t)).join('') : '';
  $('clearSlot').style.display = m ? '' : 'none';
  if (reload) showModel(s.id, s.shiny);
}
$('monName').onclick = () => pickMon($('monName'));
$('shinyBtn').onclick = () => { const s = team[cur]; if (!s.id) return; s.shiny = !s.shiny; renderLeft(true); renderParty(); };
$('itemBtn').onclick = () => pickItem($('itemBtn'));
$('clearSlot').onclick = () => { team[cur] = blank(); renderAll(true); };

// ------------------------------------------------------------------ pestañas
function renderTab() {
  document.querySelectorAll('.tb').forEach(b => b.classList.toggle('on', b.dataset.t === tab));
  const body = $('tabBody'), s = team[cur], m = monById[s.id];
  body.className = 'tab ' + tab;
  if (!m) { body.innerHTML = `<div class="t6 clk" style="left:0;width:134px;top:60px;text-align:center" id="addMon">+ Elegir Pokémon</div>`; $('addMon').onclick = () => pickMon($('addMon')); return; }
  if (tab === 'info') renderInfo(body, s, m);
  else if (tab === 'moves') renderMoves(body, s, m);
  else renderStatsTab(body, s, m);
}
document.querySelectorAll('.tb').forEach(b => b.onclick = () => { tab = b.dataset.t; renderTab(); });

function renderInfo(body, s, m) {
  const n = D.nat.find(x => x[0] === s.nature), ab = D.abil[s.ability], hid = m.h.includes(s.ability);
  const legalAb = legalAbils(s).includes(s.ability);
  const row = (y, lab, val, id) => `<div class="lab" style="top:${y}px">${lab}</div><div class="val${id ? ' clk' : ''}" ${id ? `id="${id}"` : ''} style="top:${y}px">${val}</div>`;
  body.innerHTML =
    `<div class="lab" style="top:5px">N.º Dex</div><div class="val" style="top:5px;width:48px">${String(m.dex || 0).padStart(4, '0')}</div>` +
    `<div class="val" style="top:5px;left:104px;width:25px;text-align:center">Nv.${LEVEL}</div>` +
    row(20, 'Especie', esc(m.n), 'iSpecies') +
    row(35, 'Tipo', m.t.map(t => typeIcon(t, 10) + esc(typeName(t))).join(' ')) +
    row(50, 'EO', esc($('player').value.trim() || '—')) +
    row(65, 'Naturaleza', esc(n ? n[1] : s.nature) + (n && n[2] !== n[3] ? ` <span class="t4" style="position:static;color:#ccc">+${STAT_SD[n[2]]} −${STAT_SD[n[3]]}</span>` : ''), 'iNature') +
    `<div class="lab" style="top:80px">Habilidad</div>` +
    `<div class="val clk" id="iAbility" style="top:80px;${legalAb ? '' : 'color:#ff8a8a'}">${esc(ab ? ab[0] : (s.ability || 'Elegir…'))}${hid ? ' <span class="t4" style="position:static;color:#ccc">(oculta)</span>' : ''}</div>` +
    `<div class="abdesc">${esc(ab ? ab[1] : '')}</div>` +
    `<div class="free${s.free ? ' on' : ''}" id="iFree"><b></b><span>Pergamino<br>(movs. y habilidad libres)</span></div>` +
    `<div class="lvlab">Nivel ${LEVEL}</div><div class="lvbar"></div>`;
  $('iSpecies').onclick = () => pickMon($('iSpecies'));
  $('iNature').onclick = () => pickNature($('iNature'));
  $('iAbility').onclick = () => pickAbility($('iAbility'));
  $('iFree').onclick = () => { s.free = !s.free; renderAll(false); };
}

function renderMoves(body, s, m) {
  const lm = new Set(legalMoves(s));
  let h = '';
  [0, 1, 2, 3].forEach(k => {
    const y = 6 + 25 * k, mv = moveById[s.moves[k]], bad = mv && !lm.has(mv[0]);
    if (mv) {
      h += `<div class="mslot" data-k="${k}" style="top:${y}px;--tc:${TYPE_COL[mv[2]] || '#aaa'}"><div class="mbg"></div><div class="mtx"></div>${typeIcon(mv[2])}` +
        `<div class="mn" style="${bad ? 'color:#ffb0b0' : ''}">${bad ? '⚠ ' : ''}${esc(mv[1])}</div><div class="cat" style="background-position:0 ${-CAT_Y[mv[3]] || 0}px"></div>` +
        `<div class="pp">PP ${mv[6]}/${mv[6]}</div><div class="ppb"></div><div class="ppf"></div>${k === selMove ? '<div class="msel"></div>' : ''}</div>`;
    } else {
      h += `<div class="mslot empty" data-k="${k}" style="top:${y}px"><div class="mbg"></div><div class="mtx"></div><div class="mn" style="left:0;width:108px;text-align:center;top:7px;color:#ddd">+ Movimiento ${k + 1}</div>${k === selMove ? '<div class="msel"></div>' : ''}</div>`;
    }
    h += `<div class="swap" data-k="${k}" style="top:${y + 2}px" title="Cambiar movimiento"></div>`;
  });
  const sm = moveById[s.moves[selMove]];
  h += `<div class="mrow" style="top:113px"><i style="background:url(gui/summary_moves_icon_power.png)"></i>Potencia<b>${sm ? (sm[4] || '—') : ''}</b></div>` +
    `<div class="mrow" style="top:124px"><i style="background:url(gui/summary_moves_icon_accuracy.png)"></i>Precisión<b>${sm ? (sm[5] ? sm[5] + '%' : '—') : ''}</b></div>` +
    `<div class="mrow" style="top:135px"><i style="background:url(gui/summary_moves_icon_effect.png)"></i>Efecto<b>${sm ? (sm[7] ? sm[7] + '%' : '—') : ''}</b></div>` +
    `<div class="mdesc" style="top:115px;height:27px">${sm ? esc(sm[8] || 'Sin descripción.') : '<span style="position:static;color:#aaa">Toca un movimiento para ver sus datos, o la flecha para cambiarlo.</span>'}</div>`;
  body.innerHTML = h;
  body.querySelectorAll('.mslot').forEach(el => el.onclick = () => {
    const k = +el.dataset.k;
    if (!s.moves[k]) { selMove = k; pickMove(el, k); return; }
    selMove = k; renderTab();
  });
  body.querySelectorAll('.swap').forEach(el => el.onclick = () => { selMove = +el.dataset.k; pickMove(el, +el.dataset.k); });
}

function renderStatsTab(body, s, m) {
  const st = calcStats(s), n = D.nat.find(x => x[0] === s.nature) || [];
  const vals = statMode === 'stats' ? st : statMode === 'iv' ? s.ivs : s.evs;
  const max = statMode === 'stats' ? Math.max(200, ...st) : statMode === 'iv' ? 31 : EV_STAT;
  // orden del hexágono como en el juego: PS, Ataque, Defensa, Velocidad, Def. Esp., At. Esp.
  const ord = [0, 1, 2, 5, 4, 3], cx = 67, cy = 64, R = 40;
  const pt = (k, r) => { const a = -Math.PI / 2 + k * Math.PI / 3; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; };
  let h = `<canvas class="chart" width="536" height="560"></canvas>`;
  ord.forEach((si, k) => {
    const [x, y] = pt(k, R + 12), cls = n[2] !== n[3] && n[2] === si ? ' up' : n[2] !== n[3] && n[3] === si ? ' dn' : '';
    const v = statMode === 'stats' ? `<br>${st[si]}` : `<br><input type="number" data-si="${si}" min="0" max="${statMode === 'iv' ? 31 : EV_STAT}" value="${vals[si]}">`;
    h += `<div class="slab${cls}" style="left:${x - 20}px;top:${y - 6}px">${STAT_N[si]}${v}</div>`;
  });
  if (statMode === 'ev') h += `<div class="evleft">EVs libres: ${EV_MAX - evTotal(s)} / ${EV_MAX}</div>`;
  h += `<div class="smode">${[['stats', 'Estadísticas'], ['iv', 'IVs'], ['ev', 'EVs']].map(([k, t]) => `<div data-m="${k}" class="${k === statMode ? 'on' : ''}">${t}</div>`).join('')}</div>`;
  body.innerHTML = h;
  const cv = body.querySelector('canvas'), g = cv.getContext('2d'); g.scale(4, 4);
  for (let ring = 1; ring <= 3; ring++) { g.beginPath(); ord.forEach((_, k) => { const [x, y] = pt(k, R * ring / 3); k ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath(); g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = .5; g.stroke(); }
  g.beginPath(); ord.forEach((si, k) => { const [x, y] = pt(k, R * Math.min(1, vals[si] / max)); k ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath();
  g.fillStyle = statMode === 'stats' ? 'rgba(95,198,255,.55)' : statMode === 'iv' ? 'rgba(126,224,107,.55)' : 'rgba(255,200,90,.55)'; g.fill();
  g.strokeStyle = '#fff'; g.lineWidth = .6; g.stroke();
  body.querySelectorAll('.smode div').forEach(el => el.onclick = () => { statMode = el.dataset.m; renderTab(); });
  body.querySelectorAll('input').forEach(inp => inp.onchange = () => {
    const si = +inp.dataset.si, arr = statMode === 'iv' ? s.ivs : s.evs, cap = statMode === 'iv' ? 31 : EV_STAT;
    let v = Math.max(0, Math.min(cap, Math.round(+inp.value || 0)));
    if (statMode === 'ev') v = Math.min(v, EV_MAX - (evTotal(s) - arr[si]));
    arr[si] = v; renderAll(false);
  });
}

// ------------------------------------------------------------------ equipo (panel derecho)
const SLOT_POS = [[6, 8], [57, 16], [6, 40], [57, 48], [6, 72], [57, 80]];
function partyHTML(t, selected) {
  return t.map((s, i) => {
    const m = monById[s.id], [x, y] = SLOT_POS[i], pos = `left:${x - 2}px;top:${y - 1}px`;
    if (!m) return `<div class="ps empty${i === selected ? ' on' : ''}" data-i="${i}" style="${pos}">${selected >= 0 ? '<div class="plus">+</div>' : ''}</div>`;
    const bad = problems(s, i, t).length;
    return `<div class="ps${i === selected ? ' on' : ''}${bad ? ' bad' : ''}" data-i="${i}" style="${pos}"><div class="pic"><img data-pid="${esc(s.id)}" data-sh="${s.shiny ? 1 : 0}" alt=""></div>` +
      `<div class="pn2">${esc(m.n)}</div><div class="lv">${LEVEL}</div></div>`;
  }).join('');
}
function fillPortraits(root) {
  root.querySelectorAll('img[data-pid]').forEach(img => Portrait.get(img.dataset.pid, img.dataset.sh === '1').then(u => { if (u) img.src = u; }));
}
function renderParty() {
  const p = $('party'); p.innerHTML = partyHTML(team, cur); fillPortraits(p);
  p.querySelectorAll('.ps').forEach(el => el.onclick = () => {
    const i = +el.dataset.i; cur = i; selMove = 0;
    if (!team[i].id) { renderAll(true); pickMon(el); } else renderAll(true);
  });
}
function renderAll(reload) { renderLeft(reload); renderTab(); renderParty(); localStorage.setItem('fw_draft', JSON.stringify({ player: $('player').value, team })); }
$('player').oninput = () => { if (tab === 'info') renderTab(); };

// ------------------------------------------------------------------ Showdown
function showdown(t) {
  return t.filter(s => monById[s.id]).map(s => {
    const m = monById[s.id], it = itemById[s.item];
    const ev = s.evs.map((v, i) => v ? `${v} ${STAT_SD[i]}` : '').filter(Boolean).join(' / ');
    const iv = s.ivs.map((v, i) => v !== 31 ? `${v} ${STAT_SD[i]}` : '').filter(Boolean).join(' / ');
    const n = D.nat.find(x => x[0] === s.nature);
    let out = `${m.n}${it ? ' @ ' + it[1] : ''}\nHabilidad: ${s.ability && D.abil[s.ability] ? D.abil[s.ability][0] : '-'}\nNivel: ${LEVEL}\n`;
    if (s.shiny) out += 'Shiny: Sí\n';
    if (ev) out += `EVs: ${ev}\n`;
    out += `Naturaleza ${n ? n[1] : s.nature}\n`;
    if (iv) out += `IVs: ${iv}\n`;
    if (s.free) out += '(Pergamino: movimientos y habilidad libres)\n';
    out += s.moves.filter(Boolean).map(x => `- ${moveById[x] ? moveById[x][1] : x}`).join('\n');
    return out;
  }).join('\n\n');
}
$('export').onclick = async () => {
  const txt = showdown(team);
  if (!txt) { toast('El equipo está vacío'); return; }
  try { await navigator.clipboard.writeText(txt); toast('Copiado'); } catch (e) { prompt('Copia el equipo:', txt); }
};

// ------------------------------------------------------------------ guardado común
const API = (window.FW_CONFIG || {}).apiUrl || '';
const clean = t => t.map(s => ({ ...s, moves: s.moves.map(x => moveById[x] ? x : ''), item: itemById[s.item] ? s.item : '' }));
async function api(body) {
  if (!API) throw new Error('nocfg');
  const r = body ? await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) }) : await fetch(API);
  return r.json();
}
function creds() {
  const player = $('player').value.trim(), pin = $('pin').value;
  if (!player) { toast('Pon tu nombre'); $('player').focus(); return null; }
  if (!pin || pin.length < 3) { toast('Pon una clave de al menos 3 caracteres'); $('pin').focus(); return null; }
  return { player, pin };
}
$('save').onclick = async () => {
  const c = creds(); if (!c) return;
  if (!team.some(s => s.id)) { toast('El equipo está vacío'); return; }
  const bad = team.map((s, i) => problems(s, i).length ? `${monById[s.id].n}: ${problems(s, i)[0]}` : '').filter(Boolean);
  if (bad.length) { toast('Revisa: ' + bad[0]); return; }
  $('saveMsg').textContent = 'Guardando…';
  try { const res = await api({ action: 'save', ...c, team: clean(team) }); $('saveMsg').textContent = res.ok ? 'Equipo guardado ✔' : (res.error || 'Error al guardar'); }
  catch (e) { $('saveMsg').textContent = 'No se pudo guardar: revisa tu conexión'; }
};
$('del').onclick = async () => {
  const c = creds(); if (!c) return;
  if (!confirm(`¿Borrar el equipo guardado de «${c.player}»? No se puede deshacer.`)) return;
  $('saveMsg').textContent = 'Borrando…';
  try {
    const res = await api({ action: 'delete', ...c });
    if (res.ok) { team = Array.from({ length: 6 }, blank); cur = 0; renderAll(true); $('saveMsg').textContent = 'Equipo eliminado ✔'; }
    else $('saveMsg').textContent = res.error || 'No se pudo borrar';
  } catch (e) { $('saveMsg').textContent = 'No se pudo borrar: revisa tu conexión'; }
};
$('load').onclick = async () => {
  const player = $('player').value.trim(); if (!player) { toast('Pon tu nombre'); return; }
  try {
    const res = await api(); const t = (res.teams || []).find(x => norm(x.player) === norm(player));
    if (!t) { toast('No hay ningún equipo con ese nombre'); return; }
    team = t.team.concat(Array.from({ length: 6 }, blank)).slice(0, 6).map(s => Object.assign(blank(), s)); cur = 0; renderAll(true); toast('Equipo cargado');
  } catch (e) { toast('No se pudo cargar'); }
};

// ------------------------------------------------------------------ equipos de todos
let allTeams = [];
async function loadAll() {
  $('teams').innerHTML = '<p style="color:var(--mut)">Cargando…</p>';
  try { const res = await api(); allTeams = res.teams || []; }
  catch (e) { allTeams = []; $('teams').innerHTML = '<p style="color:var(--mut)">No se pudieron cargar los equipos.</p>'; return; }
  renderAllTeams();
}
function renderAllTeams() {
  const q = norm($('allSearch').value);
  const list = allTeams.filter(t => !q || norm(t.player).includes(q) || t.team.some(s => monById[s.id] && norm(monById[s.id].n).includes(q)));
  if (!list.length) { $('teams').innerHTML = `<p style="color:var(--mut)">${allTeams.length ? 'Nada coincide.' : 'Todavía no hay equipos.'}</p>`; return; }
  $('teams').innerHTML = list.map((t, ti) => {
    const tm = t.team.concat(Array.from({ length: 6 }, blank)).slice(0, 6).map(s => Object.assign(blank(), s));
    const d = t.updated ? new Date(t.updated) : null;
    const lis = tm.filter(s => monById[s.id]).map(s => {
      const m = monById[s.id], it = itemById[s.item], ab = D.abil[s.ability], n = D.nat.find(x => x[0] === s.nature);
      return `<li><b>${esc(m.n)}</b>${it ? ' @ ' + esc(it[1]) : ''}${s.shiny ? ' ✦' : ''}${s.free ? ' · pergamino' : ''}<br>${esc(ab ? ab[0] : '')} · ${esc(n ? n[1] : '')}<br>${s.moves.filter(Boolean).map(x => esc(moveById[x] ? moveById[x][1] : x)).join(' · ')}</li>`;
    }).join('');
    return `<div class="card" data-ti="${ti}"><h3>${esc(t.player)}${d && !isNaN(d) ? `<small>${d.toLocaleDateString('es-ES')}</small>` : ''}</h3><div class="pbox">${partyHTML(tm, -1)}</div><div class="hint">Ver detalles ▾</div><ul>${lis}</ul></div>`;
  }).join('');
  fillPortraits($('teams'));
  $('teams').querySelectorAll('.card').forEach(c => c.querySelector('.hint').onclick = () => { c.classList.toggle('open'); c.querySelector('.hint').textContent = c.classList.contains('open') ? 'Ocultar ▴' : 'Ver detalles ▾'; });
}
$('allSearch').oninput = renderAllTeams; $('reload').onclick = loadAll;
$('tabBuild').onclick = () => { $('build').hidden = false; $('all').hidden = true; $('tabBuild').classList.add('on'); $('tabAll').classList.remove('on'); layout(); };
$('tabAll').onclick = () => { closePick(); $('build').hidden = true; $('all').hidden = false; $('tabAll').classList.add('on'); $('tabBuild').classList.remove('on'); loadAll(); };

// ------------------------------------------------------------------ arranque
(async () => {
  layout();
  $('stageMsg').textContent = 'Cargando datos…';
  await document.fonts.load('8px Monocraft').catch(() => {});
  [D, MODELS] = await Promise.all([getJSON('data.json'), getJSON('models.json')]);
  D.mons.forEach(m => monById[m.id] = m);
  D.moves.forEach(x => moveById[x[0]] = x);
  D.items.forEach(x => itemById[x[0]] = x);
  const saved = JSON.parse(localStorage.getItem('fw_draft') || localStorage.getItem('fw_team') || 'null');
  if (saved && saved.team) { $('player').value = saved.player || ''; team = saved.team.concat(Array.from({ length: 6 }, blank)).slice(0, 6).map(s => Object.assign(blank(), s)); }
  renderAll(true);
})();
