import { escapeHtml, debounce, toast } from './utils.js';
import { TEMPLATES, getTemplate, POSTER_W, lines } from './poster-templates.js';
import { openCropper } from './poster-crop.js';

// ---------------------------------------------------------------------------
// Katalog Görseli: şablon seç → bilgileri doldur → canlı önizle → JPG oluştur.
//
// Form, şablonun `fields` şemasından otomatik üretilir. Değerler ve yüklenen
// görseller tarayıcıda IndexedDB'de saklanır (görseller büyük olabildiği için
// localStorage yerine). Görsel çıktısı html2canvas ile tarayıcıda alınır;
// kütüphane yalnızca "Görseli Oluştur"a basılınca yüklenir.
// ---------------------------------------------------------------------------

const ROUTE = '#/katalog';
const H2C_URL = 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js';
const MAX_CANVAS_AREA = 16_000_000;   // iOS Safari'nin tuval sınırının altında kal
const EXPORT_SCALE = 2;               // 1080 px → 2160 px genişlik
const UPLOAD_MAX = 1400;              // yüklenen görselin en uzun kenarı (px)
const CATALOG_IMG_MAX = 1000;
const FONT_FACES = ['400 16px "Plus Jakarta Sans"', '500 16px "Plus Jakarta Sans"', '700 16px "Plus Jakarta Sans"', '800 16px "Plus Jakarta Sans"'];
const FONT_SAMPLE = 'AaİıŞşĞğÜüÖöÇç0123456789$₺€·';

const CHEVRON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m6 9 6 6 6-6"/></svg>';
const ICON_UP = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="m6 15 6-6 6 6"/></svg>';
const ICON_DOWN = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="m6 9 6 6 6-6"/></svg>';
const ICON_X = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M6 6l12 12M18 6 6 18"/></svg>';
const ICON_CROP = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/></svg>';
const ICON_GRIP = '<svg width="12" height="16" viewBox="0 0 12 18" fill="currentColor"><circle cx="3" cy="3" r="1.6"/><circle cx="9" cy="3" r="1.6"/><circle cx="3" cy="9" r="1.6"/><circle cx="9" cy="9" r="1.6"/><circle cx="3" cy="15" r="1.6"/><circle cx="9" cy="15" r="1.6"/></svg>';
const CHECK_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------------------
// IndexedDB (küçük anahtar–değer deposu)
// ---------------------------------------------------------------------------
let dbPromise = null;
function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open('ruhatech-poster', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('kv');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}
async function idb(mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('kv', mode);
    const req = fn(tx.objectStore('kv'));
    tx.oncomplete = () => resolve(req ? req.result : undefined);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}
const idbGet = (k) => idb('readonly', (s) => s.get(k));
const idbSet = (k, v) => idb('readwrite', (s) => s.put(v, k));
const idbDel = (k) => idb('readwrite', (s) => s.delete(k));
const idbKeys = () => idb('readonly', (s) => s.getAllKeys());

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
let values = {};              // şablon id → değerler
let currentId = null;         // açık şablon (editör), yoksa seçim ekranı
let products = [];
let tab = 'form';             // mobilde: 'form' | 'preview'
let exporting = false;
let result = null;            // { file, url, name }
let readyPromise = null;
const images = new Map();     // görsel id → blob URL
const openKeys = new Set();   // açık bölüm / liste öğeleri (yeniden çizimde korunur)
const closedKeys = new Set(); // varsayılanı açık olup kullanıcının kapattığı bölümler
const imgMeta = new Map();    // kırpılmış görsel id → { orig: orijinal görsel id, crop }
const bulkPaths = new Set();  // "Toplu düzenle" modundaki kutucuk alanları
let chipDrag = null;          // kutucuk sürükleme durumu

// preview: önizleme/küçük resimde boş alanlara soluk ipucu çizilir; indirilen görsele girmez.
const ctx = { img: resolveImg, preview: true };
const exportCtx = { img: resolveImg, preview: false };

function resolveImg(v) {
  if (!v) return '';
  if (v.startsWith('@')) return images.get(v.slice(1)) || '';
  return v;
}

function currentTpl() { return getTemplate(currentId); }
function valuesFor(tpl) {
  if (!values[tpl.id]) values[tpl.id] = tpl.defaults();
  return values[tpl.id];
}

async function loadState() {
  try {
    const saved = await idbGet('state');
    if (saved && saved.values) {
      for (const tpl of TEMPLATES) {
        if (saved.values[tpl.id]) {
          values[tpl.id] = { ...tpl.defaults(), ...saved.values[tpl.id] };
          if (tpl.migrate) tpl.migrate(values[tpl.id]);
        }
      }
    }
    // Kayıtlı değerlerin kullandığı görselleri yükle, kullanılmayanları sil.
    const used = new Set();
    JSON.stringify(values, (k, v) => {
      if (typeof v === 'string' && v.startsWith('@')) used.add(v.slice(1));
      return v;
    });
    const keys = await idbKeys();
    // Kırpılmış görsellerin orijinalleri de korunur (yeniden düzenlenebilsin).
    await Promise.all(keys.filter((k) => String(k).startsWith('meta:')).map(async (k) => {
      const id = String(k).slice(5);
      if (!used.has(id)) { await idbDel(k); return; }
      const meta = await idbGet(k);
      if (meta) imgMeta.set(id, meta);
    }));
    for (const meta of imgMeta.values()) used.add(meta.orig);
    await Promise.all(keys.filter((k) => String(k).startsWith('img:')).map(async (k) => {
      const id = String(k).slice(4);
      if (!used.has(id)) { await idbDel(k); return; }
      const blob = await idbGet(k);
      if (blob) images.set(id, URL.createObjectURL(blob));
    }));
  } catch (err) {
    console.warn('Katalog görseli kaydı okunamadı:', err);
  }
}

const saveState = debounce(async () => {
  try {
    await idbSet('state', { values });
  } catch (err) {
    console.warn('Katalog görseli kaydedilemedi:', err);
  }
}, 400);

// ---- Yol (path) yardımcıları: "groups.2.models" --------------------------------
function getAt(obj, path) {
  return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}
function setAt(obj, path, value) {
  const keys = path.split('.');
  const last = keys.pop();
  const target = keys.reduce((o, k) => o[k], obj);
  target[last] = value;
}
function findField(fields, key) {
  for (const f of fields) {
    if (f.type === 'section') {
      const hit = findField(f.fields, key);
      if (hit) return hit;
    } else if (f.key === key) {
      return f;
    }
  }
  return null;
}
/** "groups.2.logo" → groups alanının alt alanı "logo" */
function fieldForPath(tpl, path) {
  const parts = path.split('.');
  const top = findField(tpl.fields, parts[0]);
  if (!top || parts.length === 1) return top;
  return top.type === 'list' ? findField(top.fields, parts[2]) : null;
}
const domId = (path) => 'ps_' + path.replace(/\./g, '_');

// ---------------------------------------------------------------------------
// Görseller
// ---------------------------------------------------------------------------
async function shrinkImage(blob, max) {
  let bmp;
  try { bmp = await createImageBitmap(blob); } catch (_) { return blob; }
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  if (scale === 1 && blob.size < 1.2 * 1024 * 1024) { bmp.close?.(); return blob; }
  const w = Math.max(1, Math.round(bmp.width * scale));
  const h = Math.max(1, Math.round(bmp.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext('2d');
  c.imageSmoothingQuality = 'high';
  c.drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  // PNG/WebP şeffaflık taşıyabilir; şeffaf arka planlı ürün fotoğrafları bozulmasın.
  const keepAlpha = /png|webp|gif/i.test(blob.type);
  const out = await new Promise((r) => canvas.toBlob(r, keepAlpha ? 'image/png' : 'image/jpeg', 0.9));
  return out && out.size < blob.size * 1.5 ? out : (out || blob);
}

async function storeImage(blob) {
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  try { await idbSet('img:' + id, blob); } catch (err) { console.warn(err); }
  images.set(id, URL.createObjectURL(blob));
  return '@' + id;
}

async function imageFromUrl(url) {
  const res = await fetch(url, { mode: 'cors' });
  if (!res.ok) throw new Error('Görsel indirilemedi');
  return storeImage(await shrinkImage(await res.blob(), CATALOG_IMG_MAX));
}

// ---------------------------------------------------------------------------
// Seçim ekranı
// ---------------------------------------------------------------------------
function renderTemplateGrid() {
  $('psTplGrid').innerHTML = TEMPLATES.map((t) => {
    const v = valuesFor(t);
    return `
    <button type="button" class="ps-tpl-card" data-tpl="${t.id}">
      <span class="ps-thumb"><span class="ps-sheet">${t.render(v, ctx)}</span></span>
      <span class="ps-tpl-info">
        <span class="ps-tpl-name">${escapeHtml(t.name)}<span class="ps-tpl-size">${escapeHtml(t.sizeLabel(v))}</span></span>
        <span class="ps-tpl-desc">${escapeHtml(t.desc)}</span>
      </span>
    </button>`;
  }).join('');
  requestAnimationFrame(fitAll);
}

// ---------------------------------------------------------------------------
// Form (şemadan üretilir)
// ---------------------------------------------------------------------------
function attrs(f) {
  return [
    f.max ? `maxlength="${f.max}"` : '',
    f.placeholder ? `placeholder="${escapeHtml(f.placeholder)}"` : '',
    f.inputmode ? `inputmode="${f.inputmode}"` : '',
  ].join(' ');
}
const help = (f, extra = '') => (f.help || extra ? `<div class="help-text">${escapeHtml(f.help || '')}${extra}</div>` : '');
/** "12/40" karakter sayacı: sınırı olan metin alanlarının etiket satırında. */
const charCount = (f, path, val) => (f.max ? `<span class="ps-count${String(val ?? '').length >= f.max ? ' full' : ''}" data-count-for="${path}">${String(val ?? '').length}/${f.max}</span>` : '');
const labelWithCount = (f, id, path, val) => `<div class="ps-label-row"><label for="${id}">${escapeHtml(f.label)}</label>${charCount(f, path, val)}</div>`;
/** Sürgü değerinin yazısı: "248 px", en küçük değerde "Otomatik" gibi. */
const rangeText = (f, n) => (f.autoLabel && n <= f.min ? f.autoLabel : `${n}${f.unit ? ' ' + f.unit : ''}`);
/** Etiket (kutucuk) öğesini tek satıra ve karakter sınırına indirger. */
const clipTag = (f, t) => {
  const s = String(t || '').replace(/\s+/g, ' ').trim();
  return f && f.itemMax ? s.slice(0, f.itemMax).trim() : s;
};

function fieldHTML(f, obj, prefix) {
  if (f.when && !f.when(valuesFor(currentTpl()))) return '';
  if (f.type === 'section') {
    const key = 'sec:' + f.title;
    const open = openKeys.has(key) || (f.open && !closedKeys.has(key));
    return `
    <details class="ps-sec" data-key="${escapeHtml(key)}"${open ? ' open' : ''}>
      <summary>${escapeHtml(f.title)}${CHEVRON}</summary>
      <div class="ps-sec-body">${f.fields.map((sf) => fieldHTML(sf, obj, prefix)).join('')}</div>
    </details>`;
  }
  if (f.type === 'catalogFill') {
    return `<button type="button" class="btn btn-block ps-fill" data-catalog-fill>
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20 7 12 3 4 7v10l8 4 8-4V7Z"/><path d="M4 7l8 4 8-4M12 11v10"/></svg>
      ${escapeHtml(f.label)}</button>`;
  }

  if (f.type === 'resetKeys') {
    return `<button type="button" class="pl-linkbtn ps-reset-keys" data-reset-keys="${escapeHtml(f.keys.join(','))}">${escapeHtml(f.label)}</button>`;
  }

  const path = prefix + f.key;
  const id = domId(path);
  const val = obj[f.key];
  const label = `<label for="${id}">${escapeHtml(f.label)}</label>`;

  switch (f.type) {
    case 'text':
      return `<div class="field">${labelWithCount(f, id, path, val)}<input id="${id}" type="text" data-path="${path}" value="${escapeHtml(val ?? '')}" ${attrs(f)}>${help(f)}</div>`;
    case 'textarea': {
      const count = f.countLines ? ` <span class="ps-lines" data-lines-for="${path}">${lines(val).length} satır</span>` : '';
      return `<div class="field">${labelWithCount(f, id, path, val)}<textarea id="${id}" data-path="${path}" rows="${f.rows || 3}" ${attrs(f)}>${escapeHtml(val ?? '')}</textarea>${help(f, count)}</div>`;
    }
    case 'select':
      return `<div class="field">${label}<select id="${id}" data-path="${path}">${f.options.map(([v, l]) => `<option value="${escapeHtml(v)}"${String(val) === v ? ' selected' : ''}>${escapeHtml(l)}</option>`).join('')}</select>${help(f)}</div>`;
    case 'toggle':
      return `<label class="pl-switch ps-switch"><span>${escapeHtml(f.label)}</span><input id="${id}" type="checkbox" data-path="${path}"${val ? ' checked' : ''}></label>`;
    case 'color':
      return `<div class="field">${label}
        <div class="ps-color">
          <input id="${id}" type="color" data-path="${path}" value="${escapeHtml(val || '#000000')}">
          ${(f.presets || []).map((c) => `<button type="button" class="ps-sw${String(val).toLowerCase() === c ? ' on' : ''}" data-swatch="${path}" data-color="${c}" style="background:${c}" aria-label="Renk ${c}"></button>`).join('')}
        </div>${help(f)}</div>`;
    case 'image': {
      const src = resolveImg(val);
      return `<div class="field"><span class="ps-label">${escapeHtml(f.label)}</span>
        <div class="ps-img">
          <span class="ps-img-thumb">${src ? `<img src="${escapeHtml(src)}" alt="">` : 'Yok'}</span>
          <span class="ps-img-actions">
            <label class="btn btn-sm">${src ? 'Değiştir' : 'Görsel seç'}<input type="file" accept="image/*" hidden data-img="${path}"></label>
            ${src ? `<button type="button" class="btn btn-sm" data-img-edit="${path}">${ICON_CROP}Düzenle</button>` : ''}
            ${f.catalog ? `<button type="button" class="btn btn-sm" data-catalog-img="${path}">Katalogdan</button>` : ''}
            ${src ? `<button type="button" class="btn btn-sm pl-btn-ghost" data-img-clear="${path}">Kaldır</button>` : ''}
          </span>
        </div>${help(f)}</div>`;
    }
    case 'range': {
      const n = Number.isFinite(Number(val)) && val !== '' && val != null ? Number(val) : f.min;
      return `<div class="field ps-range">
        <div class="ps-label-row"><label for="${id}">${escapeHtml(f.label)}</label><span class="ps-count" data-range-for="${path}">${escapeHtml(rangeText(f, n))}</span></div>
        <div class="ps-range-row">
          <button type="button" class="ps-step" data-range-step="-1" data-range-path="${path}" aria-label="${escapeHtml(f.label)} azalt">−</button>
          <input id="${id}" type="range" data-path="${path}" min="${f.min}" max="${f.max}" step="${f.step || 1}" value="${n}">
          <button type="button" class="ps-step" data-range-step="1" data-range-path="${path}" aria-label="${escapeHtml(f.label)} artır">+</button>
        </div>${help(f)}</div>`;
    }
    case 'tags':
      return tagsHTML(f, path, val);
    case 'list': {
      const arr = Array.isArray(val) ? val : [];
      const full = f.max && arr.length >= f.max;
      return `
      <div class="ps-list" data-list="${path}">
        ${arr.map((item, i) => {
          const key = `${path}.${i}`;
          return `
          <details class="ps-item" data-key="${key}"${openKeys.has(key) ? ' open' : ''}>
            <summary>
              <span class="ps-item-title">${escapeHtml(f.itemTitle(item, i))}</span>
              <button type="button" class="pl-co-btn" data-move="-1" data-list-path="${path}" data-index="${i}" aria-label="Yukarı taşı"${i === 0 ? ' disabled' : ''}>${ICON_UP}</button>
              <button type="button" class="pl-co-btn" data-move="1" data-list-path="${path}" data-index="${i}" aria-label="Aşağı taşı"${i === arr.length - 1 ? ' disabled' : ''}>${ICON_DOWN}</button>
              <button type="button" class="pl-co-btn ps-del" data-remove data-list-path="${path}" data-index="${i}" aria-label="Sil">${ICON_X}</button>
            </summary>
            <div class="ps-item-body">${f.fields.map((sf) => fieldHTML(sf, item, key + '.')).join('')}</div>
          </details>`;
        }).join('')}
        <div class="ps-list-actions">
          <button type="button" class="btn btn-sm" data-add="${path}"${full ? ' disabled' : ''}>+ ${escapeHtml(f.label)} ekle</button>
          ${f.catalog ? `<button type="button" class="btn btn-sm" data-catalog-add="${path}"${full ? ' disabled' : ''}>Katalogdan ekle</button>` : ''}
          ${f.max ? `<span class="count-chip">${arr.length} / ${f.max}</span>` : ''}
        </div>
      </div>`;
    }
    default:
      return '';
  }
}

// ---- Kutucuk (etiket) alanı: modeller / özellikler --------------------------
// Değer, şablonların beklediği gibi satırlara bölünmüş düz metin olarak saklanır.
function tagsHTML(f, path, val) {
  const items = lines(val);
  const id = domId(path);
  const full = f.max && items.length >= f.max;
  const countTxt = `${items.length}${f.max ? ' / ' + f.max : ''} adet`;
  if (bulkPaths.has(path)) {
    return `<div class="field ps-tags" data-tags="${path}">
      <label for="${id}">${escapeHtml(f.label)}</label>
      <textarea id="${id}" data-path="${path}" rows="${Math.min(14, Math.max(5, items.length + 1))}">${escapeHtml(val ?? '')}</textarea>
      <div class="help-text ps-tags-foot">Her satıra bir tane${f.max ? `, en fazla ${f.max} satır` : ''}${f.itemMax ? `, satır başına ${f.itemMax} karakter` : ''}. <span class="ps-lines" data-lines-for="${path}">${items.length} satır</span>
        <button type="button" class="pl-linkbtn" data-tag-bulk="${path}">Kutucuk görünümü</button></div>
    </div>`;
  }
  return `<div class="field ps-tags" data-tags="${path}">
    <label for="${id}">${escapeHtml(f.label)}</label>
    <div class="ps-chips" data-chips="${path}">
      ${items.map((t, i) => `<span class="ps-chip" data-i="${i}">
        <span class="ps-chip-h" title="Sürükleyerek sıralayın">${ICON_GRIP}</span>
        <button type="button" class="ps-chip-t" data-chip-edit="${i}" data-chips-path="${path}" title="Düzenlemek için dokunun">${escapeHtml(t)}</button>
        <button type="button" class="ps-chip-x" data-chip-del="${i}" data-chips-path="${path}" aria-label="${escapeHtml(t)} sil">${ICON_X}</button>
      </span>`).join('') || '<span class="ps-chips-empty">Henüz eklenmedi.</span>'}
    </div>
    <div class="ps-tag-add">
      <input id="${id}" type="text" data-tag-input="${path}"${f.itemMax ? ` maxlength="${f.itemMax}"` : ''} placeholder="${escapeHtml(f.placeholder || 'Yazın ve ekleyin')}" enterkeyhint="done" autocomplete="off"${full ? ' disabled' : ''}>
      <button type="button" class="btn btn-primary" data-tag-add="${path}"${full ? ' disabled' : ''}>Ekle</button>
    </div>
    <div class="help-text ps-tags-foot"><span class="ps-lines">${countTxt}</span>${f.itemMax ? ` · en fazla ${f.itemMax} karakter` : ''} · Sürükleyerek sıralayın, dokunarak düzenleyin.
      <button type="button" class="pl-linkbtn" data-tag-bulk="${path}">Toplu düzenle</button></div>
  </div>`;
}

function refreshTags(path, focusInput) {
  const tpl = currentTpl();
  const el = $('psForm').querySelector(`.ps-tags[data-tags="${path}"]`);
  const f = fieldForPath(tpl, path);
  if (!el || !f) return;
  el.outerHTML = tagsHTML(f, path, getAt(valuesFor(tpl), path));
  if (focusInput) $(domId(path))?.focus();
}

function setTags(path, items, focusInput) {
  setAt(valuesFor(currentTpl()), path, items.join('\n'));
  refreshTags(path, focusInput);
  updateItemTitle(path);
  changed();
}

function addTags(path, text) {
  const tpl = currentTpl();
  const f = fieldForPath(tpl, path);
  const items = lines(getAt(valuesFor(tpl), path));
  const add = String(text || '').split(/[\n,;]+/).map((t) => clipTag(f, t)).filter(Boolean);
  if (!add.length) return;
  const room = f.max ? f.max - items.length : Infinity;
  if (add.length > room) toast(`En fazla ${f.max} adet eklenebilir.`, 'err');
  setTags(path, [...items, ...add.slice(0, Math.max(0, room))], true);
}

/** Liste öğesinin başlığını (ör. "SAMSUNG · 6") yeniden çizmeden günceller. */
function updateItemTitle(path) {
  const tpl = currentTpl();
  const v = valuesFor(tpl);
  const m = path.match(/^([^.]+)\.(\d+)\./);
  if (!m) return;
  const f = findField(tpl.fields, m[1]);
  const head = $('psForm').querySelector(`.ps-item[data-key="${m[1]}.${m[2]}"] .ps-item-title`);
  if (f && head) head.textContent = f.itemTitle(v[m[1]][Number(m[2])], Number(m[2]));
}

function wireChips(form) {
  form.addEventListener('keydown', (e) => {
    const input = e.target.closest('[data-tag-input]');
    if (!input || e.key !== 'Enter') return;
    e.preventDefault();
    addTags(input.dataset.tagInput, input.value);
  });
  form.addEventListener('paste', (e) => {
    const input = e.target.closest('[data-tag-input]');
    const text = e.clipboardData && e.clipboardData.getData('text');
    if (!input || !text || !/[\n,;]/.test(text)) return; // liste yapıştırma: kutucuklara böl
    e.preventDefault();
    addTags(input.dataset.tagInput, text);
  });

  // Tutamaktan sürükle-bırak (fare + dokunmatik), alt satıra kayan kutucuklarda da çalışır.
  form.addEventListener('pointerdown', (e) => {
    const handle = e.target.closest('.ps-chip-h');
    if (!handle || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    const chip = handle.closest('.ps-chip');
    const list = chip.parentElement;
    chipDrag = { chip, list, pointerId: e.pointerId };
    chip.classList.add('dragging');
    list.setPointerCapture(e.pointerId);
  });
  form.addEventListener('pointermove', (e) => {
    if (!chipDrag || e.pointerId !== chipDrag.pointerId) return;
    const { chip, list } = chipDrag;
    const target = [...list.children].find((el) => {
      if (el === chip) return false;
      const r = el.getBoundingClientRect();
      return e.clientX >= r.left - 3 && e.clientX <= r.right + 3 && e.clientY >= r.top - 3 && e.clientY <= r.bottom + 3;
    });
    if (target) {
      const r = target.getBoundingClientRect();
      const before = e.clientX < r.left + r.width / 2;
      const ref = before ? target : target.nextElementSibling;
      if (ref !== chip && chip.nextElementSibling !== ref) list.insertBefore(chip, ref);
    }
    if (e.clientY < 70) window.scrollBy(0, -12);
    else if (e.clientY > window.innerHeight - 110) window.scrollBy(0, 12);
  });
  const end = (e) => {
    if (!chipDrag || e.pointerId !== chipDrag.pointerId) return;
    const { chip, list } = chipDrag;
    chipDrag = null;
    chip.classList.remove('dragging');
    const path = list.dataset.chips;
    const items = lines(getAt(valuesFor(currentTpl()), path));
    const order = [...list.querySelectorAll('.ps-chip')].map((el) => items[Number(el.dataset.i)]);
    setTags(path, order);
  };
  form.addEventListener('pointerup', end);
  form.addEventListener('pointercancel', end);
}

function renderForm() {
  const tpl = currentTpl();
  const v = valuesFor(tpl);
  const form = $('psForm');
  const scroll = window.scrollY;
  form.innerHTML = tpl.fields.map((f) => fieldHTML(f, v, '')).join('');
  window.scrollTo(0, scroll);
}

function changed() {
  saveState();
  schedulePreview();
}

function onInput(e) {
  const el = e.target;
  const path = el.dataset.path;
  if (!path) return;
  const tpl = currentTpl();
  const v = valuesFor(tpl);
  let value = el.type === 'checkbox' ? el.checked : el.value;
  if (el.type === 'range') value = Number(value);
  const f = fieldForPath(tpl, path);
  if (el.type === 'range' && f) {
    const out = $('psForm').querySelector(`[data-range-for="${path}"]`);
    if (out) out.textContent = rangeText(f, value);
  }
  if (f && f.type === 'tags' && el.tagName === 'TEXTAREA') {
    // Toplu düzenleme: satır sayısı ve satır uzunluğu sınırı.
    let rows = value.split('\n');
    if (f.itemMax) rows = rows.map((r) => (r.length > f.itemMax ? r.slice(0, f.itemMax) : r));
    if (f.max && rows.filter((r) => r.trim()).length > f.max) {
      let n = 0;
      rows = rows.filter((r) => !r.trim() || ++n <= f.max);
      toast(`En fazla ${f.max} satır girilebilir.`, 'err');
    }
    const clean = rows.join('\n');
    if (clean !== value) {
      const pos = Math.min(el.selectionStart, clean.length);
      el.value = value = clean;
      el.setSelectionRange(pos, pos);
    }
  }
  const cc = $('psForm').querySelector(`[data-count-for="${path}"]`);
  if (cc && f) {
    cc.textContent = `${String(value).length}/${f.max}`;
    cc.classList.toggle('full', String(value).length >= f.max);
  }
  if (getAt(v, path) === value) return;
  setAt(v, path, value);

  if (el.type === 'color') {
    el.closest('.ps-color')?.querySelectorAll('.ps-sw').forEach((s) => s.classList.toggle('on', s.dataset.color.toLowerCase() === value.toLowerCase()));
  }
  const counter = $('psForm').querySelector(`[data-lines-for="${path}"]`);
  if (counter) counter.textContent = `${lines(value).length} satır`;
  // Liste öğesinin başlığını canlı güncelle (yeniden çizmeden, odak kaybolmasın).
  updateItemTitle(path);
  changed();
  // Başka alanları gösterip gizleyen anahtar (ör. "Ortam fotoğrafları bölümü")
  if (f && f.rerender) renderForm();
}

async function onFile(e) {
  const input = e.target;
  const path = input.dataset.img;
  const file = input.files && input.files[0];
  input.value = '';
  if (!path || !file) return;
  if (!file.type.startsWith('image/')) { toast('Lütfen bir görsel dosyası seçin.', 'err'); return; }
  const thumb = input.closest('.ps-img')?.querySelector('.ps-img-thumb');
  if (thumb) thumb.innerHTML = '<span class="ps-spin"></span>';
  try {
    const ref = await storeImage(await shrinkImage(file, UPLOAD_MAX));
    setAt(valuesFor(currentTpl()), path, ref);
    renderForm();
    changed();
  } catch (err) {
    console.error(err);
    toast('Görsel eklenemedi.', 'err');
    renderForm();
  }
}

async function onFormClick(e) {
  const t = e.target.closest('button');
  if (!t || t.disabled) return;
  const tpl = currentTpl();
  const v = valuesFor(tpl);

  if (t.dataset.rangeStep) {
    const input = $(domId(t.dataset.rangePath));
    if (!input) return;
    const step = Number(input.step) || 1;
    const n = Math.min(Number(input.max), Math.max(Number(input.min), Number(input.value) + step * Number(t.dataset.rangeStep)));
    input.value = String(n);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return;
  }
  if (t.dataset.resetKeys) {
    const d = tpl.defaults();
    for (const k of t.dataset.resetKeys.split(',')) v[k] = d[k];
    renderForm();
    changed();
    return;
  }
  if (t.dataset.swatch) {
    setAt(v, t.dataset.swatch, t.dataset.color);
    const input = $(domId(t.dataset.swatch));
    if (input) input.value = t.dataset.color;
    t.parentElement.querySelectorAll('.ps-sw').forEach((s) => s.classList.toggle('on', s === t));
    changed();
    return;
  }
  if (t.dataset.tagAdd) {
    const input = $(domId(t.dataset.tagAdd));
    addTags(t.dataset.tagAdd, input ? input.value : '');
    return;
  }
  if (t.dataset.tagBulk) {
    const p = t.dataset.tagBulk;
    if (bulkPaths.has(p)) bulkPaths.delete(p); else bulkPaths.add(p);
    refreshTags(p, true);
    return;
  }
  if (t.dataset.chipDel !== undefined) {
    const p = t.dataset.chipsPath;
    const items = lines(getAt(v, p));
    items.splice(Number(t.dataset.chipDel), 1);
    setTags(p, items);
    return;
  }
  if (t.dataset.chipEdit !== undefined) {
    const p = t.dataset.chipsPath;
    const items = lines(getAt(v, p));
    const i = Number(t.dataset.chipEdit);
    const next = prompt('Düzenleyin (boş bırakırsanız silinir):', items[i]);
    if (next === null) return;
    const f = fieldForPath(currentTpl(), p);
    const clean = clipTag(f, next);
    if (f && f.itemMax && next.trim().length > f.itemMax) toast(`En fazla ${f.itemMax} karakter; kısaltıldı.`);
    if (clean) items[i] = clean; else items.splice(i, 1);
    setTags(p, items);
    return;
  }
  if (t.dataset.imgEdit) {
    await editImage(t.dataset.imgEdit, t);
    return;
  }
  if (t.dataset.imgClear) {
    setAt(v, t.dataset.imgClear, '');
    renderForm();
    changed();
    return;
  }
  if (t.dataset.listPath) {
    e.preventDefault(); // <summary> içindeki düğme: öğeyi aç/kapa yapmasın
    const path = t.dataset.listPath;
    const arr = getAt(v, path);
    const i = Number(t.dataset.index);
    if (t.dataset.remove !== undefined) {
      const f = findField(tpl.fields, path);
      if (!confirm(`"${f.itemTitle(arr[i], i)}" silinsin mi?`)) return;
      arr.splice(i, 1);
      shiftOpenKeys(path, i);
    } else {
      const j = i + Number(t.dataset.move);
      if (j < 0 || j >= arr.length) return;
      [arr[i], arr[j]] = [arr[j], arr[i]];
      swapOpenKeys(path, i, j);
    }
    renderForm();
    changed();
    return;
  }
  if (t.dataset.add) {
    const f = findField(tpl.fields, t.dataset.add);
    const arr = getAt(v, t.dataset.add);
    arr.push(f.newItem(arr.length));
    openKeys.add(`${t.dataset.add}.${arr.length - 1}`);
    renderForm();
    changed();
    $('psForm').querySelector(`.ps-item[data-key="${t.dataset.add}.${arr.length - 1}"] input, .ps-item[data-key="${t.dataset.add}.${arr.length - 1}"] select`)?.focus();
    return;
  }
  if (t.dataset.catalogAdd) {
    const path = t.dataset.catalogAdd;
    const f = findField(tpl.fields, path);
    const arr = getAt(v, path);
    const room = f.max ? f.max - arr.length : 99;
    const picked = await pickProducts({ multi: true, max: room, title: `${f.label} ekle` });
    if (!picked || !picked.length) return;
    // Örnek (henüz düzenlenmemiş) ürünler varsa ilk eklemede temizle.
    if (arr.length && arr.every((it) => !it.image && /^Örnek ürün/.test(it.title || ''))) arr.length = 0;
    await withBusy(t, async () => {
      for (const p of picked) arr.push(f.fromProduct(p, await catalogImage(p)));
    });
    renderForm();
    changed();
    return;
  }
  if (t.dataset.catalogImg) {
    const picked = await pickProducts({ multi: false, title: 'Görsel için ürün seçin', withImageOnly: true });
    if (!picked || !picked[0]) return;
    await withBusy(t, async () => {
      const ref = await catalogImage(picked[0]);
      if (ref) setAt(v, t.dataset.catalogImg, ref);
    });
    renderForm();
    changed();
    return;
  }
  if (t.dataset.catalogFill !== undefined && tpl.fromProduct) {
    const picked = await pickProducts({ multi: false, title: 'Ürün seçin' });
    if (!picked || !picked[0]) return;
    await withBusy(t, async () => {
      tpl.fromProduct(v, picked[0], await catalogImage(picked[0]));
    });
    renderForm();
    changed();
    toast('Ürün bilgileri dolduruldu.');
  }
}

async function catalogImage(p) {
  if (!p.image_link) return '';
  try {
    return await imageFromUrl(p.image_link);
  } catch (err) {
    console.warn(err);
    toast(`"${p.title}" görseli alınamadı.`, 'err');
    return '';
  }
}

/** Görseli kırpma/yakınlaştırma düzenleyicisinde açar; sonucu yeni görsel olarak kaydeder. */
async function editImage(path, btn) {
  const tpl = currentTpl();
  const v = valuesFor(tpl);
  const f = fieldForPath(tpl, path);
  const ref = getAt(v, path);
  if (!ref) return;
  try {
    let origId;
    let crop = null;
    if (ref.startsWith('@')) {
      const id = ref.slice(1);
      const meta = imgMeta.get(id);
      origId = meta && images.has(meta.orig) ? meta.orig : id;
      crop = meta && images.has(meta.orig) ? meta.crop : null;
    } else {
      // Varsayılan logo gibi dosya yolları: önce kendi kopyamızı oluştur.
      let newRef = '';
      await withBusy(btn, async () => { newRef = await imageFromUrl(ref); });
      origId = newRef.slice(1);
    }
    const blob = await idbGet('img:' + origId).catch(() => null);
    const alpha = blob ? /png|webp|gif/i.test(blob.type) : true;
    const aspects = typeof f?.aspects === 'function' ? f.aspects(v) : (f?.aspects || []);
    const out = await openCropper({ url: images.get(origId), alpha, aspects, crop });
    if (!out) return;
    const newRef = await storeImage(out.blob);
    const meta = { orig: origId, crop: out.crop };
    imgMeta.set(newRef.slice(1), meta);
    idbSet('meta:' + newRef.slice(1), meta).catch((err) => console.warn(err));
    setAt(v, path, newRef);
    renderForm();
    changed();
  } catch (err) {
    console.error(err);
    toast('Görsel düzenlenemedi: ' + (err.message || err), 'err');
  }
}

async function withBusy(btn, fn) {
  const html = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = '<span class="ps-spin"></span> Yükleniyor…';
  try { await fn(); } finally { btn.disabled = false; btn.innerHTML = html; }
}

function shiftOpenKeys(path, from) {
  const re = new RegExp(`^${path}\\.(\\d+)$`);
  const next = [];
  for (const k of [...openKeys]) {
    const m = k.match(re);
    if (!m) continue;
    openKeys.delete(k);
    const i = Number(m[1]);
    if (i < from) next.push(i);
    else if (i > from) next.push(i - 1);
  }
  next.forEach((i) => openKeys.add(`${path}.${i}`));
}
function swapOpenKeys(path, i, j) {
  const a = openKeys.has(`${path}.${i}`);
  const b = openKeys.has(`${path}.${j}`);
  openKeys.delete(`${path}.${i}`); openKeys.delete(`${path}.${j}`);
  if (a) openKeys.add(`${path}.${j}`);
  if (b) openKeys.add(`${path}.${i}`);
}

// ---------------------------------------------------------------------------
// Önizleme
// ---------------------------------------------------------------------------
function fitSheet(sheet) {
  const poster = sheet.firstElementChild;
  const box = sheet.parentElement;
  if (!poster || !box) return;
  const cs = getComputedStyle(box);
  const avail = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  if (avail <= 0) return;
  const scale = Math.min(box.classList.contains('ps-thumb') ? 1 : 0.62, avail / POSTER_W);
  poster.style.transform = `scale(${scale})`;
  sheet.style.width = `${POSTER_W * scale}px`;
  sheet.style.height = `${poster.offsetHeight * scale}px`;
}
function fitAll() {
  document.querySelectorAll('#posterView .ps-sheet').forEach(fitSheet);
}

const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => fitAll()) : null;

function renderPreview() {
  const tpl = currentTpl();
  if (!tpl) return;
  const v = valuesFor(tpl);
  const box = $('psPreview');
  const old = box.querySelector('.ps-poster');
  if (old && resizeObserver) resizeObserver.unobserve(old);
  box.innerHTML = `<div class="ps-sheet">${tpl.render(v, ctx)}</div>`;
  const poster = box.querySelector('.ps-poster');
  fitSheet(box.firstElementChild);
  if (resizeObserver) resizeObserver.observe(poster);
  $('psSize').textContent = tpl.sizeLabel(v);
}
const schedulePreview = debounce(renderPreview, 180);

function setTab(next) {
  tab = next;
  $('psEditor').dataset.tab = tab;
  document.querySelectorAll('#psTabs .pl-step').forEach((b) => {
    const on = b.dataset.tab === tab;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', on);
  });
  $('psToggle').innerHTML = tab === 'form'
    ? '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>Önizle'
    : '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>Düzenle';
  if (tab === 'preview') {
    window.scrollTo(0, 0);
    requestAnimationFrame(fitAll);
  }
}

// ---------------------------------------------------------------------------
// Katalogdan ürün seçme penceresi
// ---------------------------------------------------------------------------
let pick = null; // { multi, max, selected:Set, resolve, withImageOnly }

function pickProducts({ multi, max = 99, title, withImageOnly = false }) {
  if (!products.length) {
    toast('Katalogda ürün bulunamadı (ürünler henüz yüklenmemiş olabilir).', 'err');
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    pick = { multi, max, selected: new Set(), resolve, withImageOnly };
    $('psPickTitle').textContent = title;
    $('psPickSearch').value = '';
    $('psPickFoot').hidden = !multi;
    renderPickList();
    updatePickFoot();
    $('psPick').classList.add('open');
    if (matchMedia('(min-width: 861px)').matches) $('psPickSearch').focus();
  });
}

function closePick(resultList) {
  if (!pick) return;
  const { resolve } = pick;
  pick = null;
  $('psPick').classList.remove('open');
  resolve(resultList);
}

function renderPickList() {
  const q = $('psPickSearch').value.trim().toLocaleLowerCase('tr-TR');
  let list = products.filter((p) => {
    if (pick.withImageOnly && !p.image_link) return false;
    if (!q) return true;
    return `${p.title || ''} ${p.id || ''} ${p.brand || ''} ${p.product_tags_0 || ''}`.toLocaleLowerCase('tr-TR').includes(q);
  });
  list.sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), 'tr', { numeric: true }));
  const total = list.length;
  list = list.slice(0, 150);
  $('psPickList').innerHTML = list.length ? list.map((p) => `
    <button type="button" class="pl-item" data-id="${escapeHtml(p.id)}" aria-pressed="${pick.selected.has(p.id)}">
      <span class="pl-item-thumb">${p.image_link ? `<img src="${escapeHtml(p.image_link)}" alt="" loading="lazy">` : ''}</span>
      <span class="pl-item-main">
        <span class="pl-item-title">${escapeHtml(p.title || '(başlıksız)')}</span>
        <span class="pl-item-meta">${escapeHtml(p.id)}${p.price ? ' · ' + escapeHtml(p.price) : ''}</span>
      </span>
      ${pick.multi ? `<span class="pl-check" aria-hidden="true">${CHECK_SVG}</span>` : ''}
    </button>`).join('')
    + (total > list.length ? `<div class="ps-pick-more">${total - list.length} ürün daha var — aramayı daraltın.</div>` : '')
    : '<div class="empty-state">Aramaya uyan ürün yok.</div>';
}

function updatePickFoot() {
  if (!pick) return;
  const n = pick.selected.size;
  $('psPickOk').textContent = n ? `${n} ürünü ekle` : 'Ekle';
  $('psPickOk').disabled = !n;
  $('psPickInfo').textContent = pick.max < 99 ? `En fazla ${pick.max} ürün` : '';
}

function wirePicker() {
  $('psPickSearch').addEventListener('input', debounce(() => pick && renderPickList(), 150));
  $('psPickList').addEventListener('click', (e) => {
    const item = e.target.closest('.pl-item');
    if (!item || !pick) return;
    const p = products.find((x) => x.id === item.dataset.id);
    if (!p) return;
    if (!pick.multi) { closePick([p]); return; }
    if (pick.selected.has(p.id)) pick.selected.delete(p.id);
    else if (pick.selected.size >= pick.max) { toast(`En fazla ${pick.max} ürün ekleyebilirsiniz.`, 'err'); return; }
    else pick.selected.add(p.id);
    item.setAttribute('aria-pressed', pick.selected.has(p.id));
    updatePickFoot();
  });
  $('psPickOk').addEventListener('click', () => {
    if (!pick) return;
    const ids = pick.selected;
    closePick(products.filter((p) => ids.has(p.id)));
  });
  $('psPickCancel').addEventListener('click', () => closePick(null));
  $('psPickClose').addEventListener('click', () => closePick(null));
  $('psPick').addEventListener('click', (e) => { if (e.target === $('psPick')) closePick(null); });
}

// ---------------------------------------------------------------------------
// Görsel oluşturma
// ---------------------------------------------------------------------------
let h2cPromise = null;
function loadHtml2canvas() {
  if (window.html2canvas) return Promise.resolve();
  if (!h2cPromise) {
    h2cPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = H2C_URL;
      s.async = true;
      s.onload = resolve;
      s.onerror = () => { h2cPromise = null; reject(new Error('Görsel aracı yüklenemedi. İnternet bağlantınızı kontrol edin.')); };
      document.head.appendChild(s);
    });
  }
  return h2cPromise;
}

async function loadFonts() {
  if (!document.fonts || !document.fonts.load) return;
  try { await Promise.all(FONT_FACES.map((f) => document.fonts.load(f, FONT_SAMPLE))); } catch (_) { /* yedek yazı tipiyle devam */ }
}

function waitImages(root) {
  return Promise.all([...root.querySelectorAll('img')].map((img) => (img.complete
    ? (img.decode ? img.decode().catch(() => {}) : null)
    : new Promise((r) => { img.onload = r; img.onerror = r; }))));
}

function slug(s) {
  return String(s || '').replace(/ı/g, 'i').replace(/İ/g, 'I').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function openResult(state, text = '') {
  $('psModalBusy').hidden = state !== 'busy';
  $('psModalDone').hidden = state !== 'done';
  $('psBusyText').textContent = text;
  $('psModal').classList.add('open');
}
function closeResult() {
  if (exporting) return;
  $('psModal').classList.remove('open');
}

async function exportImage() {
  if (exporting) return;
  const tpl = currentTpl();
  if (!tpl) return;
  exporting = true;
  $('psExport').disabled = true;
  openResult('busy', 'Hazırlanıyor…');
  let host = null;
  try {
    await loadHtml2canvas();
    await loadFonts();
    host = document.createElement('div');
    host.className = 'ps-offscreen';
    host.setAttribute('aria-hidden', 'true');
    host.innerHTML = tpl.render(valuesFor(tpl), exportCtx);
    document.body.appendChild(host);
    const node = host.firstElementChild;
    await waitImages(node);
    $('psBusyText').textContent = 'Görsel oluşturuluyor…';
    const w = node.offsetWidth;
    const h = node.offsetHeight;
    const scale = Math.min(EXPORT_SCALE, Math.sqrt(MAX_CANVAS_AREA / (w * h)));
    const canvas = await window.html2canvas(node, {
      scale,
      useCORS: true,
      backgroundColor: '#ffffff',
      logging: false,
      ignoreElements: (el) => el !== document.body && document.body.contains(el) && !el.contains(node) && !node.contains(el),
    });
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.92));
    canvas.width = 0;
    canvas.height = 0;
    if (!blob) throw new Error('Görsel kaydedilemedi');

    const d = new Date();
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const name = `${[slug(tpl.fileBase(valuesFor(tpl))) || 'Katalog', date].join('-')}.jpg`;
    if (result) URL.revokeObjectURL(result.url);
    result = { name, file: new File([blob], name, { type: 'image/jpeg' }), url: URL.createObjectURL(blob) };

    const canShare = !!(navigator.canShare && navigator.canShare({ files: [result.file] }));
    $('psShare').hidden = !canShare;
    $('psDownload').classList.toggle('btn-primary', !canShare);
    $('psResultImg').src = result.url;
    const kb = blob.size / 1024;
    $('psDoneInfo').textContent = `${Math.round(w * scale)} × ${Math.round(h * scale)} px · ${kb > 1024 ? (kb / 1024).toFixed(1) + ' MB' : Math.round(kb) + ' KB'}`;
    openResult('done');
  } catch (err) {
    console.error(err);
    $('psModal').classList.remove('open');
    toast('Görsel oluşturulamadı: ' + (err.message || err), 'err');
  } finally {
    host?.remove();
    exporting = false;
    $('psExport').disabled = false;
  }
}

function downloadResult() {
  if (!result) return;
  const a = document.createElement('a');
  a.href = result.url;
  a.download = result.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

async function shareResult() {
  if (!result) return;
  try {
    await navigator.share({ files: [result.file], title: result.name });
  } catch (err) {
    if (err && err.name !== 'AbortError') toast('Paylaşılamadı: ' + err.message, 'err');
  }
}

// ---------------------------------------------------------------------------
// Dışa açık API (dashboard.js kullanır)
// ---------------------------------------------------------------------------
export function initPoster() {
  readyPromise = loadState();

  $('psTplGrid').addEventListener('click', (e) => {
    const card = e.target.closest('.ps-tpl-card');
    if (card) location.hash = `${ROUTE}/${card.dataset.tpl}`;
  });
  $('psBack').addEventListener('click', () => { location.hash = ROUTE; });
  $('psReset').addEventListener('click', () => {
    const tpl = currentTpl();
    if (!tpl || !confirm('Bu şablondaki tüm bilgiler örnek değerlere dönsün mü?')) return;
    values[tpl.id] = tpl.defaults();
    openKeys.clear();
    closedKeys.clear();
    renderForm();
    changed();
  });

  const form = $('psForm');
  form.addEventListener('submit', (e) => e.preventDefault());
  form.addEventListener('input', onInput);
  form.addEventListener('change', (e) => {
    if (e.target.dataset.img) onFile(e);
    else onInput(e);
  });
  form.addEventListener('click', onFormClick);
  wireChips(form);
  // Açık/kapalı bölümleri hatırla (form yeniden çizildiğinde korunur).
  form.addEventListener('toggle', (e) => {
    const d = e.target;
    if (!(d instanceof HTMLDetailsElement) || !d.dataset.key) return;
    if (d.open) { openKeys.add(d.dataset.key); closedKeys.delete(d.dataset.key); }
    else { openKeys.delete(d.dataset.key); closedKeys.add(d.dataset.key); }
  }, true);

  document.querySelectorAll('#psTabs .pl-step').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));
  $('psToggle').addEventListener('click', () => setTab(tab === 'form' ? 'preview' : 'form'));
  $('psExport').addEventListener('click', exportImage);

  $('psShare').addEventListener('click', shareResult);
  $('psDownload').addEventListener('click', downloadResult);
  $('psModalClose').addEventListener('click', closeResult);
  $('psModal').addEventListener('click', (e) => { if (e.target === $('psModal')) closeResult(); });

  wirePicker();
  if (resizeObserver) {
    resizeObserver.observe($('psPreview'));
    resizeObserver.observe($('psTplGrid'));
  } else {
    window.addEventListener('resize', debounce(fitAll, 150));
  }
}

export function setPosterProducts(items) {
  products = items;
  if (pick) renderPickList();
}

/** route: '#/katalog' veya '#/katalog/<şablon>' */
export async function showPoster(hash) {
  await readyPromise;
  const id = decodeURIComponent(hash.slice(ROUTE.length + 1));
  const tpl = getTemplate(id);
  currentId = tpl ? tpl.id : null;
  $('psPickerPane').hidden = !!tpl;
  $('psEditorPane').hidden = !tpl;
  if (!tpl) {
    renderTemplateGrid();
    return;
  }
  $('psTplName').textContent = tpl.name;
  $('psTplDesc').textContent = tpl.desc;
  openKeys.clear();
  closedKeys.clear();
  renderForm();
  setTab('form');
  renderPreview();
  requestAnimationFrame(fitAll);
}
