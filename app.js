'use strict';
const $ = id => document.getElementById(id);
const STAT_N = ['PS', 'Ataque', 'Defensa', 'At. Esp.', 'Def. Esp.', 'Velocidad'];
const STAT_SD = ['HP', 'Atk', 'Def', 'SpA', 'SpD', 'Spe'];
const LEVEL = 50, EV_MAX = 510, EV_STAT = 252;
const TYPE_COL = { normal:'#9a9a7c', fire:'#e8703a', water:'#4f86e8', grass:'#5fb04a', electric:'#e3b81c', ice:'#6cc8d4', fighting:'#b93a30', poison:'#9a45a0', ground:'#cfa94f', flying:'#8d8ae8', psychic:'#e8507c', bug:'#9aad1f', rock:'#b19a3f', ghost:'#6a5594', dragon:'#6a3ef0', dark:'#6a5446', steel:'#9a9ab6', fairy:'#e08bc0' };
let D, MODELS, monById = {}, moveById = {}, moveByName = {}, itemByName = {}, abilById = {};
const blank = () => ({ id: null, ability: '', item: '', nature: 'serious', moves: ['', '', '', ''], ivs: [31, 31, 31, 31, 31, 31], evs: [0, 0, 0, 0, 0, 0], shiny: false, free: false });
let team = Array.from({ length: 6 }, blank), cur = 0;

function toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('show'), 2200); }
function esc(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
function typeTag(t) { return `<span class="type" style="background:${TYPE_COL[t] || '#555'}">${esc(D.types[t] || t)}</span>`; }

// ------------------------------------------------------------------ visor 3D
const stage = $('stage');
let renderer, NO3D = false;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  stage.appendChild(renderer.domElement);
} catch (e) {
  NO3D = true; const c = document.createElement('canvas');
  renderer = { domElement: c, setSize() {}, render() {} };
}
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 5000);
const controls = new THREE.OrbitControls(camera, renderer.domElement); controls.enableDamping = true; controls.autoRotate = true; controls.autoRotateSpeed = 1.2;
scene.add(new THREE.AmbientLight(0xffffff, 0.75));
const sun = new THREE.DirectionalLight(0xffffff, 0.55); sun.position.set(-1, 2, -1.5); scene.add(sun);
function resize() { const w = stage.clientWidth, h = stage.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
new ResizeObserver(resize).observe(stage);
const texLoader = new THREE.TextureLoader(), cache = {};
function getJSON(u) { return cache[u] || (cache[u] = fetch(u).then(r => { if (!r.ok) throw new Error(u); return r.json(); })); }
function getTex(u) {
  return cache[u] || (cache[u] = new Promise((ok, ko) => texLoader.load(u, t => { t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; ok(t); }, undefined, ko)));
}
let showToken = 0;
async function showModel(id, shiny) {
  if (NO3D) { $('stageMsg').textContent = 'Tu navegador no puede mostrar el modelo 3D'; return; }
  const tok = ++showToken;
  if (model) { scene.remove(model); model = null; }
  anims = {}; animName = null;
  const rec = id && MODELS[id];
  $('animInfo').textContent = '';
  if (!rec) { $('stageMsg').textContent = id ? 'Sin modelo' : 'Elige un Pokémon'; $('stageMsg').style.display = 'flex'; return; }
  $('stageMsg').textContent = 'Cargando…'; $('stageMsg').style.display = 'flex';
  try {
    const [geo, tex, an] = await Promise.all([getJSON(`m/g/${rec.g}.json`), getTex(`m/t/${shiny ? rec.s : rec.t}.png`), rec.an ? getJSON(`m/a/${rec.an}.json`) : null]);
    if (tok !== showToken) return;
    model = buildModel(geo, tex); scene.add(model);
    if (an) { anims = an.animations; animName = 'animation.x.idle'; }
    $('animInfo').textContent = rec.a ? `Animación: ${rec.a}` : 'Sin animación';
    clock = 0; applyAnim(0); model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model), c = box.getCenter(new THREE.Vector3()), r = Math.max(box.getSize(new THREE.Vector3()).length() / 2, 4);
    controls.target.copy(c); camera.position.set(c.x - r * 1.35, c.y + r * 0.55, c.z - r * 2.0); camera.near = r / 50; camera.far = r * 50; camera.updateProjectionMatrix(); controls.update();
    $('stageMsg').style.display = 'none';
  } catch (e) { if (tok === showToken) $('stageMsg').textContent = 'No se pudo cargar el modelo'; }
}
let lastT = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - lastT) / 1000); lastT = now; clock += dt;
  if (model && animName) applyAnim(clock);
  controls.update(); renderer.render(scene, camera); requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ------------------------------------------------------------------ estadísticas
function natMult(nat, i) { const n = D.nat.find(x => x[0] === nat); if (!n || n[2] === n[3]) return 1; return n[2] === i ? 1.1 : n[3] === i ? 0.9 : 1; }
function calcStats(s) {
  const m = monById[s.id]; if (!m) return [0, 0, 0, 0, 0, 0];
  return m.s.map((b, i) => {
    const core = Math.floor((2 * b + s.ivs[i] + Math.floor(s.evs[i] / 4)) * LEVEL / 100);
    return i === 0 ? (b === 1 ? 1 : core + LEVEL + 10) : Math.floor((core + 5) * natMult(s.nature, i));
  });
}
const evTotal = s => s.evs.reduce((a, b) => a + b, 0);

// ------------------------------------------------------------------ reglas
function legalMoves(s) { const m = monById[s.id]; if (!m) return []; return s.free ? D.moves.map(x => x[0]) : m.m.map(i => D.moves[i][0]); }
function legalAbils(s) { const m = monById[s.id]; if (!m) return []; return s.free ? Object.keys(D.abil) : [...m.a, ...m.h]; }
function problems(s, i) {
  const out = []; const m = monById[s.id]; if (!m) return out;
  const dup = team.findIndex((o, j) => j !== i && o.id && monById[o.id] && monById[o.id].sp === m.sp);
  if (dup >= 0) out.push('Pokémon repetido');
  if (!s.ability) out.push('Sin habilidad'); else if (!legalAbils(s).includes(s.ability)) out.push('Habilidad no permitida');
  const lm = new Set(legalMoves(s)), mv = s.moves.filter(Boolean);
  if (!mv.length) out.push('Sin movimientos');
  if (mv.some(x => !lm.has(x))) out.push('Movimiento que no aprende');
  if (new Set(mv).size !== mv.length) out.push('Movimiento repetido');
  if (evTotal(s) > EV_MAX || s.evs.some(e => e > EV_STAT || e < 0)) out.push('EVs fuera de límite');
  if (s.ivs.some(v => v < 0 || v > 31)) out.push('IVs fuera de límite');
  if (s.item && !D.items.some(x => x[0] === s.item)) out.push('Objeto desconocido');
  return out;
}

// ------------------------------------------------------------------ interfaz del equipo
function renderSlots() {
  $('slots').innerHTML = team.map((s, i) => {
    const m = monById[s.id];
    if (!m) return `<div class="slot empty ${i === cur ? 'on' : ''}" data-i="${i}">+ Hueco ${i + 1}</div>`;
    const pr = problems(s, i);
    return `<div class="slot ${i === cur ? 'on' : ''}" data-i="${i}"><b>${esc(m.n)}</b><small>${m.t.map(t => esc(D.types[t] || t)).join(' / ')}</small>${pr.length ? `<small style="color:var(--bad);display:block">⚠ ${esc(pr[0])}</small>` : ''}</div>`;
  }).join('');
  [...$('slots').children].forEach(el => el.onclick = () => { cur = +el.dataset.i; renderSlots(); renderEditor(true); });
}
function fillSelect(sel, opts, val) { sel.innerHTML = opts.map(([v, t]) => `<option value="${esc(v)}" ${v === val ? 'selected' : ''}>${esc(t)}</option>`).join(''); }

// ------------------------------------------------------------------ desplegable con buscador
const pop = document.createElement('div'); pop.id = 'pickPop'; pop.innerHTML = '<div class="top"><input placeholder="Escribe para buscar…" autocomplete="off"><button class="x ghost" type="button">✕</button></div><ul></ul>';
document.body.appendChild(pop);
const popIn = pop.querySelector('input'), popUl = pop.querySelector('ul');
let popState = null;
function picker(host, o) {
  const curOpt = o.value ? o.options.find(x => x.v === o.value) : null;
  const label = curOpt ? curOpt.t : (o.value && o.missing ? o.missing(o.value) : '');
  host.className = 'pick' + (o.disabled ? ' dis' : '') + (curOpt && curOpt.bad ? ' bad' : '');
  host.innerHTML = `<span class="${label ? '' : 'ph'}">${esc(label || o.placeholder || 'Elige…')}</span><i>▾</i>`;
  host.onclick = () => { if (!o.disabled) openPick(host, o); };
}
function openPick(host, o) {
  popState = { host, o, sel: 0, list: [] };
  pop.style.display = 'block';
  if (innerWidth < 700) { pop.className = 'sheet'; pop.style.cssText = 'display:block'; }
  else {
    pop.className = '';
    const r = host.getBoundingClientRect(), w = Math.min(Math.max(r.width, 260), innerWidth - 16);
    pop.style.width = w + 'px'; pop.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + 'px';
    const below = innerHeight - r.bottom;
    if (below < 260 && r.top > below) { pop.style.top = ''; pop.style.bottom = (innerHeight - r.top + 4) + 'px'; }
    else { pop.style.bottom = ''; pop.style.top = (r.bottom + 4) + 'px'; }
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
      if (n.startsWith(q)) g[0].push(x); else if (n.includes(' ' + q)) g[1].push(x); else if (n.includes(q)) g[2].push(x); else if (k.includes(q)) g[3].push(x);
    }
    list = g.flat();
  }
  popState.list = list; popState.sel = Math.max(0, popState.list.findIndex(x => x.v === o.value));
  if (q) popState.sel = 0;
  popUl.innerHTML = popState.list.length ? popState.list.map((x, i) => `<li data-i="${i}" class="${i === popState.sel ? 'on' : ''}${x.v === o.value ? ' cur' : ''}">${esc(x.t)}${x.sub ? `<small>${x.sub}</small>` : ''}</li>`).join('') : '<li class="none">Nada coincide</li>';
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
const typeName = t => D.types[t] || t;
const catName = c => ({ Ph: 'Físico', Sp: 'Especial', St: 'Estado' }[c] || c);
const moveOpt = x => ({ v: x[0], t: x[1], k: typeName(x[2]) + ' ' + catName(x[3]), sub: `${esc(typeName(x[2]))} · ${catName(x[3])}${x[4] ? ' · ' + x[4] : ''}` });
function renderEditor(reloadModel) {
  const s = team[cur], m = monById[s.id];
  $('monHead').innerHTML = m ? `<h2>${esc(m.n)}</h2>${m.t.map(typeTag).join('')} <button class="ghost" id="clearSlot" style="float:right;padding:4px 10px">Quitar</button>` : '<p style="color:var(--mut)">Busca un Pokémon para este hueco.</p>';
  if (m) $('clearSlot').onclick = () => { team[cur] = blank(); renderAll(true); };
  $('free').checked = s.free; $('shiny').checked = s.shiny;
  const ab = legalAbils(s), hid = new Set(m ? m.h : []);
  const abOpts = ab.map(a => ({ v: a, t: (D.abil[a] ? D.abil[a][0] : a) + (hid.has(a) && !s.free ? ' (oculta)' : ''), sub: D.abil[a] ? esc(D.abil[a][1]).slice(0, 140) : '' }));
  if (s.free) abOpts.sort((x, y) => x.t.localeCompare(y.t));
  picker($('ability'), { options: abOpts, value: s.ability, placeholder: 'Elige habilidad', disabled: !m,
    missing: v => '⚠ ' + (D.abil[v] ? D.abil[v][0] : v) + ' (no permitida)',
    onPick: v => { s.ability = v; renderSlots(); renderEditor(false); } });
  picker($('nature'), { options: D.nat.map(n => ({ v: n[0], t: n[1] + (n[2] !== n[3] ? ` (+${STAT_N[n[2]]}, −${STAT_N[n[3]]})` : '') })), value: s.nature, disabled: !m,
    onPick: v => { s.nature = v; renderEditor(false); } });
  picker($('item'), { options: [{ v: '', t: 'Ninguno' }, ...D.items.map(x => ({ v: x[0], t: x[1] }))], value: s.item, placeholder: 'Ninguno', disabled: !m,
    onPick: v => { s.item = v; renderSlots(); renderEditor(false); } });
  // movimientos
  const pool = (s.free ? D.moves : (m ? m.m.map(i => D.moves[i]) : [])).slice().sort((a, b) => a[1].localeCompare(b[1]));
  const legalSet = new Set(legalMoves(s));
  $('moves').innerHTML = [0, 1, 2, 3].map(k => `<div class="mv"><div data-k="${k}"></div><div class="info">${moveById[s.moves[k]] ? moveInfo(moveById[s.moves[k]]) : ''}</div></div>`).join('');
  [0, 1, 2, 3].forEach(k => {
    const mv = moveById[s.moves[k]], taken = new Set(s.moves.filter((x, j) => x && j !== k));
    const opts = [{ v: '', t: '— Ninguno —' }, ...pool.filter(x => !taken.has(x[0])).map(moveOpt)];
    picker($('moves').querySelector(`[data-k="${k}"]`), { options: opts, value: s.moves[k], placeholder: `Movimiento ${k + 1}`, disabled: !m,
      missing: v => '⚠ ' + (mv ? mv[1] : v) + ' (no lo aprende)',
      onPick: v => { s.moves[k] = v; renderSlots(); renderEditor(false); } });
  });
  renderStats();
  if (reloadModel) showModel(s.id, s.shiny);
}
function moveInfo(mv) {
  const cat = { Ph: 'Físico', Sp: 'Especial', St: 'Estado' }[mv[3]] || mv[3];
  return `${typeTag(mv[2])} ${cat}${mv[4] ? ' · ' + mv[4] : ''}${mv[5] ? ' · ' + mv[5] + '%' : ''}`;
}
function renderStats() {
  const s = team[cur], m = monById[s.id], st = calcStats(s), tot = evTotal(s);
  const left = EV_MAX - tot;
  $('evLeft').textContent = `EVs libres: ${left}`; $('evLeft').className = 'evleft' + (left < 0 ? ' bad' : '');
  const n = D.nat.find(x => x[0] === s.nature);
  let h = '<span class="hd"></span><span class="hd">Base</span><span class="hd">IV</span><span class="hd">EV</span><span class="hd">Total</span>';
  STAT_N.forEach((nm, i) => {
    const b = m ? m.s[i] : 0, cls = n && n[2] !== n[3] ? (n[2] === i ? 'up' : n[3] === i ? 'down' : '') : '';
    h += `<span class="${cls}">${nm}</span><span class="bar"><i style="width:${Math.min(100, b / 1.8)}%;background:${b >= 120 ? '#3ecf8e' : b >= 90 ? '#9bd34a' : b >= 60 ? '#ffb547' : '#ff6b6b'}"></i></span>`
      + `<input type="number" min="0" max="31" data-iv="${i}" value="${s.ivs[i]}" ${m ? '' : 'disabled'}>`
      + `<input type="number" min="0" max="252" step="4" data-ev="${i}" value="${s.evs[i]}" ${m ? '' : 'disabled'}>`
      + `<b class="${cls}">${m ? st[i] : '–'}</b>`;
  });
  $('stats').innerHTML = h;
  $('stats').querySelectorAll('input').forEach(inp => inp.onchange = () => {
    let v = Math.round(+inp.value || 0);
    if (inp.dataset.iv) { s.ivs[+inp.dataset.iv] = Math.max(0, Math.min(31, v)); }
    else {
      const i = +inp.dataset.ev; v = Math.max(0, Math.min(EV_STAT, v));
      const other = evTotal(s) - s.evs[i]; v = Math.min(v, EV_MAX - other); s.evs[i] = Math.max(0, v);
    }
    renderStats(); renderSlots();
  });
}
function renderAll(reload) { renderSlots(); renderEditor(reload); }

// ------------------------------------------------------------------ buscador
let hl = -1, hits = [];
function search() {
  const q = norm($('search').value).trim(), box = $('results');
  if (!q) { box.style.display = 'none'; return; }
  const usedSp = new Set(team.filter((o, j) => j !== cur && o.id && monById[o.id]).map(o => monById[o.id].sp));
  hits = D.mons.filter(m => m._k.includes(q)).slice(0, 60);
  box.innerHTML = hits.length ? hits.map((m, i) => `<div data-i="${i}" class="${usedSp.has(m.sp) ? 'used' : ''}">${esc(m.n)} <small>${m.t.map(t => esc(D.types[t] || t)).join(' / ')}</small></div>`).join('') : '<div style="cursor:default;color:var(--mut)">Sin resultados</div>';
  box.style.display = 'block'; hl = -1;
  [...box.children].forEach(el => el.onmousedown = e => { e.preventDefault(); if (el.dataset.i != null) choose(hits[+el.dataset.i]); });
}
function choose(m) {
  if (!m) return;
  const usedSp = new Set(team.filter((o, j) => j !== cur && o.id && monById[o.id]).map(o => monById[o.id].sp));
  if (usedSp.has(m.sp)) { toast('Ya tienes ese Pokémon en el equipo'); return; }
  const s = team[cur], keepShiny = s.shiny;
  team[cur] = Object.assign(blank(), { id: m.id, ability: m.a[0] || m.h[0] || '', shiny: keepShiny });
  $('search').value = ''; $('results').style.display = 'none';
  renderAll(true);
  if (cur < 5 && !team[cur + 1].id) { /* se queda en este hueco para editarlo */ }
}
$('search').oninput = search;
$('search').onkeydown = e => {
  const box = $('results'); if (box.style.display !== 'block') return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { hl = Math.max(0, Math.min(hits.length - 1, hl + (e.key === 'ArrowDown' ? 1 : -1))); [...box.children].forEach((c, i) => c.classList.toggle('hl', i === hl)); e.preventDefault(); }
  if (e.key === 'Enter') { choose(hits[hl >= 0 ? hl : 0]); e.preventDefault(); }
  if (e.key === 'Escape') box.style.display = 'none';
};
$('search').onblur = () => setTimeout(() => $('results').style.display = 'none', 150);

$('free').onchange = () => { team[cur].free = $('free').checked; renderSlots(); renderEditor(false); };
$('shiny').onchange = () => { team[cur].shiny = $('shiny').checked; showModel(team[cur].id, team[cur].shiny); };

// ------------------------------------------------------------------ Showdown
function showdown(t, player) {
  return t.filter(s => monById[s.id]).map(s => {
    const m = monById[s.id], it = D.items.find(x => x[0] === s.item);
    const ev = s.evs.map((v, i) => v ? `${v} ${STAT_SD[i]}` : '').filter(Boolean).join(' / ');
    const iv = s.ivs.map((v, i) => v !== 31 ? `${v} ${STAT_SD[i]}` : '').filter(Boolean).join(' / ');
    const n = D.nat.find(x => x[0] === s.nature);
    let out = `${m.n}${it ? ' @ ' + it[1] : ''}\nHabilidad: ${s.ability && D.abil[s.ability] ? D.abil[s.ability][0] : '-'}\nNivel: ${LEVEL}\n`;
    if (s.shiny) out += 'Shiny: Sí\n';
    if (ev) out += `EVs: ${ev}\n`;
    out += `Naturaleza ${n ? n[1] : s.nature}\n`;
    if (iv) out += `IVs: ${iv}\n`;
    if (s.free) out += '(Pergamino: movimientos y habilidad libres)\n';
    out += s.moves.filter(Boolean).map(x => `- ${moveById[x] ? moveById[x][1] : x.replace(/^\?/, '')}`).join('\n');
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
const clean = t => t.map(s => ({ ...s, moves: s.moves.map(x => x.startsWith('?') ? '' : x), item: s.item.startsWith('?') ? '' : s.item }));
async function api(body) {
  if (!API) throw new Error('nocfg');
  const r = body ? await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) }) : await fetch(API);
  return r.json();
}
$('save').onclick = async () => {
  const player = $('player').value.trim(), pin = $('pin').value;
  if (!player) { toast('Pon tu nombre'); $('player').focus(); return; }
  if (!pin || pin.length < 3) { toast('Pon una clave de al menos 3 caracteres'); $('pin').focus(); return; }
  if (!team.some(s => s.id)) { toast('El equipo está vacío'); return; }
  const bad = team.map((s, i) => problems(s, i).length ? `${monById[s.id].n}: ${problems(s, i)[0]}` : '').filter(Boolean);
  if (bad.length) { toast('Revisa: ' + bad[0]); return; }
  localStorage.setItem('fw_team', JSON.stringify({ player, team }));
  $('saveMsg').textContent = 'Guardando…';
  try {
    const res = await api({ action: 'save', player, pin, team: clean(team) });
    $('saveMsg').textContent = res.ok ? 'Equipo guardado ✔' : (res.error || 'Error al guardar');
  } catch (e) {
    $('saveMsg').textContent = e.message === 'nocfg' ? 'Guardado solo en este navegador (falta conectar la hoja común)' : 'No se pudo guardar: revisa tu conexión';
  }
};
$('load').onclick = async () => {
  const player = $('player').value.trim(); if (!player) { toast('Pon tu nombre'); return; }
  try {
    const res = await api(); const t = (res.teams || []).find(x => norm(x.player) === norm(player));
    if (!t) { toast('No hay ningún equipo con ese nombre'); return; }
    team = t.team.concat(Array.from({ length: 6 }, blank)).slice(0, 6).map(s => Object.assign(blank(), s)); cur = 0; renderAll(true); toast('Equipo cargado');
  } catch (e) {
    const l = JSON.parse(localStorage.getItem('fw_team') || 'null');
    if (l && norm(l.player) === norm(player)) { team = l.team.map(s => Object.assign(blank(), s)); cur = 0; renderAll(true); toast('Cargado desde este navegador'); }
    else toast('No se pudo cargar');
  }
};

// ------------------------------------------------------------------ equipos de todos
let allTeams = [];
async function loadAll() {
  $('teams').innerHTML = '<p style="color:var(--mut)">Cargando…</p>';
  try { const res = await api(); allTeams = res.teams || []; }
  catch (e) { allTeams = []; $('teams').innerHTML = `<p style="color:var(--mut)">${e.message === 'nocfg' ? 'La hoja común todavía no está conectada.' : 'No se pudieron cargar los equipos.'}</p>`; return; }
  renderAllTeams();
}
function renderAllTeams() {
  const q = norm($('allSearch').value);
  const list = allTeams.filter(t => !q || norm(t.player).includes(q) || t.team.some(s => monById[s.id] && norm(monById[s.id].n).includes(q)));
  $('teams').innerHTML = list.length ? list.map((t, ti) => `<div class="team"><h2>${esc(t.player)} <small>${t.updated ? new Date(t.updated).toLocaleString('es-ES') : ''}</small></h2><ul>${t.team.filter(s => monById[s.id]).map(s => {
    const m = monById[s.id], it = D.items.find(x => x[0] === s.item);
    return `<li><b>${esc(m.n)}</b>${it ? ' @ ' + esc(it[1]) : ''}${s.shiny ? ' ✨' : ''}<br><span>${esc(D.abil[s.ability] ? D.abil[s.ability][0] : '')} · ${esc((D.nat.find(x => x[0] === s.nature) || [, s.nature])[1])}</span><br><span>${s.moves.filter(Boolean).map(x => esc(moveById[x] ? moveById[x][1] : x)).join(' · ')}</span></li>`;
  }).join('')}</ul><button class="ghost" style="margin-top:8px" data-t="${ti}">Copiar en Showdown</button></div>`).join('') : '<p style="color:var(--mut)">Todavía no hay equipos.</p>';
  $('teams').querySelectorAll('button[data-t]').forEach(b => b.onclick = async () => {
    const t = list[+b.dataset.t], txt = showdown(t.team);
    try { await navigator.clipboard.writeText(txt); toast('Copiado'); } catch (e) { prompt('Copia el equipo:', txt); }
  });
}
$('allSearch').oninput = renderAllTeams; $('reload').onclick = loadAll;
$('tabBuild').onclick = () => { $('build').hidden = false; $('all').hidden = true; $('tabBuild').classList.add('on'); $('tabAll').classList.remove('on'); resize(); };
$('tabAll').onclick = () => { $('build').hidden = true; $('all').hidden = false; $('tabAll').classList.add('on'); $('tabBuild').classList.remove('on'); loadAll(); };

// ------------------------------------------------------------------ arranque
(async () => {
  $('stageMsg').textContent = 'Cargando datos…';
  [D, MODELS] = await Promise.all([getJSON('data.json'), getJSON('models.json')]);
  D.mons.forEach(m => { monById[m.id] = m; m._k = norm(m.n + ' ' + m.id + ' ' + m.t.map(t => D.types[t] || t).join(' ')); });
  D.moves.forEach(x => { moveById[x[0]] = x; moveByName[norm(x[1])] = x; moveByName[norm(x[0])] = x; });
  D.items.forEach(x => { itemByName[norm(x[1])] = x; });
  $('itemList').innerHTML = D.items.map(x => `<option value="${esc(x[1])}">`).join('');
  const all = document.createElement('datalist'); all.id = 'mvAll';
  all.innerHTML = [...D.moves].sort((a, b) => a[1].localeCompare(b[1])).map(x => `<option value="${esc(x[1])}">`).join('');
  const leg = document.createElement('datalist'); leg.id = 'mvLegal';
  document.body.append(all, leg);
  const saved = JSON.parse(localStorage.getItem('fw_team') || 'null');
  if (saved) { $('player').value = saved.player || ''; team = saved.team.map(s => Object.assign(blank(), s)); }
  renderAll(true);
})();
