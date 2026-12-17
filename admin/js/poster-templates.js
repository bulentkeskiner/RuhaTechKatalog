import { escapeHtml as esc, parsePriceNumber } from './utils.js';

// ---------------------------------------------------------------------------
// Katalog görseli şablonları
//
// Her şablon:
//   id, name, desc   — seçim ekranında görünür
//   sizeLabel(v)     — "1080 × 1350" gibi kısa boyut bilgisi
//   fields           — formu tarif eden şema (poster.js bunu forma çevirir)
//   defaults()       — örnek değerler (her çağrıda yeni nesne)
//   render(v, ctx)   — 1080 px genişliğinde HTML üretir; ctx.img(değer) görsel URL'si verir
//   fileBase(v)      — indirilen dosya adının başı
//   fromProduct?     — "Katalogdan doldur" düğmesi için (isteğe bağlı)
//
// Alan tipleri: section, text, textarea, color, select, toggle, image, list, catalogFill
//
// Görsel html2canvas ile alındığı için şablon CSS'inde yalnızca onun desteklediği
// özellikler kullanılır (text-transform, object-fit, filter, line-clamp yok;
// büyük harf dönüşümü burada tr-TR ile yapılır).
// Yeni şablon eklemek: aşağıdaki TEMPLATES dizisine bir nesne + css/poster.css'e
// ".pst-<id>" stilleri.
// ---------------------------------------------------------------------------

export const POSTER_W = 1080;
const DARK = '#0b1324';
const DEFAULT_LOGO = 'img/ruhatech-logo.png';
const DEFAULT_CONTACT = 'WhatsApp +90 545 638 73 47';

const up = (s) => String(s ?? '').toLocaleUpperCase('tr-TR');
export const lines = (s) => String(s ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
const trim = (s) => String(s ?? '').trim();

function safeColor(c, fallback) {
  return /^#[0-9a-f]{6}$/i.test(String(c || '')) ? c : fallback;
}
function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgba(hex, a) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}
/** amt < 0 siyaha, amt > 0 beyaza doğru karıştırır. */
function shade(hex, amt) {
  const t = amt < 0 ? 0 : 255;
  const p = Math.abs(amt);
  return '#' + hexToRgb(hex).map((c) => Math.round(c + (t - c) * p).toString(16).padStart(2, '0')).join('');
}
function themeVars(acc) {
  return `--acc:${acc};--acc-d:${shade(acc, -0.45)};--acc-s:${rgba(acc, 0.1)};--acc-s2:${rgba(acc, 0.18)};--dark:${DARK}`;
}

function formatPrice(value, cur) {
  const n = parsePriceNumber(value);
  if (n === null || n <= 0) return null;
  return cur === '₺'
    ? n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : n.toFixed(2);
}
function priceHTML(value, cur, cls) {
  const p = formatPrice(value, cur);
  if (p === null) return '';
  return `<span class="${cls}"><span class="num">${esc(p)}</span><span class="cur">${esc(cur)}</span></span>`;
}

// ---- İkonlar (SVG, görsel olarak gömülür; html2canvas currentColor'ı taşımadığı için renk açık yazılır)
const ICON_PATHS = {
  magnet: 'M5 4h4v7a3 3 0 0 0 6 0V4h4v7a7 7 0 0 1-14 0V4Z M5 8h4 M15 8h4',
  diamond: 'M6 3h12l4 6-10 12L2 9l4-6Z M2 9h20 M12 21 8 9l4-6 4 6-4 12',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3Z M9 12l2 2 4-4',
  feather: 'M20 4c-7 0-13 4-14 13l-2 3 M6 17c6 0 11-4 12-10 M9 14h6',
  bolt: 'M13 2 4 14h7l-1 8 9-12h-7l1-8Z',
  battery: 'M3 7h15a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Z M22 11v2 M6 10v4 M10 10v4',
  plug: 'M9 2v5 M15 2v5 M6 7h12v4a6 6 0 0 1-12 0V7Z M12 17v5',
  phone: 'M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z M11 18h2',
  camera: 'M4 8h3l2-3h6l2 3h3v11H4V8Z M12 16a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  headphones: 'M4 15v-3a8 8 0 0 1 16 0v3 M4 15h3v5H4v-5Z M17 15h3v5h-3v-5Z',
  drop: 'M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11Z',
  lock: 'M6 11h12v10H6V11Z M8 11V7a4 4 0 0 1 8 0v4',
  star: 'M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9L12 3Z',
  check: 'M20 6 9 17l-5-5',
  truck: 'M3 6h11v10H3V6Z M14 9h4l3 3v4h-7 M7.5 18.5m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0 M17.5 18.5m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z M12 7v5l3 2',
  tag: 'M20.6 12.3l-7.9 7.9a2 2 0 0 1-2.8 0l-6.1-6.1a2 2 0 0 1 0-2.8L11.7 3.3 20 3l.6 9.3Z M15.5 7.5h.01',
  image: 'M4 5h16v14H4V5Z M4 16l5-5 4 4 3-3 4 4 M15.5 9.5h.01',
};
export const ICON_OPTIONS = [
  ['magnet', 'Mıknatıs'], ['diamond', 'Elmas / kristal'], ['shield', 'Kalkan / koruma'], ['feather', 'Tüy / hafif'],
  ['bolt', 'Şimşek / hızlı'], ['battery', 'Pil'], ['plug', 'Fiş / şarj'], ['phone', 'Telefon'],
  ['camera', 'Kamera'], ['headphones', 'Kulaklık'], ['drop', 'Damla / su geçirmez'], ['lock', 'Kilit / güvenli'],
  ['star', 'Yıldız / kalite'], ['check', 'Onay'], ['truck', 'Kargo'], ['clock', 'Saat / dayanıklı'], ['tag', 'Etiket / fiyat'],
];

function iconSrc(name, color, strokeWidth = 1.9) {
  const d = ICON_PATHS[name] || ICON_PATHS.check;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="96" height="96" fill="none" stroke="${color}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
function icon(name, color, cls = '', sw) {
  return `<img class="${cls}" src="${iconSrc(name, color, sw)}" alt="">`;
}
function noImage() {
  return `<span class="ps-noimg">${icon('image', '#b7c0cc', '', 1.6)}</span>`;
}

const ACCENT_PRESETS = ['#1a8fd6', '#0e7c66', '#7a3fe0', '#c2187a', '#ee6a1c', '#d93b3b', '#2f9a48', '#0b1324'];
const BRAND_PRESETS = ['#111111', '#1428a0', '#e5202e', '#ff6900', '#0090ff', '#0f9488', '#7a3fe0', '#c7000b'];

const SIZES = {
  auto: { label: 'Otomatik (içeriğe göre)', h: null },
  square: { label: 'Kare · 1080×1080', h: 1080 },
  portrait: { label: 'Dikey gönderi · 1080×1350', h: 1350 },
  story: { label: 'Hikaye · 1080×1920', h: 1920 },
};
const sizeOptions = (keys) => keys.map((k) => [k, SIZES[k].label]);
const sizeLabel = (key) => (SIZES[key]?.h ? `1080 × ${SIZES[key].h}` : '1080 × otomatik');

function logoHTML(v, img, cls) {
  const logo = img(v.logo);
  const brand = trim(v.brandName);
  if (logo) return `<span class="${cls}"><img src="${esc(logo)}" alt=""></span>`;
  return brand ? `<span class="${cls} is-text">${esc(brand)}</span>` : '';
}

const CURRENCIES = [['$', 'Dolar ($)'], ['₺', 'Türk lirası (₺)'], ['€', 'Euro (€)']];

// ===========================================================================
// 1) Model listesi — örnekteki "uyumlu modeller" düzeni
// ===========================================================================
const modelsTemplate = {
  id: 'modeller',
  name: 'Model Listesi',
  desc: 'Ürün tanıtımı + markalara göre uyumlu model listesi. Kılıf, cam, şarj aleti stok listeleri için.',
  sizeLabel: () => '1080 × otomatik',
  fileBase: (v) => [v.title1, v.title2].map(trim).filter(Boolean).join(' ') || 'Model Listesi',
  fields: [
    {
      type: 'section', title: 'Başlık & Marka', open: true, fields: [
        { key: 'logo', type: 'image', label: 'Logo', help: 'Boş bırakırsanız firma adı yazılır.' },
        { key: 'brandName', type: 'text', label: 'Firma adı', max: 30 },
        { key: 'eyebrow', type: 'text', label: 'Üst yazı (seri / malzeme)', max: 50, placeholder: 'Kristal Seri · Sert Polikarbonat' },
        { key: 'title1', type: 'text', label: 'Başlık', max: 22, placeholder: 'MagSafe' },
        { key: 'title2', type: 'text', label: 'Başlık 2. satır', max: 30, placeholder: 'Şeffaf Kılıf' },
        { key: 'desc', type: 'textarea', label: 'Açıklama', rows: 3, max: 160 },
        { key: 'accent', type: 'color', label: 'Tema rengi', presets: ACCENT_PRESETS },
      ],
    },
    {
      type: 'section', title: 'Ürün görselleri', fields: [
        { key: 'image1', type: 'image', label: 'Görsel 1', catalog: true },
        { key: 'image2', type: 'image', label: 'Görsel 2 (isteğe bağlı)', catalog: true, help: 'Arka planı şeffaf (PNG) görseller en iyi sonucu verir. Görsel yoksa başlık tam genişlikte görünür.' },
      ],
    },
    {
      type: 'section', title: 'Özellikler', fields: [
        {
          key: 'features', type: 'list', label: 'Özellik', max: 4,
          itemTitle: (f, i) => trim(f.title) || `Özellik ${i + 1}`,
          newItem: (i) => ({ icon: 'check', title: `Özellik ${i + 1}`, sub: 'Kısa açıklama' }),
          fields: [
            { key: 'icon', type: 'select', label: 'İkon', options: ICON_OPTIONS },
            { key: 'title', type: 'text', label: 'Başlık', max: 26 },
            { key: 'sub', type: 'text', label: 'Alt yazı', max: 34 },
          ],
        },
      ],
    },
    {
      type: 'section', title: 'Markalar & modeller', open: true, fields: [
        {
          key: 'groups', type: 'list', label: 'Marka', max: 9,
          itemTitle: (g, i) => `${trim(g.name) || `Marka ${i + 1}`} · ${lines(g.models).length}`,
          newItem: (i) => ({ name: `Marka ${i + 1}`, color: '#111111', logo: '', models: 'Model 1\nModel 2' }),
          fields: [
            { key: 'name', type: 'text', label: 'Marka adı', max: 24, placeholder: 'Samsung' },
            { key: 'models', type: 'tags', label: 'Modeller', max: 40, itemMax: 28, placeholder: 'Model yazıp Ekle’ye basın' },
            { key: 'color', type: 'color', label: 'Marka rengi', presets: BRAND_PRESETS },
            { key: 'logo', type: 'image', label: 'Marka logosu (isteğe bağlı)', help: 'Yüklerseniz marka adı yerine logo görünür.' },
          ],
        },
        { key: 'columns', type: 'select', label: 'Sütun sayısı', options: [['auto', 'Otomatik'], ['1', '1 sütun'], ['2', '2 sütun'], ['3', '3 sütun']] },
        { key: 'upper', type: 'toggle', label: 'Model adlarını büyük harf yaz' },
      ],
    },
    {
      type: 'section', title: 'Etiket & alt bilgi', fields: [
        { key: 'badge', type: 'text', label: 'Sağ üst etiket', max: 32, placeholder: 'Toptan Stok Listesi' },
        { key: 'showCount', type: 'toggle', label: 'Toplam model sayısını ekle' },
        { key: 'unit', type: 'text', label: 'Sayı birimi', max: 12, placeholder: 'model' },
        { key: 'footerCenter', type: 'text', label: 'Alt bilgi (orta)', max: 40, placeholder: 'site adresi veya telefon' },
        { key: 'footerRight', type: 'text', label: 'Alt bilgi (sağ)', max: 30 },
      ],
    },
  ],
  defaults: () => ({
    logo: DEFAULT_LOGO,
    brandName: 'RuhaTech',
    eyebrow: 'Kristal Seri · Sert Polikarbonat',
    title1: 'MagSafe',
    title2: 'Şeffaf Kılıf',
    desc: 'Cihazınızın orijinal tasarımını koruyan, güçlü mıknatıslı kristal şeffaf kılıf.',
    accent: '#1a8fd6',
    image1: '',
    image2: '',
    features: [
      { icon: 'magnet', title: 'MagSafe Uyumlu', sub: 'Güçlü manyetik tutuş' },
      { icon: 'diamond', title: 'Kristal Şeffaf PC', sub: 'Sert polikarbonat gövde' },
      { icon: 'shield', title: 'Kamera Koruması', sub: 'Yükseltilmiş lens çerçevesi' },
      { icon: 'feather', title: 'Ultra İnce & Hafif', sub: 'Tam uyumlu hassas kesim' },
    ],
    groups: [
      { name: 'iPhone', color: '#111111', logo: '', models: 'IP 11 PRO\nIP 12 PRO MAX\nIP 15\nIP 16 PRO MAX\nIP 17 PRO / 18 PRO\nIP 17 PRO MAX / 18 PRO MAX' },
      { name: 'SAMSUNG', color: '#1428a0', logo: '', models: 'SAM A16\nSAM A17\nSAM A26\nSAM S23 ULTRA\nSAM S24 ULTRA\nSAM S26' },
      { name: 'REDMI', color: '#e5202e', logo: '', models: 'RM 15\nRM 15C\nRM NOTE 12 PRO 4G\nRM NOTE 12 PRO 5G\nRM NOTE 13 PRO 4G\nRM NOTE 13 PRO 5G\nRM NOTE 13 PRO PLUS\nRM NOTE 14 4G\nRM NOTE 14 5G\nRM NOTE 14 PRO 4G\nRM NOTE 14 PRO 5G\nRM NOTE 14 PRO PLUS\nRM NOTE 15 5G\nRM NOTE 15 PRO\nRM NOTE 15 PRO 5G' },
      { name: 'Xiaomi · POCO', color: '#ff6900', logo: '', models: 'XIAOMİ 17\nXIAOMİ 17 PRO\nXIAOMİ 17 PRO MAX\nPOCO X8 PRO' },
    ],
    columns: 'auto',
    upper: true,
    badge: 'Toptan Stok Listesi',
    showCount: true,
    unit: 'model',
    footerCenter: DEFAULT_CONTACT,
    footerRight: 'Toptan Satış',
  }),
  render(v, { img }) {
    const acc = safeColor(v.accent, '#1a8fd6');
    const unit = trim(v.unit);
    const groups = (v.groups || []).map((g) => ({
      name: trim(g.name),
      color: safeColor(g.color, '#111111'),
      logo: img(g.logo),
      items: lines(g.models),
    })).filter((g) => g.name || g.logo || g.items.length);
    const total = groups.reduce((s, g) => s + g.items.length, 0);
    const withCount = (text) => [trim(text), v.showCount && total ? `${total} ${unit}`.trim() : ''].filter(Boolean).join(' · ');

    const pill = withCount(v.badge);
    const shots = [img(v.image1), img(v.image2)].filter(Boolean);
    const feats = (v.features || []).filter((f) => trim(f.title) || trim(f.sub));

    // Markaları sütunlara dengeli dağıt (en kısa sütuna ekle; sıra korunur).
    let nCols = v.columns === 'auto' ? 3 : Number(v.columns) || 3;
    nCols = Math.max(1, Math.min(nCols, groups.length || 1));
    const cols = Array.from({ length: nCols }, () => ({ h: 0, groups: [] }));
    for (const g of groups) {
      const col = cols.reduce((a, b) => (b.h < a.h ? b : a));
      col.groups.push(g);
      col.h += g.items.length + 3;
    }
    const model = (t) => esc(v.upper ? up(t) : t);
    const card = (g) => `
      <div class="m-card" style="--c:${g.color}">
        <div class="m-card-bar"></div>
        <div class="m-card-head">
          ${g.logo ? `<span class="m-card-logo"><img src="${esc(g.logo)}" alt=""></span>` : `<span class="m-card-name">${esc(g.name)}</span>`}
          ${g.items.length ? `<span class="m-count">${g.items.length} ${esc(unit)}</span>` : ''}
        </div>
        <div class="m-list">${g.items.map((t) => `<div class="m-li"><i></i><span>${model(t)}</span></div>`).join('')}</div>
      </div>`;

    const footLogo = img(v.logo);
    return `
    <div class="ps-poster pst-modeller cols-${nCols}" style="${themeVars(acc)}">
      <section class="m-hero${shots.length ? '' : ' no-media'}">
        <i class="m-deco"></i>
        <div class="m-top">
          ${logoHTML(v, img, 'm-logo')}
          ${pill ? `<span class="m-pill"><i></i>${esc(up(pill))}</span>` : ''}
        </div>
        <div class="m-hero-grid">
          <div class="m-hero-text">
            ${trim(v.eyebrow) ? `<div class="m-eyebrow">${esc(up(v.eyebrow))}</div>` : ''}
            ${trim(v.title1) ? `<h1 class="m-t1">${esc(v.title1)}</h1>` : ''}
            ${trim(v.title2) ? `<h2 class="m-t2">${esc(v.title2)}</h2>` : ''}
            ${trim(v.desc) ? `<p class="m-desc">${esc(v.desc)}</p>` : ''}
            ${feats.length ? `<div class="m-feats">${feats.map((f) => `
              <div class="m-feat">
                <span class="m-ic">${icon(f.icon, acc)}</span>
                <span class="m-feat-txt">${trim(f.title) ? `<b>${esc(f.title)}</b>` : ''}${trim(f.sub) ? `<span>${esc(f.sub)}</span>` : ''}</span>
              </div>`).join('')}</div>` : ''}
          </div>
          ${shots.length ? `
          <div class="m-media${shots.length > 1 ? ' two' : ''}">
            <i class="m-floor"></i>
            ${shots.map((s) => `<span class="m-shot"><img src="${esc(s)}" alt=""></span>`).join('')}
          </div>` : ''}
        </div>
      </section>
      ${groups.length ? `
      <section class="m-groups">
        <div class="m-cols">${cols.map((c) => `<div class="m-col">${c.groups.map(card).join('')}</div>`).join('')}</div>
      </section>` : ''}
      <footer class="m-foot">
        <span class="m-foot-l">${footLogo ? `<img src="${esc(footLogo)}" alt="">` : ''}${!footLogo && trim(v.brandName) ? `<b>${esc(v.brandName)}</b>` : ''}</span>
        <span class="m-foot-c">${esc(v.footerCenter || '')}</span>
        <span class="m-foot-r">${withCount(v.footerRight) ? `<i></i>${esc(up(withCount(v.footerRight)))}` : ''}</span>
      </footer>
    </div>`;
  },
};

// ===========================================================================
// 2) Tek ürün — sosyal medya / WhatsApp durum görseli
// ===========================================================================
const productTemplate = {
  id: 'urun',
  name: 'Tek Ürün',
  desc: 'Tek bir ürünü büyük görsel, özellikler ve fiyatla tanıtır. Instagram gönderisi / hikaye boyutları.',
  sizeLabel: (v) => sizeLabel(v.size),
  fileBase: (v) => trim(v.title) || 'Urun',
  fields: [
    { type: 'catalogFill', label: 'Katalogdan ürün seç ve doldur' },
    {
      type: 'section', title: 'Ürün', open: true, fields: [
        { key: 'image', type: 'image', label: 'Ürün görseli', catalog: true },
        { key: 'eyebrow', type: 'text', label: 'Kategori / üst yazı', max: 40 },
        { key: 'title', type: 'text', label: 'Ürün adı', max: 48 },
        { key: 'subtitle', type: 'text', label: 'Kısa açıklama', max: 70 },
        { key: 'features', type: 'tags', label: 'Özellikler', max: 6, itemMax: 40, placeholder: 'Özellik yazın' },
      ],
    },
    {
      type: 'section', title: 'Fiyat', open: true, fields: [
        { key: 'price', type: 'text', label: 'Fiyat', max: 14, placeholder: 'Boş bırakılırsa gösterilmez', inputmode: 'decimal' },
        { key: 'currency', type: 'select', label: 'Para birimi', options: CURRENCIES },
        { key: 'priceNote', type: 'text', label: 'Fiyat notu', max: 32, placeholder: 'Toptan adet fiyatı' },
        { key: 'code', type: 'text', label: 'Ürün kodu', max: 24 },
      ],
    },
    {
      type: 'section', title: 'Görünüm & iletişim', fields: [
        { key: 'size', type: 'select', label: 'Boyut', options: sizeOptions(['portrait', 'square', 'story']) },
        { key: 'accent', type: 'color', label: 'Tema rengi', presets: ACCENT_PRESETS },
        { key: 'badge', type: 'text', label: 'Sağ üst etiket', max: 20, placeholder: 'Yeni Ürün' },
        { key: 'logo', type: 'image', label: 'Logo' },
        { key: 'brandName', type: 'text', label: 'Firma adı', max: 30 },
        { key: 'contact', type: 'text', label: 'İletişim', max: 40 },
      ],
    },
  ],
  defaults: () => ({
    image: '',
    eyebrow: 'Hızlı Şarj',
    title: 'GaN 65W Şarj Adaptörü',
    subtitle: 'USB-C PD + QC 4.0 · Çift çıkış',
    features: '65W hızlı şarj\nÇift USB-C + USB-A\nAşırı ısınma koruması\nKompakt GaN teknolojisi',
    price: '12.50',
    currency: '$',
    priceNote: 'Toptan adet fiyatı',
    code: 'RT-065',
    size: 'portrait',
    accent: '#7a3fe0',
    badge: 'Yeni Ürün',
    logo: DEFAULT_LOGO,
    brandName: 'RuhaTech',
    contact: DEFAULT_CONTACT,
  }),
  fromProduct(v, p, imageRef) {
    v.title = trim(p.title) || v.title;
    v.code = trim(p.id);
    const n = parsePriceNumber(p.price);
    v.price = n && n > 0 ? n.toFixed(2) : '';
    v.eyebrow = trim(p.product_tags_0) || v.eyebrow;
    const desc = trim(p.description);
    v.subtitle = desc && desc.length <= 70 ? desc : (trim(p.brand) && trim(p.brand) !== trim(v.brandName) ? trim(p.brand) : '');
    v.features = ''; // önceki ürünün özellikleri yeni ürüne taşınmasın
    if (imageRef) v.image = imageRef;
  },
  render(v, { img }) {
    const acc = safeColor(v.accent, '#7a3fe0');
    const size = SIZES[v.size]?.h ? v.size : 'portrait';
    const h = SIZES[size].h;
    const shot = img(v.image);
    const feats = lines(v.features).slice(0, 6);
    const title = trim(v.title);
    const titleCls = title.length > 34 ? ' long' : title.length > 20 ? ' mid' : '';
    const price = priceHTML(v.price, v.currency || '$', 'u-price');
    const meta = [trim(v.code) ? `<span class="u-code">${esc(up(v.code))}</span>` : '', trim(v.priceNote) ? `<span class="u-note">${esc(v.priceNote)}</span>` : ''].join('');
    return `
    <div class="ps-poster pst-urun sz-${size}" style="height:${h}px;${themeVars(acc)}">
      <i class="u-deco"></i>
      <div class="u-top">
        ${logoHTML(v, img, 'u-logo')}
        ${trim(v.badge) ? `<span class="u-badge">${esc(up(v.badge))}</span>` : ''}
      </div>
      <div class="u-head">
        ${trim(v.eyebrow) ? `<div class="u-eyebrow">${esc(up(v.eyebrow))}</div>` : ''}
        ${title ? `<h1 class="u-title${titleCls}">${esc(title)}</h1>` : ''}
        ${trim(v.subtitle) ? `<p class="u-sub">${esc(v.subtitle)}</p>` : ''}
      </div>
      <div class="u-media">
        <i class="u-glow"></i>
        <span class="u-shot">${shot ? `<img src="${esc(shot)}" alt="">` : noImage()}</span>
      </div>
      ${feats.length ? `<div class="u-feats">${feats.map((f) => `
        <div class="u-feat"><span class="u-ck">${icon('check', '#ffffff', '', 3)}</span><span>${esc(f)}</span></div>`).join('')}</div>` : ''}
      <div class="u-bottom">
        <div class="u-bottom-l">
          ${meta ? `<div class="u-meta">${meta}</div>` : ''}
          ${trim(v.contact) ? `<div class="u-contact">${esc(v.contact)}</div>` : ''}
        </div>
        ${price}
      </div>
    </div>`;
  },
};

// ===========================================================================
// 3) Ürün vitrini — katalogdan seçilen ürünlerin ızgarası
// ===========================================================================
const showcaseTemplate = {
  id: 'vitrin',
  name: 'Ürün Vitrini',
  desc: 'Katalogdan seçtiğiniz ürünleri görsel ve fiyatlarıyla ızgara halinde gösterir. Kampanya / yeni gelenler.',
  sizeLabel: (v) => sizeLabel(v.size),
  fileBase: (v) => trim(v.title) || 'Urun Vitrini',
  fields: [
    {
      type: 'section', title: 'Başlık', open: true, fields: [
        { key: 'title', type: 'text', label: 'Başlık', max: 32 },
        { key: 'subtitle', type: 'text', label: 'Alt başlık', max: 60 },
        { key: 'badge', type: 'text', label: 'Etiket', max: 20, placeholder: 'Kampanya' },
        { key: 'accent', type: 'color', label: 'Tema rengi', presets: ACCENT_PRESETS },
      ],
    },
    {
      type: 'section', title: 'Ürünler', open: true, fields: [
        {
          key: 'items', type: 'list', label: 'Ürün', max: 12, catalog: true,
          itemTitle: (it, i) => trim(it.title) || `Ürün ${i + 1}`,
          newItem: (i) => ({ image: '', title: `Ürün ${i + 1}`, code: `KOD-${String(i + 1).padStart(2, '0')}`, price: '9.90' }),
          fromProduct: (p, imageRef) => {
            const n = parsePriceNumber(p.price);
            return { image: imageRef || '', title: trim(p.title), code: trim(p.id), price: n && n > 0 ? n.toFixed(2) : '' };
          },
          fields: [
            { key: 'image', type: 'image', label: 'Görsel', catalog: true },
            { key: 'title', type: 'text', label: 'Ürün adı', max: 60 },
            { key: 'code', type: 'text', label: 'Kod', max: 24 },
            { key: 'price', type: 'text', label: 'Fiyat', max: 14, inputmode: 'decimal' },
          ],
        },
        { key: 'columns', type: 'select', label: 'Sütun', options: [['2', '2 sütun'], ['3', '3 sütun'], ['4', '4 sütun']] },
        { key: 'currency', type: 'select', label: 'Para birimi', options: CURRENCIES },
        { key: 'showPrice', type: 'toggle', label: 'Fiyatları göster' },
        { key: 'showCode', type: 'toggle', label: 'Ürün kodlarını göster' },
      ],
    },
    {
      type: 'section', title: 'Görünüm & iletişim', fields: [
        { key: 'size', type: 'select', label: 'Boyut', options: sizeOptions(['auto', 'square', 'portrait', 'story']), help: 'Sabit boyutta sığmayan ürünler kesilir; "Otomatik" tüm ürünleri gösterir.' },
        { key: 'logo', type: 'image', label: 'Logo' },
        { key: 'brandName', type: 'text', label: 'Firma adı', max: 30 },
        { key: 'contact', type: 'text', label: 'İletişim (alt bilgi)', max: 40 },
      ],
    },
  ],
  defaults: () => ({
    title: 'Haftanın Ürünleri',
    subtitle: 'Toptan fiyatlar · Stoklarla sınırlı',
    badge: 'Kampanya',
    accent: '#ee6a1c',
    items: [1, 2, 3, 4, 5, 6].map((n) => ({ image: '', title: `Örnek ürün ${n}`, code: `KOD-0${n}`, price: (n * 3.25).toFixed(2) })),
    columns: '3',
    currency: '$',
    showPrice: true,
    showCode: true,
    size: 'auto',
    logo: DEFAULT_LOGO,
    brandName: 'RuhaTech',
    contact: DEFAULT_CONTACT,
  }),
  render(v, { img }) {
    const acc = safeColor(v.accent, '#ee6a1c');
    const size = SIZES[v.size] ? v.size : 'auto';
    const h = SIZES[size].h;
    const cols = [2, 3, 4].includes(Number(v.columns)) ? Number(v.columns) : 3;
    const items = (v.items || []).filter((it) => trim(it.title) || it.image || trim(it.price));
    const cur = v.currency || '$';
    const cards = items.map((it) => {
      const src = img(it.image);
      const price = v.showPrice ? priceHTML(it.price, cur, 'v-price') : '';
      return `
      <div class="v-card">
        <div class="v-img">${src ? `<img src="${esc(src)}" alt="">` : noImage()}</div>
        ${v.showCode && trim(it.code) ? `<span class="v-code">${esc(up(it.code))}</span>` : ''}
        <div class="v-info">
          <div class="v-name">${esc(it.title || '')}</div>
          ${price}
        </div>
      </div>`;
    }).join('');
    const footLogo = img(v.logo);
    return `
    <div class="ps-poster pst-vitrin c${cols}${h ? ' fixed' : ''}" style="${h ? `height:${h}px;` : ''}${themeVars(acc)}">
      <header class="v-head">
        <i class="v-deco1"></i><i class="v-deco2"></i>
        <div class="v-head-top">
          ${logoHTML(v, img, 'v-logo')}
          ${trim(v.badge) ? `<span class="v-badge">${esc(up(v.badge))}</span>` : ''}
        </div>
        ${trim(v.title) ? `<h1 class="v-title">${esc(v.title)}</h1>` : ''}
        ${trim(v.subtitle) ? `<p class="v-sub">${esc(v.subtitle)}</p>` : ''}
      </header>
      <div class="v-grid">${cards || '<div class="v-empty">Ürün eklemek için formda "Katalogdan ekle"ye dokunun.</div>'}</div>
      <footer class="v-foot">
        <span class="v-foot-l">${footLogo ? `<img src="${esc(footLogo)}" alt="">` : ''}${trim(v.brandName) ? `<b>${esc(up(v.brandName))}</b>` : ''}</span>
        ${trim(v.contact) ? `<span class="v-foot-r"><i></i>${esc(v.contact)}</span>` : ''}
      </footer>
    </div>`;
  },
};

// ===========================================================================
// 4) Renk seçenekleri — ürün kodu başlığı, uyumlu modeller, ortam fotoğrafları
//    ve alt sırada renk varyantları
// ===========================================================================
const SOCIAL = {
  whatsapp: {
    bg: '#25d366',
    svg: '<path d="M12 3.2a8.8 8.8 0 0 0-7.6 13.2L3.2 20.8l4.5-1.2A8.8 8.8 0 1 0 12 3.2Z" fill="none" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/><path d="M9.1 7.9c.3-.2.7-.2.9.1l.9 1.6c.1.3.1.6-.1.8l-.6.6c.6 1.3 1.6 2.3 2.9 2.9l.6-.6c.2-.2.5-.3.8-.1l1.6.9c.3.2.4.6.1.9-.6.9-1.5 1.3-2.5 1-2.9-.8-5.1-3-5.9-5.9-.3-1 .1-1.9 1-2.5Z" fill="#fff"/>',
  },
  instagram: {
    bg: 'linear-gradient(45deg, #f9b233 0%, #ee2a7b 50%, #6228d7 100%)',
    svg: '<rect x="4" y="4" width="16" height="16" rx="5" fill="none" stroke="#fff" stroke-width="1.9"/><circle cx="12" cy="12" r="3.8" fill="none" stroke="#fff" stroke-width="1.9"/><circle cx="16.9" cy="7.1" r="1.1" fill="#fff"/>',
  },
  facebook: {
    bg: '#1877f2',
    svg: '<path d="M13.4 21v-7.2h2.4l.4-2.9h-2.8V9.1c0-.8.3-1.4 1.4-1.4h1.5V5.1c-.3 0-1.2-.1-2.2-.1-2.2 0-3.6 1.3-3.6 3.7v2.2H8v2.9h2.5V21h2.9Z" fill="#fff"/>',
  },
};
function socialIcon(key) {
  const s = SOCIAL[key];
  const src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="96" height="96">${s.svg}</svg>`);
  return `<span class="r-soc" style="background:${s.bg}"><img src="${src}" alt=""></span>`;
}

// ---- Yerleşim ---------------------------------------------------------------
// Marka kutuları bir satırda en fazla 4 tane (kutu genişliği büyütülürse daha
// az); fazlası alt satıra iner. Kutu genişliği/yüksekliği, yazı boyutları ve
// satır aralığı formdan elle ayarlanır. Son satırda yer kalırsa ortam
// fotoğrafları o satırın sağına sığdığı kadar yerleşir, kalmazsa en alta iner.
// Sığmayan yazılar (model, marka, renk adı, başlık, alt bant) "…" ile kısalır;
// sabit kutu yüksekliğine sığmayan modeller de son satırda "…" olarak görünür.
const R = {
  inner: 1044,      // 1080 - 2×18 kenar boşluğu
  gap: 16,
  maxPerRow: 4,
  photoMin: 230,    // sağda fotoğraf için gereken en az genişlik
  pairMin: 500,     // iki fotoğraf yan yana için en az genişlik
  rowMin: 440,      // fotoğraflı satırın en az yüksekliği
};
const MODEL_LIMIT = 20;
const MODEL_CHARS = 28;
// Elle ayar alanlarının sınırları ve varsayılanları
const BOX = {
  w: { min: 180, max: 520, step: 4, def: 248 },
  h: { min: 190, max: 1300, step: 10, def: 190 },   // en küçük değer = otomatik (modellere göre)
  modelFs: { min: 14, max: 36, step: 1, def: 24 },
  brandFs: { min: 16, max: 40, step: 1, def: 28 },
  line: { min: 100, max: 180, step: 5, def: 130 }, // satır aralığı, % olarak
};
const num = (v, k) => {
  const b = BOX[k];
  const n = Number(v);
  return Number.isFinite(n) && v !== '' && v !== null ? Math.min(b.max, Math.max(b.min, n)) : b.def;
};

// ---- Yazı ölçümü + "…" ile kısaltma (html2canvas text-overflow çizmez) -------
let measureCtx = null;
function textWidth(t, fs, weight, ls = 0) {
  if (typeof document === 'undefined') return t.length * fs * 0.6 + ls * t.length;
  if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
  measureCtx.font = `${weight} ${fs}px "Plus Jakarta Sans", Arial, sans-serif`;
  return measureCtx.measureText(t).width * 1.03 + ls * t.length;
}
function fitText(text, fs, maxW, weight = 700, ls = 0) {
  const t = String(text || '');
  if (!t || textWidth(t, fs, weight, ls) <= maxW) return t;
  let s = t;
  while (s.length > 1 && textWidth(s + '…', fs, weight, ls) > maxW) s = s.slice(0, -1);
  return s.trimEnd() + '…';
}

function renkLayout(v, withPlaceholder = false) {
  const boxW = num(v.boxW, 'w');
  const rawH = num(v.boxH, 'h');
  const boxH = rawH <= BOX.h.min ? 0 : rawH;
  const fs = num(v.modelFs, 'modelFs');
  const brandFs = num(v.brandFs, 'brandFs');
  const line = Math.round(fs * num(v.lineH, 'line') / 100);
  const tagH = Math.round(brandFs * 1.25) + 19;          // etiket yüksekliği (kenarlık + iç boşluk)
  const chrome = (tagH - 24) + 16 + 20 + 4;              // etiketin kutuya taşan kısmı + liste boşlukları + kenarlık
  const perRow = Math.max(1, Math.min(R.maxPerRow, Math.floor((R.inner + R.gap) / (boxW + R.gap))));
  // Sabit yükseklikte kutuya sığan model satırı; fazlası "…" ile gösterilir.
  const fitRows = boxH ? Math.max(1, Math.floor((boxH - chrome) / line)) : MODEL_LIMIT;
  const cards = (v.brands || []).map((b) => {
    const all = lines(b.models).slice(0, MODEL_LIMIT);
    const cut = all.length > fitRows;
    return { name: trim(b.name), models: cut ? all.slice(0, fitRows - 1) : all, more: cut };
  });
  const rows = [];
  for (let i = 0; i < cards.length; i += perRow) rows.push(cards.slice(i, i + perRow));
  const on = v.showPhotos !== false;
  const photoCount = on ? [v.photo1, v.photo2].filter(Boolean).length : 0;
  const slots = photoCount || (on && withPlaceholder ? 1 : 0);
  const last = rows[rows.length - 1] || [];
  const photoW = R.inner - last.length * (boxW + R.gap);
  const side = slots > 0 && last.length > 0 && photoW >= R.photoMin;
  const cardH = (c) => (boxH || chrome + Math.max(1, c.models.length + (c.more ? 1 : 0)) * line) + 18;
  const sideH = Math.max(R.rowMin, ...last.map(cardH));
  let box;
  if (side) {
    const pair = slots === 2 && photoW >= R.pairMin;
    const stack = slots === 2 && !pair;
    box = { pair, stack, w: pair ? (photoW - R.gap) / 2 : photoW, h: stack ? (sideH - R.gap) / 2 : sideH };
  } else {
    box = { pair: slots === 2, stack: false, w: slots === 2 ? (R.inner - R.gap) / 2 : R.inner, h: R.rowMin };
  }
  return { boxW, boxH, fs, brandFs, line, rows, photoCount, side, photoW, sideH, box };
}

// Kırpma düzenleyicisinde ilk seçenek: fotoğraf kutusunun o anki en/boy oranı.
const PHOTO_ASPECTS = (v) => {
  const { box } = renkLayout({ ...v, showPhotos: true }, true);
  const r = (box.w / box.h).toFixed(3);
  return [[r, `Kutuya uygun (${Math.round(box.w)}×${Math.round(box.h)})`]];
};

function isBlankRenk(v) {
  return !trim(v.code) && !trim(v.title) && !(v.variants || []).length
    && (v.brands || []).every((b) => !lines(b.models).length);
}

const showPhotosOn = (v) => v.showPhotos !== false;

const variantsTemplate = {
  id: 'renkler',
  name: 'Renk Seçenekleri',
  desc: 'Ürün kodu başlığı, markalara göre uyumlu modeller, ortam fotoğrafları ve renk varyantları. Kılıf / kapak tanıtımı için.',
  sizeLabel: () => '1080 × otomatik',
  fileBase: (v) => [v.code, v.title].map(trim).filter(Boolean).join(' ') || 'Renk Secenekleri',
  migrate(v) {
    // Eski kayıt (tek marka: modelTitle + models) → marka listesi
    if ('models' in v || 'modelTitle' in v) {
      if (trim(v.modelTitle) || lines(v.models).length) v.brands = [{ name: trim(v.modelTitle), models: v.models || '' }];
      delete v.models;
      delete v.modelTitle;
    }
    if (!Array.isArray(v.brands)) v.brands = [];
    // Önceki sürümde boş gelen şablon hiç doldurulmadıysa örnek değerlerle aç.
    if (isBlankRenk(v)) {
      const d = this.defaults();
      for (const k of ['code', 'title', 'brands', 'variants']) v[k] = d[k];
    }
    // "Model yazı boyutu" seçimi → elle ayarlanan piksel değeri
    if ('modelSize' in v) {
      v.modelFs = { l: 27, m: 24, s: 21, xs: 18 }[v.modelSize] || BOX.modelFs.def;
      delete v.modelSize;
    }
    // Sınırlar sonradan geldi: fazlası kartta görünmeyeceği için formda da kırpılır.
    v.brands = v.brands.slice(0, 8);
    for (const b of v.brands) b.models = lines(b.models).slice(0, MODEL_LIMIT).join('\n');
  },
  fields: [
    {
      type: 'section', title: 'Başlık', open: true, fields: [
        { key: 'code', type: 'text', label: 'Ürün kodu', max: 12, placeholder: 'RZ012' },
        { key: 'title', type: 'text', label: 'Ürün adı', max: 36, placeholder: 'AG Diamond MagSafe Kapak' },
        { key: 'accent', type: 'color', label: 'Tema rengi', presets: ['#f5c518', ...ACCENT_PRESETS] },
        { key: 'logo', type: 'image', label: 'Logo', help: 'Sol üstte ve alt bantta kullanılır.' },
        { key: 'brandName', type: 'text', label: 'Firma adı', max: 24, help: 'Logo yoksa sol üstte yazılır; alt bantta numaranın sağında görünür.' },
      ],
    },
    {
      type: 'section', title: 'Markalar & modeller', open: true, fields: [
        {
          key: 'brands', type: 'list', label: 'Marka', max: 8,
          itemTitle: (b, i) => `${trim(b.name) || `Marka ${i + 1}`} · ${lines(b.models).length} model`,
          newItem: (i) => ({ name: `Marka ${i + 1}`, models: 'Model 1\nModel 2\nModel 3' }),
          fields: [
            { key: 'name', type: 'text', label: 'Marka adı', max: 16, placeholder: 'iPhone, Samsung, Redmi…' },
            { key: 'models', type: 'tags', label: 'Modeller', max: MODEL_LIMIT, itemMax: MODEL_CHARS, placeholder: 'Model yazıp Ekle’ye basın' },
          ],
        },
      ],
    },
    {
      type: 'section', title: 'Model kutuları (elle ayar)', open: true, fields: [
        { key: 'boxW', type: 'range', label: 'Kutu genişliği', ...BOX.w, unit: 'px', help: 'Bir satıra en fazla 4 kutu sığar; genişletince satırdaki kutu sayısı azalır.' },
        { key: 'boxH', type: 'range', label: 'Kutu yüksekliği', ...BOX.h, unit: 'px', autoLabel: 'Otomatik', help: 'Otomatik: modellere göre uzar. Sabit yükseklikte sığmayan modeller "…" ile gösterilir.' },
        { key: 'modelFs', type: 'range', label: 'Model yazı boyutu', ...BOX.modelFs, unit: 'px' },
        { key: 'lineH', type: 'range', label: 'Satır aralığı', ...BOX.line, unit: '%' },
        { key: 'brandFs', type: 'range', label: 'Marka yazı boyutu', ...BOX.brandFs, unit: 'px' },
        { type: 'resetKeys', label: 'Kutu ayarlarını sıfırla', keys: ['boxW', 'boxH', 'modelFs', 'lineH', 'brandFs'] },
      ],
    },
    {
      type: 'section', title: 'Ortam fotoğrafları', open: true, fields: [
        { key: 'showPhotos', type: 'toggle', label: 'Ortam fotoğrafları bölümü', rerender: true },
        { key: 'photo1', type: 'image', label: 'Fotoğraf 1', catalog: true, aspects: PHOTO_ASPECTS, when: showPhotosOn },
        { key: 'photo2', type: 'image', label: 'Fotoğraf 2 (isteğe bağlı)', catalog: true, aspects: PHOTO_ASPECTS, when: showPhotosOn, help: 'Son satırdaki kutuların sağında yer varsa fotoğraflar oraya sığdığı kadar yerleşir; yer yoksa en alta iner. "Düzenle" ile görünecek alanı seçin.' },
      ],
    },
    {
      type: 'section', title: 'Renk varyantları', open: true, fields: [
        {
          key: 'variants', type: 'list', label: 'Renk', max: 8, catalog: true,
          itemTitle: (it, i) => trim(it.label) || `Renk ${i + 1}`,
          newItem: (i) => ({ image: '', label: `Renk ${i + 1}` }),
          fromProduct: (p, imageRef) => ({ image: imageRef || '', label: trim(p.color) }),
          fields: [
            { key: 'image', type: 'image', label: 'Görsel', catalog: true, help: 'Arka planı şeffaf / beyaz ürün görseli en iyi sonucu verir.' },
            { key: 'label', type: 'text', label: 'Renk adı', max: 14, placeholder: 'Siyah' },
          ],
        },
      ],
    },
    {
      type: 'section', title: 'Sosyal medya & alt bant', fields: [
        { key: 'showWhatsapp', type: 'toggle', label: 'WhatsApp ikonu' },
        { key: 'showInstagram', type: 'toggle', label: 'Instagram ikonu' },
        { key: 'showFacebook', type: 'toggle', label: 'Facebook ikonu' },
        { key: 'footer', type: 'text', label: 'Alt bant yazısı', max: 48, placeholder: 'WhatsApp +90 ...' },
        { key: 'footerBrand', type: 'toggle', label: 'Alt bantta logo (solda) ve firma adı (sağda)' },
      ],
    },
  ],
  defaults: () => ({
    code: 'RZ012',
    title: 'AG Diamond MagSafe Kapak',
    accent: '#f5c518',
    logo: DEFAULT_LOGO,
    brandName: 'RuhaTech',
    brands: [{ name: 'iPhone', models: '14 Pro Max\n15\n15 Pro\n15 Pro Max\n16\n16 Pro\n16 Pro Max\n17\n17 Pro\n17 Pro Max' }],
    boxW: BOX.w.def,
    boxH: BOX.h.def,
    modelFs: BOX.modelFs.def,
    lineH: BOX.line.def,
    brandFs: BOX.brandFs.def,
    showPhotos: true,
    photo1: '',
    photo2: '',
    variants: ['Siyah', 'Gümüş', 'Altın', 'Turuncu', 'Titanyum', 'Lacivert', 'Kırmızı'].map((label) => ({ image: '', label })),
    showWhatsapp: true,
    showInstagram: true,
    showFacebook: true,
    footer: DEFAULT_CONTACT,
    footerBrand: true,
  }),
  render(v, { img, preview }) {
    const acc = safeColor(v.accent, '#f5c518');
    const L = renkLayout(v, preview);
    const photos = v.showPhotos === false ? [] : [img(v.photo1), img(v.photo2)].filter(Boolean);
    const variants = (v.variants || []).filter((it) => it.image || trim(it.label)).slice(0, 8);
    const anyLabel = variants.some((it) => trim(it.label));
    const socials = ['whatsapp', 'instagram', 'facebook'].filter((k) => v['show' + k[0].toUpperCase() + k.slice(1)]);
    const logo = img(v.logo);
    const head = up([trim(v.code), trim(v.title)].filter(Boolean).join(' '));
    // Uzun başlık şeride sığsın: önce yazı 40 → 22 px küçülür, yine sığmazsa "…".
    // Şerit 896 px: 34 sol boşluk, sosyal ikonlar (58 + 10 aralık + 36 kenar) ve 16 aralık.
    const socialsW = socials.length ? socials.length * 58 + (socials.length - 1) * 10 + 36 + 16 : 0;
    const titleMax = 896 - 34 - socialsW - 6;
    let titleFs = 40;
    while (titleFs > 22 && textWidth(head, titleFs, 800, -0.5) > titleMax) titleFs -= 1;
    // Boş alanlar yalnızca önizlemede soluk ipucuyla gösterilir; indirilen görsele girmez.
    const ph = (text) => (preview ? `<span class="ps-ph">${esc(text)}</span>` : '');

    const modelW = L.boxW - 32;                 // 2×14 iç boşluk + 2×2 kenarlık
    const tagW = L.boxW * 0.92 - 44;           // etiketin iç boşluğu + kenarlığı
    const card = (c) => `
      <div class="r-models" style="flex:0 0 ${L.boxW}px;width:${L.boxW}px${L.boxH ? `;height:${L.boxH}px;min-height:0` : ''}">
        <span class="r-models-tag" style="font-size:${L.brandFs}px">${c.name ? esc(fitText(c.name, L.brandFs, tagW, 800)) : ph('Marka adı')}</span>
        <div class="r-models-list" style="font-size:${L.fs}px;line-height:${L.line}px">
          ${c.models.length ? c.models.map((m) => `<div>${esc(fitText(m, L.fs, modelW, 700))}</div>`).join('') : (c.more ? '' : ph('Model ekleyin'))}
          ${c.more ? '<div class="r-more">…</div>' : ''}
        </div>
      </div>`;
    const photoBox = (p) => `<div class="r-photo" style="background-image:url('${esc(p)}')"></div>`;
    const photoHTML = photos.length ? photos.map(photoBox).join('')
      : (preview && v.showPhotos !== false ? `<div class="r-photo r-photo-empty">${noImage()}<span class="ps-ph">Ortam fotoğrafı</span></div>` : '');

    const rowsHTML = L.rows.map((row, ri) => {
      const sideRow = L.side && ri === L.rows.length - 1;
      return `<section class="r-main${sideRow ? '' : ' center'}">
        <div class="r-brands-area">${row.map(card).join('')}</div>
        ${sideRow ? `<div class="r-photo-area${L.box.stack ? ' stack' : ''}" style="width:${L.photoW}px;min-height:${L.sideH}px">${photoHTML}</div>` : ''}
      </section>`;
    }).join('');

    const varW = variants.length ? (R.inner - (variants.length > 6 ? 10 : 14) * (variants.length - 1)) / Math.max(variants.length, 3) : 0;
    // Alt bant: numara ortada; solda logo, sağda firma adı (isteğe bağlı).
    const footBrand = v.footerBrand !== false;
    const footName = trim(v.brandName);
    const footText = trim(v.footer);
    const sideW = footBrand ? 240 : 0;
    const footHTML = footBrand && (logo || footName || footText) ? `
      <footer class="r-foot brand">
        <span class="r-foot-l">${logo ? `<img src="${esc(logo)}" alt="">` : ''}</span>
        <span class="r-foot-c">${footText ? esc(fitText(footText, 20, 1044 - 2 * sideW, 800, 1)) : ''}</span>
        <span class="r-foot-r">${footName ? esc(fitText(up(footName), 22, sideW - 10, 800, 1)) : ''}</span>
      </footer>`
      : `<footer class="r-foot">${footText ? esc(fitText(footText, 20, 1020, 800, 1)) : ''}</footer>`;

    return `
    <div class="ps-poster pst-renkler" style="${themeVars(acc)}">
      <header class="r-head">
        <span class="r-logo">${logo ? `<img src="${esc(logo)}" alt="">` : `<b>${esc(fitText(up(v.brandName || ''), 24, 136, 800, 1))}</b>`}</span>
        <div class="r-bar">
          <h1 class="r-title" style="font-size:${titleFs}px">${head ? esc(fitText(head, titleFs, titleMax, 800, -0.5)) : ph('ÜRÜN KODU VE ADI')}</h1>
          ${socials.length ? `<span class="r-socials">${socials.map(socialIcon).join('')}</span>` : ''}
        </div>
      </header>
      ${rowsHTML}
      ${!L.side && photoHTML ? `<section class="r-photos">${photoHTML}</section>` : ''}
      ${variants.length ? `
      <section class="r-variants n${variants.length}">
        ${variants.map((it) => {
          const src = img(it.image);
          return `<div class="r-var">
            <div class="r-var-img">${src ? `<img src="${esc(src)}" alt="">` : noImage()}</div>
            <i class="r-var-floor"></i>
            ${anyLabel ? `<span class="r-var-label">${esc(fitText(up(it.label || ''), 18, varW - 6, 800, 1.5))}</span>` : ''}
          </div>`;
        }).join('')}
      </section>` : ''}
      ${footHTML}
    </div>`;
  },
};

export const TEMPLATES = [modelsTemplate, variantsTemplate, productTemplate, showcaseTemplate];
export function getTemplate(id) { return TEMPLATES.find((t) => t.id === id) || null; }
