/* ============================================================
   HR Star Gift — player.js
   หน้าเล่นเกม: เลือกลูกบอล เปิดผลรางวัล และอัปเดตเรียลไทม์
   ============================================================ */

import { initShell, renderHeaderUser, friendlyError, sound } from './app.js';
import { Data } from './data.js';
import { requireAuth, logout } from './auth.js';
import {
  loadGuest, saveGuest, newGuestId, clearGuestName,
  normalizeGuestName, guestNameLength
} from './guest.js';
import {
  esc, formatNumber, orbSVG, prizeImage, toast, confirmDialog,
  icon, hydrateIcons, formatDate, statusPill, relativeTime
} from './ui.js';

initShell();

const els = {
  status: document.getElementById('player-status'),
  panel: document.getElementById('play-panel'),
  side: document.getElementById('play-side'),
  sidePrizes: document.getElementById('side-prizes'),
  history: document.getElementById('history-section'),
  reveal: document.getElementById('reveal-layer'),
  stage: document.getElementById('reveal-stage'),
  close: document.getElementById('reveal-close'),
  flash: document.getElementById('flash-white'),
  confetti: document.getElementById('fx-confetti'),
  headerUser: document.getElementById('header-user'),
  logoutBtn: document.getElementById('btn-logout'),
  gate: document.getElementById('guest-gate'),
  gateForm: document.getElementById('guest-form'),
  gateInput: document.getElementById('guest-name'),
  gateError: document.getElementById('guest-error'),
  gateRound: document.getElementById('guest-gate-round'),
  gateSubmit: document.getElementById('guest-submit')
};

/** ลิงก์จาก QR ประจำรอบ (ถ้ามี) — ใช้เลือกรอบให้ตรงกับกิจกรรมที่สแกน */
const joinToken = (new URLSearchParams(window.location.search).get('join') || '').trim();
/** เข้าทาง QR = ผู้เข้าร่วมไม่ต้องล็อกอิน ใช้ชื่อที่พิมพ์ + รหัสเครื่องแทนบัญชี Google */
const isGuestEntry = !!joinToken;

let session = null;
let guest = null;
let state = null;
let busy = false;
let visibleBalls = 120;
let refreshTimer = null;
let confettiRaf = 0;

/* การเคลื่อนที่ของลูกบอลในสนามเลือกบอล: ตำแหน่ง/ความเร็วต่อลูก เก็บข้ามการเรนเดอร์ */
const ballMotion = new Map();
const pausedBalls = new Set();
let fieldRaf = 0;
let fieldRun = 0;
const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

boot();

async function boot() {
  bindRevealControls();

  if (isGuestEntry) {
    await bootGuest();
    return;
  }

  session = await requireAuth();
  if (!session) return;
  if (session.forbidden) { window.location.replace('index.html'); return; }

  renderHeaderUser(els.headerUser, session);
  hydrateIcons();

  els.logoutBtn?.addEventListener('click', onLogout);

  await loadState();
  setupRealtime();
}

/* ---------------------- ทางเข้าผ่าน QR: ไม่ต้องล็อกอิน ---------------------- */
async function bootGuest() {
  // ผู้เข้าร่วมผ่าน QR ไม่มีบัญชี Google: ซ่อนปุ่มเข้าสู่ระบบ/ออกจากระบบ
  els.logoutBtn?.classList.add('hidden');
  guest = loadGuest(joinToken);
  renderGuestHeader();
  bindGuestForm();

  await loadState();
  setupRealtime();
}

function onLogout() {
  confirmDialog({
    title: 'ออกจากระบบ',
    message: 'ต้องการออกจากระบบหรือไม่? คุณสามารถเข้าสู่ระบบใหม่ได้ทุกเมื่อด้วยบัญชี Google เดิม',
    confirmText: 'ออกจากระบบ',
    danger: true
  }).then((ok) => { if (ok) logout('index.html'); });
}

function bindRevealControls() {
  els.close?.addEventListener('click', closeReveal);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && els.reveal.classList.contains('is-open') && !els.close.classList.contains('hidden')) {
      closeReveal();
    }
  });
}

/* ---------------------- ผู้เข้าร่วมผ่าน QR: ชื่อ + หน้าต่างเข้าร่วม ---------------------- */
function renderGuestHeader() {
  if (!els.headerUser) return;
  const name = (guest?.name || '').trim();
  if (!name) {
    els.headerUser.innerHTML = `<span class="guest-chip guest-chip--anon">${icon('qr')} <span>ผู้เข้าร่วมผ่าน QR</span></span>`;
    hydrateIcons(els.headerUser);
    return;
  }
  els.headerUser.innerHTML = `
    <span class="guest-chip" title="ผู้เข้าร่วมผ่าน QR">
      <span class="guest-avatar">${esc(name.slice(0, 1))}</span>
      <span class="min-w-0">
        <span class="uc-name">${esc(name)}</span>
        <span class="uc-role">ผู้เข้าร่วมผ่าน QR</span>
      </span>
    </span>`;
  hydrateIcons(els.headerUser);
}

/** เปิด/ปิดหน้าต่างกรอกชื่อตามสถานะปัจจุบัน */
function syncGuestGate() {
  if (!els.gate) return;
  if (state?.joinError || !state?.round || guest?.name) {
    hideGuestGate();
    return;
  }
  showGuestGate(state.round);
}

function showGuestGate(round) {
  if (!els.gate) return;
  if (els.gateRound) {
    els.gateRound.innerHTML = `${icon('calendar')} <span>${esc(round?.name || 'กิจกรรม')}</span>`;
    hydrateIcons(els.gateRound);
  }
  els.gate.classList.remove('hidden');
  document.body.classList.add('guest-gate-open');
  setTimeout(() => els.gateInput?.focus(), 120);
}

function hideGuestGate() {
  els.gate?.classList.add('hidden');
  document.body.classList.remove('guest-gate-open');
}

function setGateError(message) {
  if (!els.gateError) return;
  if (message) {
    els.gateError.textContent = message;
    els.gateError.classList.remove('hidden');
    els.gateInput?.classList.add('is-invalid');
  } else {
    els.gateError.textContent = '';
    els.gateError.classList.add('hidden');
    els.gateInput?.classList.remove('is-invalid');
  }
}

function bindGuestForm() {
  els.gateForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!els.gateInput) return;

    const name = normalizeGuestName(els.gateInput.value);
    const len = guestNameLength(name);
    if (len < 2) { setGateError('กรุณากรอกชื่ออย่างน้อย 2 ตัวอักษร'); els.gateInput.focus(); return; }
    if (len > 60) { setGateError('ชื่อต้องไม่เกิน 60 ตัวอักษร'); els.gateInput.focus(); return; }

    setGateError('');
    if (els.gateSubmit) els.gateSubmit.disabled = true;
    // ใช้รหัสเครื่องเดิมถ้ามี (กรณีชื่อซ้ำแล้วต้องกรอกใหม่) — ไม่สร้างตัวตนซ้ำ
    guest = saveGuest(joinToken, { id: guest?.id || newGuestId(), name });
    if (els.gateSubmit) els.gateSubmit.disabled = false;
    hideGuestGate();
    renderGuestHeader();
    await loadState({ toastError: true });
  });

  els.gateInput?.addEventListener('input', () => {
    if (els.gateError && !els.gateError.classList.contains('hidden')) setGateError('');
  });
}

/** เซิร์ฟเวอร์แจ้งว่าชื่อซ้ำ: ล้างชื่อเดิมแล้วเปิดฟอร์มให้กรอกชื่อใหม่ (รหัสเครื่องเดิม) */
function handleNameTaken(message) {
  clearGuestName(joinToken);
  guest = loadGuest(joinToken) || (guest ? { id: guest.id, name: '' } : null);
  renderGuestHeader();
  showGuestGate(state?.round || { name: 'กิจกรรม' });
  setGateError(message || 'ชื่อนี้ถูกใช้ในรอบนี้แล้ว กรุณากรอกชื่อ–นามสกุลให้ต่างจากเดิม');
  if (els.gateInput) { els.gateInput.value = ''; els.gateInput.focus(); }
}

/* ---------------------- โหลดข้อมูล ---------------------- */
async function loadState({ toastError = true } = {}) {
  try {
    state = await Data.getPlayerState(joinToken || null,
      isGuestEntry ? { mode: true, id: guest?.id || null } : null);
    if (isGuestEntry) {
      renderGuestHeader();
      syncGuestGate();
    }
    renderAll();
  } catch (err) {
    console.error(err);
    if (toastError) toast(friendlyError(err), 'error', 'โหลดข้อมูลไม่สำเร็จ');
    if (!state) {
      els.panel.innerHTML = `
        <div class="empty-play">
          <h2 style="font-size:20px">ไม่สามารถโหลดข้อมูลได้</h2>
          <p class="muted mt-8" style="font-size:13px">${esc(friendlyError(err))}</p>
          <button class="btn btn-ghost btn-sm mt-16" onclick="location.reload()">ลองอีกครั้ง</button>
        </div>`;
    }
  }
}

function setupRealtime() {
  Data.subscribe((event) => {
    if (!['ball-opened', 'round-started', 'round-created', 'round-completed', 'round-updated', 'prize-saved', 'prize-deleted', 'settings-updated', 'state-changed', 'storage-sync', 'demo-reset'].includes(event?.type)) return;
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => loadState({ toastError: false }), 420);
  });
}

/* ---------------------- เรนเดอร์ ---------------------- */
function renderAll() {
  const r = state?.round;
  const user = state?.session?.user || session?.user
    || (guest?.name ? { name: guest.name, email: '', avatarUrl: '' } : null);
  const used = !!state?.myPlay;

  renderStatus(user, used);

  if (state?.joinError) return renderJoinError(state.joinError);
  if (!r) return renderNoRound();

  const exhausted = r.status === 'PRIZES_EXHAUSTED' || r.remainingPrizes <= 0;
  renderSidePrizes(exhausted);
  renderHistory();

  if (r.status === 'DRAFT' || r.status === 'READY') {
    renderNotStarted(r);
    return;
  }
  if (exhausted) {
    renderExhausted(r);
    return;
  }
  if (r.status === 'PAUSED' && !used) {
    renderPaused(r);
    return;
  }
  if (used) {
    renderAlreadyPlayed(r);
    return;
  }
  renderBallGrid(r);
}

function renderStatus(user, used) {
  const r = state?.round;
  const guestPlayer = isGuestEntry && !!guest?.name;
  const displayName = guestPlayer ? guest.name : (user?.name || 'ผู้เล่น');
  const subline = guestPlayer ? 'ผู้เข้าร่วมผ่าน QR · ไม่ต้องเข้าสู่ระบบ' : (user?.email || '');
  const remainingBalls = r
    ? (r.status === 'PRIZES_EXHAUSTED' ? 0 : state.stats.remainingBalls)
    : 0;
  const remainingPrizes = r ? state.stats.remainingPrizes : 0;
  const avatar = user?.avatarUrl
    ? `<img class="ph-avatar" src="${esc(user.avatarUrl)}" alt="">`
    : `<span class="ph-avatar ph-avatar-fallback">${esc((displayName || '?').slice(0, 1))}</span>`;

  els.status.innerHTML = `
    <div class="player-hero">
      <div class="ph-user">
        ${avatar}
        <div class="min-w-0">
          <div class="ph-name">สวัสดี, ${esc(displayName)}</div>
          <div class="ph-email">${esc(subline)}</div>
          <div class="ph-tags">
            ${guestPlayer
              ? `<span class="ph-tag gold">${icon('qr')} ผู้เข้าร่วมผ่าน QR</span>`
              : `<span class="ph-tag gold">${icon('user')} ผู้เล่น</span>`}
            ${r ? `<span class="ph-tag">${icon('calendar')} ${esc(r.name)}</span>` : ''}
            ${!guestPlayer && joinToken && r ? `<span class="ph-tag">${icon('qr')} เข้าร่วมผ่าน QR</span>` : ''}
            ${r ? statusPill(r.status) : ''}
          </div>
        </div>
      </div>
      <div class="player-stats">
        <div class="ps-item gold">
          <span class="ps-label">${icon('ball')} ลูกบอลคงเหลือ</span>
          <span class="ps-value">${formatNumber(remainingBalls)}<small>ลูก</small></span>
        </div>
        <div class="ps-item">
          <span class="ps-label">${icon('gift')} รางวัลคงเหลือ</span>
          <span class="ps-value">${formatNumber(remainingPrizes)}<small>ชิ้น</small></span>
        </div>
        <div class="ps-item ${used ? '' : 'ok'}">
          <span class="ps-label">${icon('target')} สิทธิ์ของคุณ</span>
          <span class="ps-value">${used ? '0' : '1'}<small>/ 1</small></span>
        </div>
      </div>
    </div>`;
}

function renderJoinError(joinError) {
  els.panel.innerHTML = `
    <div class="notice-banner notice-banner--exhausted">
      <div class="nb-icon">${icon('alert')}</div>
      <div>
        <h3>${esc(joinError?.code === 'CLOSED' ? 'กิจกรรมนี้ปิดแล้ว' : 'ลิงก์ QR ไม่พร้อมใช้งาน')}</h3>
        <p>${esc(joinError?.message || 'ลิงก์นี้ไม่ถูกต้องหรือถูกปิดใช้งานแล้ว กรุณาติดต่อผู้ดูแลระบบ')}</p>
      </div>
    </div>
    <div class="empty-play">
      <div class="ep-icon">${icon('home')}</div>
      <p class="muted">คุณยังสามารถกลับไปหน้าแรกเพื่อดูกิจกรรมที่เปิดอยู่ได้</p>
      <a class="btn btn-ghost btn-sm mt-16" href="index.html">กลับหน้าแรก</a>
    </div>`;
  els.history.innerHTML = '';
  if (els.sidePrizes) els.sidePrizes.classList.add('hidden');
}

function renderNoRound() {
  els.panel.innerHTML = `
    <div class="empty-play">
      <div class="ep-icon">${icon('ball')}</div>
      <h2 style="font-size:22px">ยังไม่มีรอบกิจกรรมที่เปิดอยู่</h2>
      <p class="muted mt-8" style="font-size:13.5px">กรุณารอการประกาศจากกองทรัพยากรบุคคล แล้วกลับมาใหม่อีกครั้ง</p>
      <a class="btn btn-ghost btn-sm mt-16" href="index.html">กลับหน้าแรก</a>
    </div>`;
  els.history.innerHTML = '';
  if (els.sidePrizes) els.sidePrizes.classList.add('hidden');
}

function renderNotStarted(r) {
  els.panel.innerHTML = `
    <div class="notice-banner">
      <div class="nb-icon">${icon('clock')}</div>
      <div>
        <h3>รอบกิจกรรมยังไม่เปิดให้เล่น</h3>
        <p>${esc(r.name)} — สถานะปัจจุบัน: ${esc(r.status === 'DRAFT' ? 'ฉบับร่าง' : 'พร้อมเริ่ม')}<br>
        กรุณารอผู้ดูแลระบบกดเริ่มเกม เมื่อเริ่มแล้วลูกบอลจะปรากฏที่นี่ทันที</p>
      </div>
    </div>
    <div class="empty-play">
      <div class="ep-icon">${icon('lock')}</div>
      <p class="muted">ยังไม่สามารถเลือกเปิดลูกบอลได้ในขณะนี้</p>
    </div>`;
}

function renderPaused(r) {
  els.panel.innerHTML = `
    <div class="notice-banner notice-banner--paused">
      <div class="nb-icon">${icon('pause')}</div>
      <div>
        <h3>กิจกรรมหยุดชั่วคราว</h3>
        <p>รอบ "${esc(r.name)}" ถูกหยุดชั่วคราวเพื่อแก้ไขข้อมูล ผู้ดูแลระบบจะเปิดให้เล่นต่อโดยเร็วที่สุด<br>
        ลูกบอลและรางวัลของคุณยังอยู่ครบ กรุณากลับมาใหม่อีกครั้ง</p>
      </div>
    </div>
    <div class="empty-play">
      <div class="ep-icon">${icon('clock')}</div>
      <p class="muted">ยังไม่สามารถเลือกเปิดลูกบอลได้ในขณะนี้</p>
      <a class="btn btn-ghost btn-sm mt-16" href="index.html">${icon('arrowRight')} กลับหน้าแรก</a>
    </div>`;
}

function renderExhausted(r) {
  els.panel.innerHTML = `
    <div class="notice-banner notice-banner--exhausted">
      <div class="nb-icon">${icon('trophy')}</div>
      <div>
        <h3>รางวัลทั้งหมดถูกแจกเรียบร้อยแล้ว</h3>
        <p>รอบ "${esc(r.name)}" ได้แจกของรางวัลครบ ${formatNumber(r.totalPrizes)} ชิ้นแล้ว
        ลูกบอลที่เหลือถูกปิดชั่วคราว ผู้ดูแลระบบจะเริ่มรอบใหม่ให้ทุกท่านได้ร่วมสนุกอีกครั้ง</p>
      </div>
    </div>
    <div class="empty-play">
      <div class="ep-icon">${icon('ball')}</div>
      <p class="muted">ขอบคุณทุกท่านที่ร่วมสนุกกับ HR Star Gift</p>
      <a class="btn btn-outline-gold btn-sm mt-16" href="board.html">${icon('tv')} ดูรายชื่อผู้โชคดี</a>
    </div>`;
}

function renderAlreadyPlayed(r) {
  const play = state.myPlay;
  const won = !!play.prizeTitle;
  const guestPlayer = isGuestEntry || !!play.isGuest;
  els.panel.innerHTML = `
    <div class="play-head">
      <div>
        <h2>คุณได้ใช้สิทธิ์ในรอบนี้แล้ว</h2>
        <p>${guestPlayer
          ? '1 ชื่อผู้เข้าร่วมเปิดลูกบอลได้ 1 ลูกต่อ 1 รอบกิจกรรม'
          : '1 บัญชี Google เปิดลูกบอลได้ 1 ลูกต่อ 1 รอบกิจกรรม'}</p>
      </div>
      <span class="remaining-chip">${icon('ball')} เหลือ <strong>${formatNumber(state.stats.remainingBalls)}</strong> ลูก</span>
    </div>

    <div class="my-result-card">
      ${won
        ? `${prizeImage({ imageUrl: play.prizeImageUrl, title: play.prizeTitle })}`
        : `<div style="width:92px;height:92px;flex:none;display:grid;place-items:center;opacity:.45">${orbSVG({ stars: ((play.ballNumber - 1) % 7) + 1 })}</div>`}
      <div style="flex:1;min-width:160px">
        <div class="mrc-label">${won ? 'รางวัลของคุณ' : 'ผลการเปิดลูกบอล'}</div>
        <div class="mrc-title">${won ? esc(play.prizeTitle) : 'ไม่ได้รับรางวัล'}</div>
        <div class="mrc-sub">ลูกบอลหมายเลข ${esc(String(play.ballNumber))} · เปิดเมื่อ ${esc(formatDate(play.playedAt))}</div>
      </div>
      <div class="mrc-actions">
        ${won ? `<a class="btn btn-primary btn-sm" href="board.html">${icon('tv')} ดูกระดานผู้โชคดี</a>` : ''}
        <button class="btn btn-ghost btn-sm" id="btn-history">${icon('history')} ประวัติของฉัน</button>
      </div>
    </div>

    ${won ? `
      <div class="notice-banner">
        <div class="nb-icon">${icon('trophy')}</div>
        <div>
          <h3>ขอแสดงความยินดี!</h3>
          <p>${guestPlayer
            ? 'กรุณาติดต่อเจ้าหน้าที่กองทรัพยากรบุคคลเพื่อรับของรางวัล โดยแจ้งชื่อ–นามสกุลที่ใช้ร่วมกิจกรรมนี้'
            : 'กรุณาติดต่อเจ้าหน้าที่กองทรัพยากรบุคคลเพื่อรับของรางวัล โดยแสดงชื่อและอีเมลของท่านในระบบ'}</p>
        </div>
      </div>` : ''}

    <div class="ball-grid-footer" style="margin-top:4px">
      <span class="live-dot">สถานะลูกบอลอัปเดตแบบเรียลไทม์</span>
      <a href="board.html" class="gold" style="font-size:11.5px">ติดตามผู้โชคดีคนอื่น →</a>
    </div>`;

  els.panel.querySelector('#btn-history')?.addEventListener('click', () => {
    els.history.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  // แสดงลูกบอลที่เหลือแบบอ่านอย่างเดียวเพื่อให้เห็นภาพรวม
  if (state.balls.length) {
    const mini = document.createElement('div');
    mini.className = 'ball-grid mt-16';
    mini.style.opacity = '0.4';
    mini.innerHTML = displayOrder(state.balls).slice(0, 12).map((b) => `
      <div class="ball-tile is-hot" aria-hidden="true" style="cursor:default;${floatVars(b)}">
        <span class="ball-orb">${orbSVG({ stars: starsForBall(b) })}</span>
      </div>`).join('');
    els.panel.appendChild(mini);
  }
}

function renderBallGrid(r) {
  const balls = state.balls;
  const shown = displayOrder(balls).slice(0, visibleBalls);
  const hasMore = balls.length > shown.length;

  els.panel.innerHTML = `
    <div class="play-head">
      <div>
        <h2>เลือกลูกบอลดาว 1 ลูก</h2>
        <p>ลูกบอลแต่ละลูกจะลอยเคลื่อนที่ไปมาไม่ซ้ำกัน — แตะหรือวางเมาส์ค้างที่ลูกใดเพื่อหยุดลูกนั้นแล้วเลือก</p>
      </div>
      <span class="remaining-chip">${icon('ball')} เหลือ <strong>${formatNumber(balls.length)}</strong> ลูก</span>
    </div>

    <div class="selection-note">
      ${icon('info')}
      <span>เมื่อกดเปิดแล้ว จะไม่สามารถเปลี่ยนลูกหรือเปิดซ้ำได้ และลูกบอลจะหายไปจากหน้าจอผู้เล่นทุกคนทันที</span>
    </div>

    <div class="ball-field" id="ball-grid" role="group" aria-label="ลูกบอลสำหรับเลือก">
      ${shown.map((b) => `
        <button type="button" class="ball-tile" data-ball-id="${esc(b.id)}" data-number="${esc(String(b.number))}"
                aria-label="เปิดลูกบอลหมายเลข ${esc(String(b.number))}">
          <span class="ball-orb">${orbSVG({ stars: starsForBall(b) })}</span>
        </button>`).join('')}
    </div>

    ${hasMore ? `<div class="text-center mt-16"><button class="btn btn-ghost btn-sm" id="btn-more">แสดงลูกบอลเพิ่ม (${formatNumber(balls.length - shown.length)} ลูก)</button></div>` : ''}

    <div class="ball-grid-footer">
      <span class="live-dot">อัปเดตเรียลไทม์ทุกอุปกรณ์</span>
      <span>ทั้งหมด ${formatNumber(balls.length)} ลูก · ทุกลูกมีโอกาสได้รับรางวัลเท่ากัน</span>
    </div>`;

  els.panel.querySelectorAll('[data-ball-id]').forEach((btn) => {
    btn.addEventListener('click', () => handleOpenBall(btn.dataset.ballId, Number(btn.dataset.number)));
  });
  els.panel.querySelector('#btn-more')?.addEventListener('click', () => {
    visibleBalls += 120;
    renderBallGrid(r);
  });

  setupBallField();
}

function renderSidePrizes(exhausted) {
  if (!els.sidePrizes) return;
  const prizes = state?.prizes || [];
  els.sidePrizes.innerHTML = `
    <h3 class="side-title">
      <span class="pt-icon">${icon('gift')}</span>
      รางวัลในรอบนี้
    </h3>
    ${exhausted ? `<div class="form-note" style="font-size:12px">รางวัลถูกแจกครบแล้ว</div>` : ''}
    <div class="mini-prize-list">
      ${prizes.map((p) => `
        <div class="mini-prize">
          ${prizeImage(p)}
          <div class="mp-info">
            <div class="mp-title">${esc(p.title)}</div>
            <div class="mp-sub">แจกแล้ว ${formatNumber(p.awarded)} / ${formatNumber(p.quantity)} ชิ้น</div>
          </div>
          <span class="mp-remain">เหลือ ${formatNumber(p.remaining)}</span>
        </div>`).join('') || '<p class="muted" style="font-size:12.5px">ยังไม่มีข้อมูลรางวัล</p>'}
    </div>`;
}

function renderHistory() {
  const history = state?.myHistory || [];
  if (!els.history) return;
  els.history.innerHTML = `
    <div class="card history-card">
      <div class="history-head">
        <h2>${icon('history')} ประวัติการเล่นของฉัน</h2>
        <span class="muted" style="font-size:12px">ทั้งหมด ${formatNumber(history.length)} ครั้ง</span>
      </div>
      ${history.length ? `
        <div class="history-list">
          ${history.map((h) => `
            <div class="history-row">
              <span class="hr-ball">#${esc(String(h.ballNumber))}</span>
              <div class="hr-main">
                <div class="hr-title">${esc(h.roundName)}</div>
                <div class="hr-sub">ลูกบอลหมายเลข ${esc(String(h.ballNumber))} · ${esc(formatDate(h.playedAt))}</div>
              </div>
              <span class="hr-prize ${h.prizeTitle ? 'win' : 'lose'}">${h.prizeTitle ? `🎁 ${esc(h.prizeTitle)}` : 'ไม่ได้รับรางวัล'}</span>
              <span class="hr-date">${relativeTime(h.playedAt)}</span>
            </div>`).join('')}
        </div>` : `
        <p class="muted" style="font-size:13px;text-align:center;padding:18px 0">
          ยังไม่มีประวัติการเล่น — เมื่อคุณเปิดลูกบอลแล้ว ประวัติจะแสดงที่นี่
        </p>`}
    </div>`;
}

/* ---------------------- เปิดลูกบอล ---------------------- */
async function handleOpenBall(ballId, number) {
  if (busy) return;
  if (isGuestEntry && !guest?.name) {
    showGuestGate(state?.round || { name: 'กิจกรรม' });
    setGateError('กรุณากรอกชื่อ–นามสกุลก่อนเปิดลูกบอล');
    return;
  }
  busy = true;
  els.panel.querySelectorAll('[data-ball-id]').forEach((b) => { b.disabled = true; });

  const started = Date.now();
  showCharge(number);
  sound.charge();

  let result = null;
  let failure = null;
  try {
    result = await Data.openBall(ballId, isGuestEntry
      ? { guestMode: true, joinToken, guestId: guest?.id, guestName: guest?.name }
      : {});
  } catch (err) {
    failure = err;
  }

  const minShow = 2300;
  const wait = Math.max(0, minShow - (Date.now() - started));
  await new Promise((r) => setTimeout(r, wait));

  if (failure) {
    closeReveal(true);
    busy = false;
    if (isGuestEntry && failure.code === 'NAME_TAKEN') {
      handleNameTaken(failure.message);
      await loadState({ toastError: false });
      return;
    }
    toast(friendlyError(failure), 'error', 'เปิดลูกบอลไม่สำเร็จ');
    await loadState({ toastError: false });
    return;
  }

  // แฟลชขาวก่อนเผยผล
  els.flash.classList.remove('is-firing');
  void els.flash.offsetWidth;
  els.flash.classList.add('is-firing');
  await new Promise((r) => setTimeout(r, 260));

  showResult(result, number);
  if (result.hasPrize) {
    sound.win();
    fireConfetti();
  } else {
    sound.lose();
  }
  busy = false;
  await loadState({ toastError: false });
}

function showCharge(number) {
  els.close.classList.add('hidden');
  els.stage.innerHTML = `
    <div class="charge-rays" aria-hidden="true"></div>
    <div class="energy-ring" aria-hidden="true"></div>
    <div class="energy-ring" aria-hidden="true"></div>
    <div class="energy-ring" aria-hidden="true"></div>
    <div class="charge-orb">
      ${orbSVG({ stars: starsFor(number) })}
    </div>
    <div class="charge-label">OPENING BALL #${esc(String(number))}…</div>`;
  els.reveal.classList.add('is-open');
}

function showResult(result, number) {
  const playerName = result.playerName || state?.session?.user?.name || session?.user?.name || guest?.name || 'ผู้เล่น';
  els.close.classList.remove('hidden');

  if (result.hasPrize) {
    els.stage.innerHTML = `
      <div class="result-glow-ring" aria-hidden="true"></div>
      <div class="result-stage">
        <div class="result-badge">CONGRATULATIONS!</div>
        <h2 class="result-title">ยินดีด้วย!</h2>
        <p class="result-sub"><span class="result-player">${esc(playerName)}</span> ได้รับรางวัล</p>
        <div class="result-prize">
          <img src="${esc(result.prize.imageUrl || 'assets/images/prizes/prize-default.svg')}" alt="${esc(result.prize.title)}"
               onerror="this.src='assets/images/prizes/prize-default.svg'">
          <div class="rp-label">YOUR PRIZE</div>
          <div class="rp-name">${esc(result.prize.title)}</div>
          ${result.prize.description ? `<div class="rp-desc">${esc(result.prize.description)}</div>` : ''}
        </div>
        <div class="reveal-actions">
          <a class="btn btn-primary" href="board.html">${icon('tv')} ดูกระดานผู้โชคดี</a>
          <button type="button" class="btn btn-ghost" data-close>ปิด</button>
        </div>
        <p class="result-note">บันทึกผลรางวัลเรียบร้อยแล้ว · ลูกบอลหมายเลข ${esc(String(number))} · รางวัลคงเหลือ ${formatNumber(result.remainingPrizes)} ชิ้น</p>
      </div>`;
  } else {
    els.stage.innerHTML = `
      <div class="result-glow-ring" style="opacity:.4" aria-hidden="true"></div>
      <div class="result-stage">
        <div class="result-empty-orb">${orbSVG({ stars: starsFor(number) })}</div>
        <h2 class="result-empty-title">เสียใจด้วย</h2>
        <p class="result-empty-sub">คุณไม่ได้รับรางวัลในครั้งนี้</p>
        <div class="reveal-actions">
          <button type="button" class="btn btn-primary" data-close>รับทราบ</button>
          <a class="btn btn-ghost" href="board.html">${icon('tv')} ดูผู้โชคดี</a>
        </div>
        <p class="result-note">ลูกบอลหมายเลข ${esc(String(number))} · ยังมีรางวัลเหลือ ${formatNumber(result.remainingPrizes)} ชิ้นสำหรับผู้เล่นท่านอื่น</p>
      </div>`;
  }

  els.stage.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => closeReveal()));
  hydrateIcons(els.stage);
}

function closeReveal(immediate = false) {
  els.reveal.classList.remove('is-open');
  if (!immediate) {
    setTimeout(() => { if (!els.reveal.classList.contains('is-open')) els.stage.innerHTML = ''; }, 400);
  } else {
    els.stage.innerHTML = '';
  }
  els.close.classList.add('hidden');
  stopConfetti();
}

function starsFor(number) {
  const n = Number(number) || 1;
  return ((n - 1) % 7) + 1;
}

/** คีย์สุ่มแบบคงที่จาก id ลูกบอล — ลำดับเดิมทุกครั้งที่เรนเดอร์ ไม่กระโดดเมื่อมีคนเปิดลูกอื่น */
function ballOrderKey(ballId) {
  let h = 2166136261;
  const s = String(ballId || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  // ตัวผสมค่าสุดท้าย (murmur-style) เพื่อให้ id ที่ต่างกันแค่ตัวท้ายยังกระจายทั่วช่วงค่า
  h ^= h >>> 16;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  h = Math.imul(h, 3266489909);
  h ^= h >>> 16;
  return h >>> 0;
}

/** เรียงลูกบอลให้ไม่เห็นลำดับหมายเลข (ผู้เล่นไม่เห็นหมายเลขบนหน้าจอ) */
function displayOrder(balls) {
  return [...balls].sort((a, b) => ballOrderKey(a.id) - ballOrderKey(b.id));
}

/** จำนวนดาวบนลูกบอลตอนแสดงกริด — สุ่มตามลูก ไม่เรียงตามหมายเลข (ฉากเฉลยผลยังใช้ starsFor ตามหมายเลขลูกที่เปิด) */
function starsForBall(ball) {
  return (ballOrderKey(ball?.id) % 7) + 1;
}

/** กำหนดจังหวะลอยของลูกบอลแต่ละลูกให้ไม่พร้อมกัน (ใช้กับกริดตัวอย่างแบบอ่านอย่างเดียว) */
function floatVars(ball) {
  const k = ballOrderKey(ball?.id);
  const dur = (4.8 + (k % 31) / 10).toFixed(1);
  const delay = (((k >>> 5) % 83) / 10).toFixed(1);
  return `--float-dur:${dur}s;--float-delay:-${delay}s`;
}

/* ---------------------- สนามลูกบอลลอย (เคลื่อนที่ไปมาไม่ซ้ำกัน) ---------------------- */
/** สถานะการเคลื่อนที่ต่อลูกบอล สร้างจากคีย์สุ่มคงที่ของ id — ทุกใบมีทิศ/ความเร็ว/เฟสของตัวเอง */
function motionFor(ballId) {
  let m = ballMotion.get(ballId);
  if (m) return m;
  const k = ballOrderKey(ballId);
  m = {
    fx: 0.02 + ((k >>> 5) % 900) / 1000 * 0.93,
    fy: 0.02 + ((k >>> 17) % 900) / 1000 * 0.93,
    vx: (0.015 + ((k >>> 3) % 45) / 1000) * (((k >>> 7) % 2 === 0) ? 1 : -1),
    vy: (0.015 + ((k >>> 11) % 45) / 1000) * (((k >>> 13) % 2 === 0) ? 1 : -1),
    phase: ((k >>> 19) % 628) / 100,
    scale: 0.9 + ((k >>> 23) % 18) / 100
  };
  ballMotion.set(ballId, m);
  return m;
}

/** วางลูกบอลตามตำแหน่งปัจจุบัน (สัดส่วนของพื้นที่ว่างในสนาม) พร้อมเอียงเบา ๆ คนละเฟส */
function placeBall(el, m, fieldW, fieldH, now) {
  const tw = el.offsetWidth * m.scale;
  const th = el.offsetHeight * m.scale;
  const px = m.fx * Math.max(0, fieldW - tw);
  const py = m.fy * Math.max(0, fieldH - th);
  const rot = Math.sin(now * 0.0007 + m.phase) * 3;
  el.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) rotate(${rot.toFixed(2)}deg) scale(${m.scale})`;
}

function setupBallField() {
  const field = document.getElementById('ball-grid');
  if (!field) return;
  cancelAnimationFrame(fieldRaf);
  fieldRaf = 0;
  const run = ++fieldRun;

  const tiles = [...field.querySelectorAll('.ball-tile')];
  if (!tiles.length) return;

  // ลบสถานะของลูกที่ไม่อยู่ในรอบนี้แล้ว (เช่น ถูกเปิดไปแล้ว) — ลูกที่เหลือเคลื่อนต่อไม่สะดุด
  const activeIds = new Set((state?.balls || []).map((b) => b.id));
  for (const id of [...ballMotion.keys()]) {
    if (!activeIds.has(id)) ballMotion.delete(id);
  }

  // กระจายลูกที่เพิ่งปรากฏครั้งแรกไม่ให้ซ้อนทับกันตอนเริ่มสนาม (ลูกเดิมคงตำแหน่งและจังหวะต่อ)
  const freshIds = new Set(tiles.filter((t) => !ballMotion.has(t.dataset.ballId)).map((t) => t.dataset.ballId));
  if (freshIds.size) {
    const fw0 = field.clientWidth || 800;
    const fh0 = field.clientHeight || 500;
    const minPx = (tiles[0].offsetWidth || 76) * 0.92;
    // จัดลูกใหม่ลงช่องตารางแบบสุ่มตำแหน่งในช่อง เพื่อให้กระจายทั่วสนามตั้งแต่เริ่ม
    const cols = Math.max(1, Math.ceil(Math.sqrt(tiles.length * (fw0 / fh0))));
    const rows = Math.max(1, Math.ceil(tiles.length / cols));
    tiles.forEach((t, i) => {
      if (!freshIds.has(t.dataset.ballId)) return;
      const m = motionFor(t.dataset.ballId);
      const k = ballOrderKey(`${t.dataset.ballId}#pos`);
      const tw = t.offsetWidth || 76;
      const th = t.offsetHeight || 76;
      const cellW = fw0 / cols;
      const cellH = fh0 / rows;
      const jx = ((k % 200) - 100) / 100;
      const jy = (((k >>> 8) % 200) - 100) / 100;
      const px = ((i % cols) + 0.5) * cellW + jx * cellW * 0.22;
      const py = (Math.floor(i / cols) + 0.5) * cellH + jy * cellH * 0.22;
      m.fx = Math.min(1, Math.max(0, (px - tw / 2) / Math.max(1, fw0 - tw)));
      m.fy = Math.min(1, Math.max(0, (py - th / 2) / Math.max(1, fh0 - th)));
    });
    const ms = tiles.map((t) => ({ m: motionFor(t.dataset.ballId), fresh: freshIds.has(t.dataset.ballId) }));
    for (let iter = 0; iter < 60; iter++) {
      let moved = false;
      for (let i = 0; i < ms.length; i++) {
        for (let j = i + 1; j < ms.length; j++) {
          const A = ms[i];
          const B = ms[j];
          if (!A.fresh && !B.fresh) continue;
          let dx = (B.m.fx - A.m.fx) * fw0;
          let dy = (B.m.fy - A.m.fy) * fh0;
          let d = Math.hypot(dx, dy);
          if (d >= minPx) continue;
          if (d < 0.01) { dx = 1; dy = 0.3; d = Math.hypot(dx, dy); }
          const pushPx = minPx - d;
          const ux = dx / d;
          const uy = dy / d;
          const wa = A.fresh ? (B.fresh ? 0.5 : 1) : 0;
          const wb = B.fresh ? (A.fresh ? 0.5 : 1) : 0;
          A.m.fx = Math.min(1, Math.max(0, A.m.fx - (ux * pushPx * wa) / fw0));
          A.m.fy = Math.min(1, Math.max(0, A.m.fy - (uy * pushPx * wa) / fh0));
          B.m.fx = Math.min(1, Math.max(0, B.m.fx + (ux * pushPx * wb) / fw0));
          B.m.fy = Math.min(1, Math.max(0, B.m.fy + (uy * pushPx * wb) / fh0));
          moved = true;
        }
      }
      if (!moved) break;
    }
  }

  const setPaused = (id, on) => {
    if (!id) return;
    if (on) pausedBalls.add(id); else pausedBalls.delete(id);
    const el = tiles.find((t) => t.dataset.ballId === id);
    el?.classList.toggle('is-paused', on);
  };
  const tileOf = (e) => e.target.closest?.('.ball-tile');

  // หยุดลูกที่ชี้/โฟกัส/กำลังกดไว้ชั่วคราว เพื่อให้กดเลือกได้แม่นยำ
  field.addEventListener('pointerover', (e) => { const t = tileOf(e); if (t) setPaused(t.dataset.ballId, true); });
  field.addEventListener('pointerout', (e) => {
    const t = tileOf(e);
    if (t && !(e.relatedTarget instanceof Node && t.contains(e.relatedTarget))) setPaused(t.dataset.ballId, false);
  });
  field.addEventListener('pointerdown', (e) => { const t = tileOf(e); if (t) setPaused(t.dataset.ballId, true); });
  field.addEventListener('focusin', (e) => { const t = tileOf(e); if (t) setPaused(t.dataset.ballId, true); });
  field.addEventListener('focusout', (e) => { const t = tileOf(e); if (t) setPaused(t.dataset.ballId, false); });

  const placeAll = (now) => {
    const fw = field.clientWidth;
    const fh = field.clientHeight;
    if (!fw || !fh) return;
    tiles.forEach((t) => { if (t.isConnected) placeBall(t, motionFor(t.dataset.ballId), fw, fh, now); });
  };
  placeAll(performance.now());

  if (reducedMotionQuery.matches) return;

  let last = performance.now();
  const step = (now) => {
    if (run !== fieldRun || !field.isConnected || document.getElementById('ball-grid') !== field) return;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    tiles.forEach((t) => {
      if (!t.isConnected) return;
      const id = t.dataset.ballId;
      if (pausedBalls.has(id)) return;
      const m = motionFor(id);
      m.fx += m.vx * dt;
      m.fy += m.vy * dt;
      if (m.fx < 0) { m.fx = 0; m.vx = Math.abs(m.vx); }
      else if (m.fx > 1) { m.fx = 1; m.vx = -Math.abs(m.vx); }
      if (m.fy < 0) { m.fy = 0; m.vy = Math.abs(m.vy); }
      else if (m.fy > 1) { m.fy = 1; m.vy = -Math.abs(m.vy); }
    });
    placeAll(now);
    fieldRaf = requestAnimationFrame(step);
  };
  fieldRaf = requestAnimationFrame(step);
}

/* ---------------------- คอนเฟตตี ---------------------- */
function fireConfetti() {
  const canvas = els.confetti;
  if (!canvas) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  canvas.classList.remove('hidden');
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = window.innerWidth * dpr;
  canvas.height = window.innerHeight * dpr;
  canvas.style.width = window.innerWidth + 'px';
  canvas.style.height = window.innerHeight + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const colors = ['#ffd76a', '#ff9f1c', '#fff3d1', '#ff6b2c', '#ffffff', '#f5b52a', '#7fb0ff'];
  const particles = Array.from({ length: 170 }, () => {
    const angle = Math.random() * Math.PI * 2;
    const speed = Math.random() * 9 + 3;
    return {
      x: window.innerWidth / 2,
      y: window.innerHeight * 0.46,
      vx: Math.cos(angle) * speed * (Math.random() * 0.9 + 0.3),
      vy: Math.sin(angle) * speed - Math.random() * 5,
      size: Math.random() * 7 + 3,
      color: colors[Math.floor(Math.random() * colors.length)],
      rot: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.28,
      life: 1,
      decay: Math.random() * 0.007 + 0.004,
      shape: Math.random() > 0.55 ? 'rect' : 'circle'
    };
  });

  let last = performance.now();
  const tick = (now) => {
    const dt = Math.min(32, now - last);
    last = now;
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    let alive = 0;
    for (const p of particles) {
      p.vy += 0.11 * (dt / 16);
      p.vx *= 0.992;
      p.x += p.vx * (dt / 16);
      p.y += p.vy * (dt / 16);
      p.rot += p.vr;
      p.life -= p.decay * (dt / 16);
      if (p.life > 0 && p.y < window.innerHeight + 30) {
        alive++;
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        if (p.shape === 'rect') ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        else { ctx.beginPath(); ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2); ctx.fill(); }
        ctx.restore();
      }
    }
    if (alive > 0) confettiRaf = requestAnimationFrame(tick);
    else stopConfetti();
  };
  cancelAnimationFrame(confettiRaf);
  confettiRaf = requestAnimationFrame(tick);
}

function stopConfetti() {
  cancelAnimationFrame(confettiRaf);
  if (!els.confetti) return;
  const ctx = els.confetti.getContext('2d');
  ctx.clearRect(0, 0, els.confetti.width, els.confetti.height);
  els.confetti.classList.add('hidden');
}
