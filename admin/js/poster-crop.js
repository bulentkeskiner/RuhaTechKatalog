// ---------------------------------------------------------------------------
// Görsel düzenleyici: kırp / yakınlaştır / uzaklaştır / konumla.
//
// Kullanıcı görseli çerçevenin altında sürükler (tek parmak / fare), iki
// parmakla, fare tekerleğiyle ya da kaydırıcıyla ölçekler. "Uygula"da çerçeve
// içindeki alan yeni bir görsele dönüştürülür. Kırpma ayarı normalize edilmiş
// olarak döner ({ a, z, px, py }); bir sonraki düzenlemede aynı yerden başlanır.
// ---------------------------------------------------------------------------

const GENERIC_ASPECTS = [['orig', 'Orijinal'], ['1', 'Kare'], ['0.8', '4:5'], ['0.75', '3:4'], ['1.7778', '16:9']];
const OUT_MIN = 300;
const OUT_MAX = 1600;
const FRAME_PAD = 22;

const $ = (id) => document.getElementById(id);

let st = null;     // aktif düzenleme durumu
let wired = false;

function loadImg(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Görsel açılamadı'));
    img.src = url;
  });
}

function aspectValue(key) {
  return key === 'orig' ? st.natW / st.natH : parseFloat(key) || 1;
}

/** Çerçeveyi sahneye sığdırır. */
function layoutFrame() {
  const stage = $('psCropStage');
  const sw = stage.clientWidth;
  const sh = stage.clientHeight;
  const a = aspectValue(st.aspectKey);
  let fw = Math.min(sw - FRAME_PAD * 2, (sh - FRAME_PAD * 2) * a);
  fw = Math.max(40, fw);
  const fh = fw / a;
  st.f = { x: (sw - fw) / 2, y: (sh - fh) / 2, w: fw, h: fh };
}

function bounds() {
  const { f, natW, natH } = st;
  const contain = Math.min(f.w / natW, f.h / natH);
  const cover = Math.max(f.w / natW, f.h / natH);
  return { min: contain * 0.5, max: cover * 6, contain, cover };
}

function clampPos() {
  const { f } = st;
  const w = st.natW * st.s;
  const h = st.natH * st.s;
  // Görsel çerçeveden büyükse çerçeveyi örtsün; küçükse çerçevenin içinde kalsın.
  st.x = w >= f.w ? Math.min(f.x, Math.max(f.x + f.w - w, st.x)) : Math.max(f.x, Math.min(f.x + f.w - w, st.x));
  st.y = h >= f.h ? Math.min(f.y, Math.max(f.y + f.h - h, st.y)) : Math.max(f.y, Math.min(f.y + f.h - h, st.y));
}

function draw() {
  const img = $('psCropImg');
  img.style.width = `${st.natW * st.s}px`;
  img.style.height = `${st.natH * st.s}px`;
  img.style.transform = `translate(${st.x}px, ${st.y}px)`;
  const fr = $('psCropFrame').style;
  fr.left = `${st.f.x}px`;
  fr.top = `${st.f.y}px`;
  fr.width = `${st.f.w}px`;
  fr.height = `${st.f.h}px`;
  const b = bounds();
  $('psZoom').value = String(Math.round(1000 * Math.log(st.s / b.min) / Math.log(b.max / b.min)));
  const pct = Math.round((st.s / b.cover) * 100);
  $('psZoomVal').textContent = `%${pct}`;
}

function zoomTo(s, cx, cy) {
  const b = bounds();
  const ns = Math.min(b.max, Math.max(b.min, s));
  if (cx === undefined) { cx = st.f.x + st.f.w / 2; cy = st.f.y + st.f.h / 2; }
  st.x = cx - (cx - st.x) * (ns / st.s);
  st.y = cy - (cy - st.y) * (ns / st.s);
  st.s = ns;
  clampPos();
  draw();
}

/** mode: 'cover' (çerçeveyi doldur) | 'contain' (tamamı görünsün) */
function fit(mode) {
  const b = bounds();
  st.s = mode === 'contain' ? b.contain : b.cover;
  st.x = st.f.x + (st.f.w - st.natW * st.s) / 2;
  st.y = st.f.y + (st.f.h - st.natH * st.s) / 2;
  clampPos();
  draw();
}

function applySaved(c) {
  st.s = (c.z * st.f.w) / st.natW;
  st.x = st.f.x + c.px * st.f.w;
  st.y = st.f.y + c.py * st.f.h;
  const b = bounds();
  st.s = Math.min(b.max, Math.max(b.min, st.s));
  clampPos();
  draw();
}

function currentCrop() {
  return {
    a: st.aspectKey,
    z: (st.natW * st.s) / st.f.w,
    px: (st.x - st.f.x) / st.f.w,
    py: (st.y - st.f.y) / st.f.h,
  };
}

function renderAspects() {
  $('psAspects').innerHTML = st.aspects.map(([k, label]) => `
    <button type="button" class="ps-asp${k === st.aspectKey ? ' on' : ''}" data-asp="${k}">${label}</button>`).join('');
}

function setAspect(key) {
  st.aspectKey = key;
  renderAspects();
  layoutFrame();
  fit('cover');
}

async function bake() {
  const { f } = st;
  const srcPerFrame = f.w / st.s; // çerçeve genişliğine düşen kaynak piksel
  const outW = Math.round(Math.min(OUT_MAX, Math.max(OUT_MIN, srcPerFrame)));
  const outH = Math.max(1, Math.round(outW * (f.h / f.w)));
  const k = outW / f.w;
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const c = canvas.getContext('2d');
  if (!st.alpha) { c.fillStyle = '#ffffff'; c.fillRect(0, 0, outW, outH); }
  c.imageSmoothingQuality = 'high';
  c.drawImage(st.img, (st.x - f.x) * k, (st.y - f.y) * k, st.natW * st.s * k, st.natH * st.s * k);
  const blob = await new Promise((r) => canvas.toBlob(r, st.alpha ? 'image/png' : 'image/jpeg', 0.9));
  canvas.width = 0;
  canvas.height = 0;
  if (!blob) throw new Error('Görsel kaydedilemedi');
  return blob;
}

function close(result) {
  if (!st) return;
  const { resolve } = st;
  st = null;
  $('psCrop').classList.remove('open');
  document.body.classList.remove('ps-noscroll');
  resolve(result);
}

function wire() {
  wired = true;
  const stage = $('psCropStage');
  const pointers = new Map();
  let pinch = null;

  stage.addEventListener('pointerdown', (e) => {
    if (!st) return;
    e.preventDefault();
    stage.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), s: st.s };
    }
  });
  stage.addEventListener('pointermove', (e) => {
    if (!st || !pointers.has(e.pointerId)) return;
    const prev = pointers.get(e.pointerId);
    const cur = { x: e.clientX, y: e.clientY };
    pointers.set(e.pointerId, cur);
    if (pointers.size >= 2 && pinch) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const r = stage.getBoundingClientRect();
      zoomTo(pinch.s * (d / pinch.d), (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
    } else if (pointers.size === 1) {
      st.x += cur.x - prev.x;
      st.y += cur.y - prev.y;
      clampPos();
      draw();
    }
  });
  const up = (e) => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
  };
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', up);
  stage.addEventListener('wheel', (e) => {
    if (!st) return;
    e.preventDefault();
    const r = stage.getBoundingClientRect();
    zoomTo(st.s * Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });

  $('psZoom').addEventListener('input', (e) => {
    if (!st) return;
    const b = bounds();
    zoomTo(b.min * Math.pow(b.max / b.min, Number(e.target.value) / 1000));
  });
  $('psZoomIn').addEventListener('click', () => st && zoomTo(st.s * 1.15));
  $('psZoomOut').addEventListener('click', () => st && zoomTo(st.s / 1.15));
  $('psCropFill').addEventListener('click', () => st && fit('cover'));
  $('psCropFit').addEventListener('click', () => st && fit('contain'));
  $('psAspects').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-asp]');
    if (btn && st && btn.dataset.asp !== st.aspectKey) setAspect(btn.dataset.asp);
  });
  $('psCropCancel').addEventListener('click', () => close(null));
  $('psCropOk').addEventListener('click', async () => {
    if (!st) return;
    const btn = $('psCropOk');
    btn.disabled = true;
    try {
      const crop = currentCrop();
      const blob = await bake();
      close({ blob, crop });
    } catch (err) {
      console.error(err);
      close(null);
    } finally {
      btn.disabled = false;
    }
  });
  document.addEventListener('keydown', (e) => { if (st && e.key === 'Escape') close(null); });
  window.addEventListener('resize', () => {
    if (!st) return;
    const c = currentCrop();
    layoutFrame();
    applySaved(c);
  });
}

/**
 * @param {object} o
 * @param {string} o.url       düzenlenecek (orijinal) görselin adresi
 * @param {boolean} o.alpha    şeffaflık korunacak mı (PNG çıktı)
 * @param {Array} [o.aspects]  alana özel oranlar [[değer, etiket], ...] — ilki varsayılan
 * @param {object} [o.crop]    önceki kırpma ayarı
 * @returns {Promise<null | { blob: Blob, crop: object }>}
 */
export async function openCropper({ url, alpha, aspects = [], crop = null }) {
  if (!wired) wire();
  const img = await loadImg(url);
  return new Promise((resolve) => {
    const all = [...aspects, ...GENERIC_ASPECTS];
    st = {
      img, natW: img.naturalWidth, natH: img.naturalHeight, alpha, resolve,
      aspects: all,
      aspectKey: crop && all.some(([k]) => k === crop.a) ? crop.a : all[0][0],
      s: 1, x: 0, y: 0, f: null,
    };
    $('psCropImg').src = url;
    $('psCrop').classList.add('open');
    document.body.classList.add('ps-noscroll');
    renderAspects();
    requestAnimationFrame(() => {
      if (!st) return;
      layoutFrame();
      if (crop) applySaved(crop); else fit('cover');
    });
  });
}
