/* ============================================================
   HR Star Gift — ui.js
   ฟังก์ชันกลางของหน้าจอ: ไอคอน, ลูกบอลดาว, Toast, Modal, รูปแบบวันที่
   ============================================================ */

/* ---------------------- Escape / Format ---------------------- */
export function esc(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function formatNumber(n) {
  const num = Number(n) || 0;
  return new Intl.NumberFormat('th-TH').format(num);
}

const TH_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

export function formatDate(iso, opts = {}) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const { withTime = true, short = false } = opts;
  const day = d.getDate();
  const month = TH_MONTHS[d.getMonth()];
  const year = d.getFullYear() + 543;
  const base = short ? `${day} ${month}` : `${day} ${month} ${year}`;
  if (!withTime) return base;
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${base} ${hh}:${mm}`;
}

export function timeOnly(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function relativeTime(iso) {
  if (!iso) return '';
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'เมื่อสักครู่';
  if (min < 60) return `${min} นาทีที่แล้ว`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} ชั่วโมงที่แล้ว`;
  return formatDate(iso, { withTime: false });
}

export const STATUS_LABEL = {
  DRAFT: 'ฉบับร่าง',
  READY: 'พร้อมเริ่ม',
  ACTIVE: 'กำลังเปิด',
  PAUSED: 'หยุดชั่วคราว',
  PRIZES_EXHAUSTED: 'รางวัลหมด',
  COMPLETED: 'สิ้นสุดแล้ว'
};

export function statusPill(status) {
  const cls = String(status || 'DRAFT').toLowerCase().replace('prizes_exhausted', 'exhausted');
  return `<span class="pill pill--${cls}">${esc(STATUS_LABEL[status] || status || '—')}</span>`;
}

export function maskEmail(email) {
  if (!email) return '—';
  const [name, domain] = String(email).split('@');
  if (!domain) return email;
  const shown = name.length <= 2 ? name[0] + '*' : name.slice(0, 2) + '***';
  return `${shown}@${domain}`;
}

/* ---------------------- Icons (stroke, 24x24) ---------------------- */
const ICONS = {
  google: '<path d="M21.6 12.23c0-.68-.06-1.33-.17-1.96H12v3.7h5.38a4.6 4.6 0 0 1-2 3.02v2.5h3.24c1.9-1.75 2.98-4.33 2.98-7.26Z" fill="#4285F4" stroke="none"/><path d="M12 22c2.7 0 4.96-.9 6.62-2.43l-3.24-2.5c-.9.6-2.05.95-3.38.95-2.6 0-4.8-1.75-5.59-4.1H3.06v2.58A10 10 0 0 0 12 22Z" fill="#34A853" stroke="none"/><path d="M6.41 13.92A6.01 6.01 0 0 1 6.1 12c0-.67.11-1.32.31-1.92V7.5H3.06A10 10 0 0 0 2 12c0 1.6.38 3.12 1.06 4.5l3.35-2.58Z" fill="#FBBC05" stroke="none"/><path d="M12 5.98c1.47 0 2.79.5 3.83 1.5l2.87-2.87C16.95 2.99 14.7 2 12 2A10 10 0 0 0 3.06 7.5l3.35 2.58C7.2 7.73 9.4 5.98 12 5.98Z" fill="#EA4335" stroke="none"/>',
  sparkles: '<path d="M12 3l1.7 4.8L18.5 9.5l-4.8 1.7L12 16l-1.7-4.8L5.5 9.5l4.8-1.7L12 3Z"/><path d="M18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2Z"/>',
  trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4Z"/><path d="M7 6H4a2 2 0 0 0 2 4h1M17 6h3a2 2 0 0 1-2 4h-1"/>',
  gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8M12 8v13"/><path d="M12 8S9.5 3 7 4.5 8.5 8 12 8Zm0 0s2.5-5 5-3.5S15.5 8 12 8Z"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/>',
  wifi: '<path d="M5 12.5a10 10 0 0 1 14 0M8.5 16a5.5 5.5 0 0 1 7 0M2 9a15 15 0 0 1 20 0M12 20h.01"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5Z"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  check: '<path d="m20 6-11 11-5-5"/>',
  alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1V10Z"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09A1.7 1.7 0 0 0 15 4.6a1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1Z"/>',
  history: '<path d="M3 3v5h5"/><path d="M3.05 13A9 9 0 1 0 6 5.3L3 8"/><path d="M12 7v5l4 2"/>',
  play: '<path d="m6 3 14 9-14 9V3Z"/>',
  pause: '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6"/>',
  soundOn: '<path d="M11 5 6 9H2v6h4l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>',
  soundOff: '<path d="M11 5 6 9H2v6h4l5 4V5Z"/><path d="m23 9-6 6M17 9l6 6"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  ball: '<circle cx="12" cy="12" r="9"/><path d="m12 7 1.5 3.2 3.5.5-2.5 2.4.6 3.4L12 15l-3.1 1.5.6-3.4L7 10.7l3.5-.5L12 7Z"/>',
  crown: '<path d="M3 7l4 4 5-6 5 6 4-4-2 12H5L3 7Z"/>',
  arrowRight: '<path d="M5 12h14M13 5l7 7-7 7"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>',
  external: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><path d="M15 3h6v6M10 14 21 3"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  chart: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  tv: '<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
  qr: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14h1M14 20h3M20 18v3"/>',
  printer: '<path d="M6 9V3h12v6M6 18H4a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-2"/><rect x="6" y="14" width="12" height="7" rx="1"/>',
  filter: '<path d="M3 5h18l-7 8v6l-4 2v-8L3 5Z"/>'
};

export function icon(name, cls = '') {
  const body = ICONS[name] || ICONS.sparkles;
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

/* ---------------------- Star ball SVG ---------------------- */
let orbSeq = 0;

const STAR_POSITIONS = {
  1: [[60, 60]],
  2: [[49, 73], [71, 47]],
  3: [[60, 43], [45, 71], [75, 71]],
  4: [[47, 47], [73, 47], [47, 73], [73, 73]],
  5: [[43, 45], [77, 45], [60, 60], [43, 75], [77, 75]],
  6: [[45, 43], [45, 60], [45, 77], [75, 43], [75, 60], [75, 77]],
  7: [[60, 59], [60, 37], [79, 48], [79, 70], [60, 81], [41, 70], [41, 48]]
};

function starPath(cx, cy, r) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const radius = i % 2 === 0 ? r : r * 0.44;
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    pts.push(`${(cx + radius * Math.cos(angle)).toFixed(2)},${(cy + radius * Math.sin(angle)).toFixed(2)}`);
  }
  return pts.join(' ');
}

/**
 * สร้างลูกบอลดาว (SVG) — ดีไซน์ใหม่ทั้งหมด ไม่ใช้ภาพลิขสิทธิ์
 * @param {number|object} opts จำนวนดาว หรือ { stars, size }
 */
export function orbSVG(opts = {}) {
  const stars = Math.max(1, Math.min(7, Number(typeof opts === 'number' ? opts : opts.stars) || 1));
  const size = typeof opts === 'object' && opts.size ? opts.size : null;
  const id = `orb${++orbSeq}`;
  const pos = STAR_POSITIONS[stars] || STAR_POSITIONS[1];
  const starsMarkup = pos
    .map(([x, y], i) => `<polygon points="${starPath(x, y, stars === 7 && i === 0 ? 7.4 : 8.2)}" fill="url(#${id}star)" stroke="rgba(120,30,0,.35)" stroke-width=".6"/>`)
    .join('');

  const style = size ? ` style="width:${size}px"` : '';
  return `<svg class="orb-svg" viewBox="0 0 120 120"${style} role="img" aria-label="ลูกบอลดาว ${stars} ดวง">
  <defs>
    <radialGradient id="${id}body" cx="34%" cy="26%" r="82%">
      <stop offset="0" stop-color="#ffefc4"/>
      <stop offset=".16" stop-color="#ffd078"/>
      <stop offset=".45" stop-color="#ff9f2a"/>
      <stop offset=".76" stop-color="#f4740f"/>
      <stop offset="1" stop-color="#c14404"/>
    </radialGradient>
    <radialGradient id="${id}shade" cx="50%" cy="50%" r="50%">
      <stop offset=".62" stop-color="#7a1e00" stop-opacity="0"/>
      <stop offset="1" stop-color="#5e1400" stop-opacity=".55"/>
    </radialGradient>
    <radialGradient id="${id}gloss" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="#fff" stop-opacity=".9"/>
      <stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="${id}star" cx="40%" cy="35%" r="75%">
      <stop offset="0" stop-color="#ffb08a"/>
      <stop offset=".35" stop-color="#ff5a1f"/>
      <stop offset="1" stop-color="#b71d00"/>
    </radialGradient>
  </defs>
  <circle cx="60" cy="60" r="54" fill="url(#${id}body)"/>
  <circle cx="60" cy="60" r="54" fill="url(#${id}shade)"/>
  ${starsMarkup}
  <ellipse cx="43" cy="34" rx="21" ry="14" fill="url(#${id}gloss)" opacity=".55" transform="rotate(-24 43 34)"/>
  <ellipse cx="60" cy="60" rx="53" ry="53" fill="none" stroke="rgba(255,225,160,.5)" stroke-width="1.6"/>
  <ellipse cx="60" cy="60" rx="54" ry="54" fill="none" stroke="rgba(120,40,0,.5)" stroke-width="1"/>
</svg>`;
}

/* ---------------------- Toast ---------------------- */
function toastRoot() {
  let root = document.getElementById('toast-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'toast-root';
    root.setAttribute('role', 'status');
    root.setAttribute('aria-live', 'polite');
    document.body.appendChild(root);
  }
  return root;
}

export function toast(message, type = 'info', title = '') {
  const root = toastRoot();
  const el = document.createElement('div');
  el.className = `toast toast--${type}`;
  const iconName = type === 'success' ? 'check' : type === 'error' ? 'alert' : 'info';
  const defaultTitle = type === 'success' ? 'สำเร็จ' : type === 'error' ? 'ไม่สำเร็จ' : 'แจ้งเตือน';
  el.innerHTML = `
    <span class="t-icon">${icon(iconName)}</span>
    <div><strong>${esc(title || defaultTitle)}</strong><span>${esc(message)}</span></div>`;
  root.appendChild(el);
  const remove = () => {
    el.classList.add('is-leaving');
    setTimeout(() => el.remove(), 260);
  };
  setTimeout(remove, 4200);
  el.addEventListener('click', remove);
  return el;
}

/* ---------------------- Modal ---------------------- */
export function createModal({ title, subtitle = '', body = '', footer = '', size = '', closable = true }) {
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <div class="modal ${size === 'wide' ? 'modal--wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="modal-head">
        <div>
          <h3>${esc(title)}</h3>
          ${subtitle ? `<p>${esc(subtitle)}</p>` : ''}
        </div>
        ${closable ? `<button type="button" class="modal-close" aria-label="ปิด">${icon('close')}</button>` : ''}
      </div>
      <div class="modal-body">${body}</div>
      ${footer ? `<div class="modal-foot">${footer}</div>` : ''}
    </div>`;
  document.body.appendChild(backdrop);
  document.body.style.overflow = 'hidden';
  requestAnimationFrame(() => backdrop.classList.add('is-open'));

  const close = () => {
    backdrop.classList.remove('is-open');
    document.body.style.overflow = '';
    setTimeout(() => backdrop.remove(), 260);
  };
  if (closable) {
    backdrop.querySelector('.modal-close')?.addEventListener('click', close);
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(); });
  }
  const onKey = (e) => {
    if (e.key === 'Escape' && closable) { close(); document.removeEventListener('keydown', onKey); }
  };
  document.addEventListener('keydown', onKey);

  return { el: backdrop, modal: backdrop.querySelector('.modal'), close };
}

export function confirmDialog({ title = 'ยืนยันการทำรายการ', message = '', confirmText = 'ยืนยัน', cancelText = 'ยกเลิก', danger = false }) {
  return new Promise((resolve) => {
    const m = createModal({
      title,
      body: `<p style="color:var(--ink-2);font-size:14px;line-height:1.7">${message}</p>`,
      footer: `
        <button type="button" class="btn btn-ghost" data-act="cancel">${esc(cancelText)}</button>
        <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-act="ok">${esc(confirmText)}</button>`
    });
    m.el.querySelector('[data-act="cancel"]').addEventListener('click', () => { m.close(); resolve(false); });
    m.el.querySelector('[data-act="ok"]').addEventListener('click', () => { m.close(); resolve(true); });
    m.el.addEventListener('click', (e) => { if (e.target === m.el) resolve(false); });
  });
}

/* ---------------------- Utilities ---------------------- */
export function debounce(fn, wait = 250) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

export function csvDownload(filename, rows) {
  const content = rows
    .map((row) => row.map((cell) => `"${String(cell ?? '').replaceAll('"', '""')}"`).join(','))
    .join('\r\n');
  const blob = new Blob(['\uFEFF' + content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 800);
}

export function initials(name) {
  return String(name || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0] || '')
    .join('')
    .toUpperCase();
}

export function avatarHTML(user, cls = 'avatar-md') {
  if (user?.avatarUrl) {
    return `<img class="avatar ${cls}" src="${esc(user.avatarUrl)}" alt="${esc(user.name || '')}" loading="lazy">`;
  }
  return `<span class="avatar ${cls}" style="display:grid;place-items:center;background:linear-gradient(140deg,#2b3a63,#141f3d);font-family:var(--font-display);font-weight:700;color:var(--gold);font-size:${cls === 'avatar-lg' ? '24px' : '13px'}">${esc(initials(user?.name))}</span>`;
}

export function prizeImage(prize, cls = '') {
  if (!prize) return '';
  const src = prize.imageUrl || 'assets/images/prizes/prize-default.svg';
  return `<img class="${cls}" src="${esc(src)}" alt="${esc(prize.title || 'ของรางวัล')}" loading="lazy" onerror="this.src='assets/images/prizes/prize-default.svg'">`;
}

/** เปิด/ปิด sound preference */
/** เติมไอคอนให้ element ที่มี data-icon="ชื่อไอคอน" */
export function hydrateIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach((el) => {
    if (el.dataset.iconDone === '1') return;
    el.innerHTML = icon(el.dataset.icon, el.dataset.iconClass || '');
    el.dataset.iconDone = '1';
  });
}

export function readPref(key, fallback = null) {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}
export function writePref(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ }
}
