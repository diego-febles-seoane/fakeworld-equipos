// Retratos estilo Cobblemon (portraitScale / portraitTranslation de cada poser)
const Portrait = (() => {
  let R = null, cam, scn; const cache = {}; let queue = Promise.resolve();
  function init() {
    if (R) return true;
    try { R = new THREE.WebGLRenderer({ antialias: false, alpha: true, preserveDrawingBuffer: true }); } catch (e) { R = false; return false; }
    R.setPixelRatio(1); R.setSize(PW, PH, false);
    scn = new THREE.Scene(); scn.add(new THREE.AmbientLight(0xffffff, 0.8));
    const l = new THREE.DirectionalLight(0xffffff, 0.45); l.position.set(-1, 2, -2); scn.add(l);
    cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -1000, 1000);
    return true;
  }
  const PW = 128, PH = 128;
  async function make(id, shiny) {
    const rec = MODELS[id]; if (!rec || !init()) return null;
    const [geo, tex, an] = await Promise.all([getJSON(`m/g/${rec.g}.json`), getTex(`m/t/${shiny ? rec.s : rec.t}.png`), rec.an ? getJSON(`m/a/${rec.an}.json`) : null]);
    // buildModel/applyAnim usan globales del visor: se guardan y se restauran
    const sb = bones, sa = anims, sn = animName, sm = material;
    const root = buildModel(geo, tex);
    anims = an ? an.animations : {}; animName = an ? 'animation.x.idle' : null; applyAnim(0);
    bones = sb; anims = sa; animName = sn; material = sm;
    const ps = rec.ps || 1, pt = rec.pt || [0, 0, 0];
    const piv = new THREE.Group(); piv.add(root);
    root.position.set(0, -24, 0); root.rotation.set(0, PORT.ry * D2R, 0);
    const outer = new THREE.Group(); outer.add(piv); piv.scale.setScalar(ps);
    outer.position.set(PORT.sx * pt[0] * 16, -pt[1] * 16, 0);
    scn.add(outer);
    const h = PORT.h, w = h * PW / PH;
    cam.left = -w; cam.right = w; cam.top = h + PORT.cy; cam.bottom = -h + PORT.cy; cam.position.set(0, 0, -100); cam.lookAt(0, 0, 0); cam.updateProjectionMatrix();
    R.render(scn, cam);
    const url = R.domElement.toDataURL('image/png');
    scn.remove(outer);
    return url;
  }
  return { make,
    get(id, shiny) {
      const k = id + (shiny ? '*' : '');
      if (!cache[k]) cache[k] = (queue = queue.then(() => make(id, shiny)).catch(() => null));
      return cache[k];
    }
  };
})();
const PORT = { h: 22, cy: -14, sx: 1, ry: -32 };
