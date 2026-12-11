/* ============================================================
   HR Star Gift — admin.js
   คอนโซลผู้ดูแลระบบ (Phase 3 — validation, สิทธิ์ผู้ดูแลหลัก, ประวัติรอบ)
   - ทุกการเรียกข้อมูลจะถูกตรวจสิทธิ์ Admin ที่ชั้นข้อมูล (Backend จำลอง)
   - Phase 2 จะเปลี่ยนไปตรวจที่ Appwrite Functions จริง
   ============================================================ */

import { initShell, renderHeaderUser, friendlyError, sound } from './app.js';
import { Data, isDemo } from './data.js';
import { requireAuth, logout } from './auth.js';
import {
  esc, formatNumber, formatDate, statusPill, icon, hydrateIcons,
  avatarHTML, prizeImage, toast, confirmDialog, createModal, csvDownload,
  debounce
} from './ui.js';
import { shrinkImage } from './image-utils.js';
import qrcode from './vendor/qrcode-generator.js';

initShell();

const viewEl = document.getElementById('admin-view');
const titleEl = document.getElementById('admin-title');
const subtitleEl = document.getElementById('admin-subtitle');

const VIEW_META = {
  dashboard: { title: 'แดชบอร์ด', subtitle: 'ภาพรวมกิจกรรมและสถานะล่าสุด' },
  rounds: { title: 'รอบกิจกรรม', subtitle: 'สร้าง ตรวจสอบ และเริ่มรอบการสุ่มรางวัล' },
  prizes: { title: 'ของรางวัล', subtitle: 'เพิ่ม แก้ไข และกำหนดจำนวนรางวัลในแต่ละรอบ' },
  winners: { title: 'ผู้โชคดี', subtitle: 'รายชื่อผู้ได้รับรางวัลทั้งหมด พร้อมส่งออก CSV' },
  players: { title: 'ผู้เล่น', subtitle: 'รายชื่อผู้เข้าร่วมกิจกรรมและประวัติการเล่น' },
  settings: { title: 'ตั้งค่า', subtitle: 'สิทธิ์การเข้าเล่น ผู้ดูแลระบบ และบันทึกการใช้งาน' }
};
const VIEWS = Object.keys(VIEW_META);
const PRESET_IMAGES = [
  'assets/images/prizes/phone.svg',
  'assets/images/prizes/giftcard.svg',
  'assets/images/prizes/bottle.svg',
  'assets/images/prizes/shirt.svg',
  'assets/images/prizes/special.svg',
  'assets/images/prizes/voucher.svg',
  'assets/images/prizes/prize-default.svg'
];

let session = null;
let rounds = [];
let overview = null;
let prizeRoundId = null;
let winnersData = [];
let playersData = [];
let settingsData = null;
let auditData = [];
let currentView = 'dashboard';
let realtimeTimer = null;
let navSeq = 0;

boot();

/* ============================================================
   INIT
   ============================================================ */
async function boot() {
  session = await requireAuth({ admin: true });
  if (!session) return;

  if (session.forbidden) {
    renderForbidden();
    return;
  }

  renderHeaderUser(document.getElementById('header-user'), session);
  renderSidebarUser();

  document.querySelectorAll('[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => go(btn.dataset.view));
  });
  document.getElementById('btn-admin-logout')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'ออกจากระบบ',
      message: 'ต้องการออกจากระบบผู้ดูแลหรือไม่?',
      confirmText: 'ออกจากระบบ',
      danger: true
    });
    if (ok) logout('index.html');
  });

  window.addEventListener('hashchange', () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    route();
  });

  setupRealtime();
  await route();
}

function renderSidebarUser() {
  const host = document.getElementById('sidebar-user');
  if (!host) return;
  const user = session.user;
  if (user.avatarUrl) host.innerHTML = `<img src="${esc(user.avatarUrl)}" alt=""><div class="min-w-0"><div class="su-name">${esc(user.name)}</div><div class="su-email">${esc(user.email)}</div></div>`;
  else host.innerHTML = `<span class="su-fallback">${esc((user.name || '?').slice(0, 1))}</span><div class="min-w-0"><div class="su-name">${esc(user.name)}</div><div class="su-email">${esc(user.email)}</div></div>`;
}

function renderForbidden() {
  titleEl.textContent = 'ไม่มีสิทธิ์เข้าถึง';
  subtitleEl.textContent = 'หน้านี้สำหรับผู้ดูแลระบบเท่านั้น';
  viewEl.innerHTML = `
    <div class="card card-pad text-center" style="padding:56px 24px;max-width:560px;margin:40px auto">
      <div style="width:64px;height:64px;margin:0 auto 16px;border-radius:18px;display:grid;place-items:center;background:rgba(255,107,107,.1);border:1px solid rgba(255,107,107,.3);color:var(--danger)">
        ${icon('lock')}
      </div>
      <h2 style="font-size:24px">คุณไม่มีสิทธิ์เข้าถึงหน้านี้</h2>
      <p class="muted mt-8" style="font-size:14px;line-height:1.7">
        บัญชี <strong>${esc(session?.user?.email || '')}</strong> ไม่ได้อยู่ในรายการผู้ดูแลระบบ<br>
        การตรวจสอบสิทธิ์เกิดขึ้นที่ระบบส่วนกลางทุกครั้ง ไม่ใช่เพียงการซ่อนเมนู
      </p>
      <div class="mt-24" style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
        <a class="btn btn-primary" href="player.html">กลับหน้าผู้เล่น</a>
        <a class="btn btn-ghost" href="index.html">กลับหน้าแรก</a>
      </div>
    </div>`;
}

/* ============================================================
   ROUTING
   ============================================================ */
function go(view, force = false) {
  if (!VIEWS.includes(view)) view = 'dashboard';
  if (location.hash === '#' + view) {
    if (force) route();
    return;
  }
  location.hash = view;
}

function markNav(view) {
  document.querySelectorAll('[data-view]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === view);
  });
}

async function route() {
  const hash = location.hash.replace('#', '');
  currentView = VIEWS.includes(hash) ? hash : 'dashboard';
  markNav(currentView);
  titleEl.textContent = VIEW_META[currentView].title;
  subtitleEl.textContent = VIEW_META[currentView].subtitle;
  const seq = ++navSeq;
  viewEl.innerHTML = `<div class="loading-block"><div class="spinner"></div><span>กำลังโหลดข้อมูล…</span></div>`;

  try {
    if (currentView === 'dashboard') await renderDashboard(seq);
    else if (currentView === 'rounds') await renderRounds(seq);
    else if (currentView === 'prizes') await renderPrizes(seq);
    else if (currentView === 'winners') await renderWinners(seq);
    else if (currentView === 'players') await renderPlayers(seq);
    else if (currentView === 'settings') await renderSettings(seq);
    if (seq !== navSeq) return;
    hydrateIcons(viewEl);
  } catch (err) {
    console.error(err);
    if (seq !== navSeq) return;
    if (err.code === 'FORBIDDEN') { renderForbidden(); return; }
    viewEl.innerHTML = `
      <div class="card card-pad text-center" style="padding:40px 20px">
        <h2 style="font-size:20px">ไม่สามารถโหลดข้อมูลได้</h2>
        <p class="muted mt-8" style="font-size:13px">${esc(friendlyError(err))}</p>
        <button class="btn btn-ghost btn-sm mt-16" id="btn-retry">ลองอีกครั้ง</button>
      </div>`;
    viewEl.querySelector('#btn-retry')?.addEventListener('click', () => route());
    toast(friendlyError(err), 'error', 'โหลดข้อมูลไม่สำเร็จ');
  }
}

/* ============================================================
   DASHBOARD
   ============================================================ */
async function renderDashboard(seq) {
  const ov = await Data.getAdminOverview();
  if (seq !== navSeq) return;
  overview = ov;
  const t = ov.totals;
  const r = ov.currentRound;

  const stats = `
    <div class="stat-grid mb-24">
      <div class="stat"><div class="stat-label">${icon('calendar')} รอบกิจกรรมทั้งหมด</div><div class="stat-value">${formatNumber(t.rounds)}<small>รอบ</small></div></div>
      <div class="stat"><div class="stat-label">${icon('users')} ผู้เล่นที่ร่วมแล้ว</div><div class="stat-value">${formatNumber(t.players)}<small>คน</small></div></div>
      <div class="stat"><div class="stat-label">${icon('ball')} ลูกบอลทั้งหมด</div><div class="stat-value">${formatNumber(t.balls)}<small>ลูก</small></div></div>
      <div class="stat"><div class="stat-label">${icon('target')} เปิดลูกบอลแล้ว</div><div class="stat-value">${formatNumber(t.openedBalls)}<small>ลูก</small></div></div>
      <div class="stat stat--gold"><div class="stat-label">${icon('gift')} รางวัลทั้งหมด</div><div class="stat-value">${formatNumber(t.prizes)}<small>ชิ้น</small></div></div>
      <div class="stat stat--ok"><div class="stat-label">${icon('crown')} รางวัลคงเหลือ</div><div class="stat-value">${formatNumber(t.remainingPrizes)}<small>ชิ้น</small></div></div>
    </div>`;

  let hero = '';
  if (r) {
    const ballPct = r.totalBalls ? Math.round((r.openedBalls / r.totalBalls) * 100) : 0;
    const prizePct = r.totalPrizes ? Math.round((r.awardedPrizes / r.totalPrizes) * 100) : 0;
    const exhausted = r.status === 'PRIZES_EXHAUSTED';
    hero = `
      <div class="dash-hero">
        <div class="dash-hero-main">
          <div class="flex items-center gap-8 wrap">
            ${statusPill(r.status)}
            <span class="admin-id-badge">${icon('clock')} ${r.startedAt ? 'เริ่ม ' + esc(formatDate(r.startedAt)) : 'ยังไม่เริ่ม'}</span>
          </div>
          <h2>${esc(r.name)}</h2>
          <p class="dh-desc">${esc(r.description || '—')}</p>
          <div class="dh-counters">
            <div class="dh-counter">
              <div class="dc-label">${icon('ball')} ลูกบอลคงเหลือ</div>
              <div class="dc-value">${formatNumber(exhausted ? 0 : r.totalBalls - r.openedBalls)}<small>ลูก</small></div>
            </div>
            <div class="dh-counter">
              <div class="dc-label">${icon('gift')} รางวัลคงเหลือ</div>
              <div class="dc-value">${formatNumber(Math.max(0, r.totalPrizes - r.awardedPrizes))}<small>ชิ้น</small></div>
            </div>
            <div class="dh-counter">
              <div class="dc-label">${icon('users')} ผู้เข้าร่วม</div>
              <div class="dc-value">${formatNumber(t.players)}<small>คน</small></div>
            </div>
          </div>
          <div class="dh-progress">
            <div class="flex justify-between"><span>ความคืบหน้าการเปิดลูกบอล</span><span>${ballPct}%</span></div>
            <div class="progress"><span style="width:${ballPct}%"></span></div>
            <div class="flex justify-between" style="margin-top:4px"><span>รางวัลที่แจกแล้ว ${formatNumber(r.awardedPrizes)} / ${formatNumber(r.totalPrizes)} ชิ้น</span><span>${prizePct}%</span></div>
            <div class="progress"><span style="width:${prizePct}%"></span></div>
          </div>
        </div>
        <div class="dash-hero-side">
          <button type="button" class="btn btn-primary btn-sm" data-action="goto-rounds">${icon('settings')} จัดการรอบกิจกรรม</button>
          ${r.status === 'DRAFT' ? `<button type="button" class="btn btn-ghost btn-sm" data-action="goto-prizes">${icon('gift')} เพิ่มของรางวัล</button>` : ''}
          ${['ACTIVE', 'PAUSED'].includes(r.status) ? `<button type="button" class="btn btn-ghost btn-sm" data-action="view-round">${icon('target')} ดูสถานะรอบ</button>` : ''}
          ${exhausted ? `<button type="button" class="btn btn-gold btn-sm" data-action="new-round">${icon('refresh')} สร้างรอบใหม่</button>` : ''}
          <a class="btn btn-ghost btn-sm" href="board.html" target="_blank" rel="noopener">${icon('tv')} เปิดกระดาน LIVE</a>
        </div>
      </div>`;
  } else {
    hero = `
      <div class="admin-empty mb-24">
        <div class="ae-icon">${icon('ball')}</div>
        <h2 style="font-size:18px;color:var(--ink-2);margin-bottom:6px">ยังไม่มีรอบกิจกรรม</h2>
        <p>เริ่มต้นด้วยการสร้างรอบกิจกรรมและเพิ่มของรางวัล</p>
        <button type="button" class="btn btn-primary btn-sm mt-16" data-action="new-round">${icon('plus')} สร้างรอบกิจกรรมแรก</button>
      </div>`;
  }

  const winnerList = ov.recentWinners.length
    ? ov.recentWinners.map((w) => `
      <div class="winner-mini">
        ${avatarHTML({ name: w.userName, avatarUrl: w.avatarUrl }, 'wm-avatar')}
        <div class="wm-main">
          <div class="wm-name">${esc(w.userName)}</div>
          <div class="wm-prize">${esc(w.prizeTitle)}</div>
        </div>
        ${prizeImage({ imageUrl: w.prizeImageUrl, title: w.prizeTitle }, 'wm-thumb')}
      </div>`).join('')
    : `<div class="bw-empty" style="padding:16px;text-align:center">ยังไม่มีผู้ได้รับรางวัล</div>`;

  const activity = ov.auditLogs.length
    ? ov.auditLogs.map((a) => `
      <div class="activity-item">
        <span class="ai-dot">${icon('history')}</span>
        <div class="ai-main">
          <div class="ai-title">${esc(a.detail)}</div>
          <div class="ai-time">${esc(a.actorEmail)} · ${esc(formatDate(a.at))}</div>
        </div>
      </div>`).join('')
    : `<div class="bw-empty" style="padding:16px;text-align:center">ยังไม่มีบันทึกการใช้งาน</div>`;

  viewEl.innerHTML = `
    ${hero}
    ${stats}
    <div class="dash-grid">
      <div class="card">
        <div class="card-head-row">
          <h3>${icon('trophy')} ผู้โชคดีล่าสุด</h3>
          <button type="button" class="link" data-action="goto-winners">ดูทั้งหมด →</button>
        </div>
        <div class="winner-mini-list">${winnerList}</div>
      </div>
      <div class="card">
        <div class="card-head-row">
          <h3>${icon('history')} กิจกรรมล่าสุด</h3>
          <button type="button" class="link" data-action="goto-settings">บันทึกทั้งหมด →</button>
        </div>
        <div class="activity-list">${activity}</div>
      </div>
    </div>`;

  viewEl.querySelectorAll('[data-action]').forEach((btn) => {
    const act = btn.dataset.action;
    btn.addEventListener('click', () => {
      if (act === 'goto-rounds') go('rounds');
      if (act === 'goto-prizes') { prizeRoundId = r?.id || null; go('prizes'); }
      if (act === 'goto-winners') go('winners');
      if (act === 'goto-settings') go('settings');
      if (act === 'new-round') beginNewRound();
      if (act === 'view-round' && r) openRoundDetail(r.id);
    });
  });
}

/* ============================================================
   ROUNDS
   ============================================================ */
function qrActionButton(r) {
  if (r.status === 'COMPLETED') return '';
  const label = r.joinEnabled ? 'QR เข้าร่วม' : 'สร้าง QR';
  return `<button type="button" class="btn btn-ghost btn-sm" data-act="qr" data-id="${esc(r.id)}" title="สร้าง/ดูคิวอาร์โค้ดสำหรับเข้าร่วมกิจกรรมรอบนี้">${icon('qr')} ${label}</button>`;
}

async function renderRounds(seq) {
  rounds = await Data.listRounds();
  if (seq !== navSeq) return;
  const active = rounds.find((r) => r.status === 'ACTIVE');
  const paused = rounds.find((r) => r.status === 'PAUSED');
  const blockingRound = (active && active.totalPrizes > active.awardedPrizes)
    ? active
    : (paused && paused.totalPrizes > paused.awardedPrizes ? paused : null);
  const blocking = !!blockingRound;

  const cards = rounds.map((r) => {
    const isDraft = r.status === 'DRAFT';
    const isExhausted = r.status === 'PRIZES_EXHAUSTED';
    const isActive = r.status === 'ACTIVE';
    const isPaused = r.status === 'PAUSED';
    const insufficient = r.totalBalls < r.totalPrizes;
    const expired = r.endsAt ? new Date(r.endsAt).getTime() <= Date.now() : false;
    return `
      <article class="round-card ${isActive || isPaused || isExhausted ? 'is-current' : ''}">
        ${isActive || isPaused ? '<span class="rc-badge-current">รอบปัจจุบัน</span>' : ''}
        <div class="rc-top">
          <div class="min-w-0">
            <div class="rc-name">${esc(r.name)}</div>
            <div class="muted" style="font-size:11px;margin-top:2px">สร้างเมื่อ ${esc(formatDate(r.createdAt, { withTime: false }))}</div>
          </div>
          ${statusPill(r.status)}
        </div>
        <p class="rc-desc">${esc(r.description || 'ไม่มีรายละเอียด')}</p>
        <div class="rc-meta">
          <div class="rc-meta-item"><div class="rm-label">ลูกบอลทั้งหมด</div><div class="rm-value">${formatNumber(r.totalBalls)} <span style="font-size:10px;color:var(--muted)">ลูก</span></div></div>
          <div class="rc-meta-item"><div class="rm-label">เปิดแล้ว</div><div class="rm-value">${formatNumber(r.openedBalls)} <span style="font-size:10px;color:var(--muted)">ลูก</span></div></div>
          <div class="rc-meta-item"><div class="rm-label">รางวัลทั้งหมด</div><div class="rm-value">${formatNumber(r.totalPrizes)} <span style="font-size:10px;color:var(--muted)">ชิ้น</span></div></div>
          <div class="rc-meta-item"><div class="rm-label">รางวัลคงเหลือ</div><div class="rm-value gold">${formatNumber(Math.max(0, r.totalPrizes - r.awardedPrizes))} <span style="font-size:10px;color:var(--muted)">ชิ้น</span></div></div>
        </div>
        ${isDraft && insufficient ? `
          <div class="validation-box danger" style="padding:8px 11px">
            ${icon('alert')} จำนวนลูกบอลน้อยกว่าจำนวนรางวัล — ต้องเพิ่มลูกบอลก่อนเริ่มเกม
          </div>` : ''}
        ${isDraft && expired ? `
          <div class="validation-box danger" style="padding:8px 11px">
            ${icon('alert')} เวลาสิ้นสุดของรอบนี้ผ่านไปแล้ว — แก้ไขช่วงเวลาก่อนเริ่มเกม
          </div>` : ''}
        ${isDraft ? `
          <div class="validation-box ${insufficient ? 'danger' : r.totalPrizes > 0 ? 'ok' : ''}" style="padding:8px 11px">
            ${r.totalPrizes > 0
              ? `รางวัล ${formatNumber(r.totalPrizes)} ชิ้น / ลูกบอล ${formatNumber(r.totalBalls)} ลูก ${insufficient ? '— ไม่เพียงพอ' : '— เพียงพอ'}`
              : 'ยังไม่มีของรางวัล — เพิ่มรางวัลก่อนเริ่มเกม'}
          </div>` : ''}
        ${isPaused ? `
          <div class="validation-box" style="padding:8px 11px;border-color:rgba(255,190,90,.35);background:rgba(255,190,90,.08);color:#ffd9a3">
            ${icon('pause')} หยุดชั่วคราว — ผู้เล่นเปิดลูกบอลไม่ได้ แก้ไขข้อมูลแล้วกด “เล่นต่อ” เพื่อเปิดกิจกรรมอีกครั้ง
          </div>` : ''}
        <div class="rc-actions">
          ${isDraft ? `
            <button type="button" class="btn btn-primary btn-sm" data-act="prizes" data-id="${esc(r.id)}">${icon('gift')} จัดการรางวัล</button>
            <button type="button" class="btn btn-gold btn-sm" data-act="start" data-id="${esc(r.id)}" ${expired ? 'disabled title="เวลาสิ้นสุดของรอบนี้ผ่านไปแล้ว"' : r.totalPrizes < 1 || insufficient ? 'disabled title="ต้องมีรางวัลและลูกบอลเพียงพอก่อนเริ่ม"' : blocking ? `disabled title="ยังมีรอบ &quot;${esc(blockingRound.name)}&quot; เปิดอยู่และเหลือรางวัล"` : ''}>${icon('play')} เริ่มเกม</button>
            <button type="button" class="btn btn-ghost btn-sm" data-act="edit" data-id="${esc(r.id)}">${icon('edit')} แก้ไข</button>
            <button type="button" class="btn btn-danger btn-sm btn-icon-only" data-act="delete" data-id="${esc(r.id)}" title="ลบรอบฉบับร่าง" aria-label="ลบรอบ">${icon('trash')}</button>
          ` : isExhausted ? `
            <button type="button" class="btn btn-primary btn-sm" data-act="detail" data-id="${esc(r.id)}">${icon('search')} ดูรายละเอียด</button>
            <button type="button" class="btn btn-gold btn-sm" data-act="new-round">${icon('refresh')} สร้างรอบใหม่</button>
            <button type="button" class="btn btn-ghost btn-sm" data-act="complete" data-id="${esc(r.id)}">${icon('check')} ปิดรอบ</button>
            <button type="button" class="btn btn-danger btn-sm" data-act="reset" data-id="${esc(r.id)}">${icon('refresh')} รีเซ็ตรอบนี้</button>
          ` : isPaused ? `
            <button type="button" class="btn btn-primary btn-sm" data-act="detail" data-id="${esc(r.id)}">${icon('search')} ดูรายละเอียด</button>
            <button type="button" class="btn btn-ghost btn-sm" data-act="edit" data-id="${esc(r.id)}">${icon('edit')} แก้ไขข้อมูล</button>
            <button type="button" class="btn btn-ghost btn-sm" data-act="prizes" data-id="${esc(r.id)}">${icon('gift')} ดูรางวัล</button>
            <button type="button" class="btn btn-gold btn-sm" data-act="resume" data-id="${esc(r.id)}">${icon('play')} เล่นต่อ</button>
            <button type="button" class="btn btn-danger btn-sm" data-act="cancel" data-id="${esc(r.id)}">${icon('alert')} ยกเลิกกิจกรรม</button>
            <button type="button" class="btn btn-ghost btn-sm" data-act="reset" data-id="${esc(r.id)}" title="ล้างผลการเล่นแล้วกลับเป็นฉบับร่าง">${icon('refresh')} รีเซ็ต</button>
          ` : isActive ? `
            <button type="button" class="btn btn-primary btn-sm" data-act="detail" data-id="${esc(r.id)}">${icon('search')} ดูรายละเอียด</button>
            <a class="btn btn-ghost btn-sm" href="board.html" target="_blank" rel="noopener">${icon('tv')} กระดาน LIVE</a>
            <button type="button" class="btn btn-ghost btn-sm" data-act="prizes" data-id="${esc(r.id)}">${icon('gift')} ดูรางวัล</button>
            <button type="button" class="btn btn-gold btn-sm" data-act="pause" data-id="${esc(r.id)}">${icon('pause')} หยุดชั่วคราว</button>
            <button type="button" class="btn btn-danger btn-sm" data-act="cancel" data-id="${esc(r.id)}">${icon('alert')} ยกเลิกกิจกรรม</button>
          ` : `
            <button type="button" class="btn btn-ghost btn-sm" data-act="detail" data-id="${esc(r.id)}">${icon('search')} ดูรายละเอียด</button>
            <button type="button" class="btn btn-ghost btn-sm" data-act="new-round">${icon('plus')} สร้างรอบใหม่</button>
            <button type="button" class="btn btn-danger btn-sm" data-act="reset" data-id="${esc(r.id)}">${icon('refresh')} รีเซ็ตรอบนี้</button>
          `}
          ${qrActionButton(r)}
        </div>
      </article>`;
  }).join('');

  viewEl.innerHTML = `
    <div class="admin-section-head">
      <div>
        <h2>รอบกิจกรรมทั้งหมด</h2>
        <p>ประวัติทุกรอบจะถูกเก็บไว้ ไม่ถูกลบเมื่อเริ่มรอบใหม่</p>
      </div>
      <div class="head-actions">
        <button type="button" class="btn btn-primary btn-sm" id="btn-new-round" ${blocking ? 'disabled title="ยังมีรางวัลเหลือในรอบที่เปิดอยู่"' : ''}>
          ${icon('plus')} สร้างรอบใหม่
        </button>
      </div>
    </div>
    ${blocking ? `
      <div class="lock-banner">
        ${icon('lock')}
        <div><strong>ยังสร้างรอบใหม่ไม่ได้</strong> — รอบ "${esc(blockingRound.name)}" ยังเหลือรางวัล ${formatNumber(Math.max(0, blockingRound.totalPrizes - blockingRound.awardedPrizes))} ชิ้น
        ระบบอนุญาตให้สร้างรอบใหม่เมื่อรางวัลในรอบปัจจุบันถูกแจกครบแล้วเท่านั้น</div>
      </div>` : ''}
    ${rounds.length ? `<div class="round-grid">${cards}</div>` : `
      <div class="admin-empty">
        <div class="ae-icon">${icon('calendar')}</div>
        <p>ยังไม่มีรอบกิจกรรม เริ่มสร้างรอบแรกได้เลย</p>
        <button type="button" class="btn btn-primary btn-sm mt-16" data-act="new-round">${icon('plus')} สร้างรอบกิจกรรม</button>
      </div>`}`;

  document.getElementById('btn-new-round')?.addEventListener('click', beginNewRound);
  viewEl.querySelectorAll('[data-act]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const act = btn.dataset.act;
      const id = btn.dataset.id;
      if (act === 'prizes') { prizeRoundId = id; go('prizes'); }
      if (act === 'detail') openRoundDetail(id);
      if (act === 'start') startRoundFlow(id);
      if (act === 'edit') { const r = rounds.find((x) => x.id === id); if (r) openRoundForm(r); }
      if (act === 'delete') deleteRoundFlow(id);
      if (act === 'complete') completeRoundFlow(id);
      if (act === 'pause') pauseRoundFlow(id);
      if (act === 'resume') resumeRoundFlow(id);
      if (act === 'cancel') cancelRoundFlow(id);
      if (act === 'reset') resetRoundFlow(id);
      if (act === 'qr') openRoundQr(id);
      if (act === 'new-round') beginNewRound();
    });
  });
}

/* ============================================================
   QR เข้าร่วมกิจกรรม (ไม่บังคับ) — ลิงก์ลัดไปยังรอบที่กำหนด
   ============================================================ */
function roundJoinUrl(token) {
  const url = new URL('player.html', window.location.href);
  url.searchParams.set('join', token);
  return url.href;
}

function syncRound(updated) {
  const i = rounds.findIndex((r) => r.id === updated?.id);
  if (i >= 0) rounds[i] = { ...rounds[i], ...updated };
}

function qrSvgMarkup(text) {
  const qr = qrcode(0, 'M');
  qr.addData(text, 'Byte');
  qr.make();
  return qr.createSvgTag({ cellSize: 8, margin: 4, scalable: true });
}

async function openRoundQr(roundId) {
  let round = rounds.find((r) => r.id === roundId) || null;
  if (!round) {
    try {
      rounds = await Data.listRounds();
      round = rounds.find((r) => r.id === roundId) || null;
    } catch (err) {
      toast(friendlyError(err), 'error');
      return;
    }
  }
  if (!round) { toast('ไม่พบรอบกิจกรรม', 'error'); return; }

  if (!round.joinEnabled || !round.joinToken) {
    try {
      const updated = await Data.enableRoundJoin(round.id);
      syncRound(updated);
      toast(`สร้าง QR สำหรับรอบ "${updated.name}" แล้ว`, 'success');
      go('rounds', true);
      showRoundQrModal(updated);
    } catch (err) {
      toast(friendlyError(err), 'error', 'สร้าง QR ไม่สำเร็จ');
    }
    return;
  }
  showRoundQrModal(round);
}

function showRoundQrModal(round) {
  const token = round.joinToken;
  const url = roundJoinUrl(token);
  const svg = qrSvgMarkup(url);

  const m = createModal({
    title: 'QR เข้าร่วมกิจกรรม',
    subtitle: round.name,
    size: 'wide',
    body: `
      <div class="qr-panel">
        <div class="qr-code" id="qr-code">${svg}</div>
        <div class="qr-info">
          <div class="qr-info-head">
            ${statusPill(round.status)}
            <span class="pill pill--active">เปิดใช้งาน</span>
          </div>
          <p class="form-note" style="margin-top:0">
            ให้ผู้เข้าร่วมสแกนคิวอาร์นี้เพื่อเปิดหน้ารอบกิจกรรมนี้โดยตรง
            เหมาะสำหรับแสดงบนจอหรือพิมพ์แจกในงาน
          </p>
          <label class="qr-label" for="qr-url">ลิงก์เข้าร่วมกิจกรรม</label>
          <div class="qr-link">
            <input class="input" id="qr-url" type="text" readonly value="${esc(url)}">
            <button type="button" class="btn btn-ghost btn-sm" id="qr-copy">${icon('copy')} คัดลอก</button>
          </div>
          <p class="form-note">
            QR นี้เป็นเพียงทางลัดสำหรับรอบนี้ — ผู้เล่นยังต้องเข้าสู่ระบบด้วย Google
            และต้องผ่านเงื่อนไขสิทธิ์การเข้าเล่นตามปกติ (ไม่ได้ให้สิทธิ์พิเศษเพิ่มเติม)
            ผู้ดูแลสามารถปิดหรือสร้างลิงก์ใหม่ได้ทุกเมื่อ
          </p>
        </div>
      </div>`,
    footer: `
      <button type="button" class="btn btn-danger btn-sm" id="qr-disable">${icon('close')} ปิดใช้งาน QR</button>
      <button type="button" class="btn btn-ghost btn-sm" id="qr-regenerate">${icon('refresh')} สร้างลิงก์ใหม่</button>
      <button type="button" class="btn btn-ghost btn-sm" id="qr-print">${icon('printer')} พิมพ์</button>
      <button type="button" class="btn btn-primary btn-sm" id="qr-download">${icon('download')} ดาวน์โหลด PNG</button>`
  });
  m.el.classList.add('modal-backdrop--qr');
  hydrateIcons(m.modal);

  m.modal.querySelector('#qr-copy')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast('คัดลอกลิงก์แล้ว', 'success');
    } catch {
      const input = m.modal.querySelector('#qr-url');
      input?.select();
      try { document.execCommand('copy'); toast('คัดลอกลิงก์แล้ว', 'success'); }
      catch { toast('คัดลอกไม่สำเร็จ กรุณากดเลือกข้อความแล้วคัดลอกเอง', 'error'); }
    }
  });

  m.modal.querySelector('#qr-download')?.addEventListener('click', () => downloadQrPng(round, url));
  m.modal.querySelector('#qr-print')?.addEventListener('click', () => printRoundQr(round, url));

  m.modal.querySelector('#qr-disable')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'ปิดใช้งาน QR เข้าร่วม',
      message: `ต้องการปิด QR ของรอบ "${esc(round.name)}" หรือไม่?<br>ผู้ที่สแกนลิงก์เดิมจะเข้าร่วมไม่ได้อีก จนกว่าจะสร้าง QR ใหม่`,
      confirmText: 'ปิดใช้งาน',
      danger: true
    });
    if (!ok) return;
    try {
      const updated = await Data.disableRoundJoin(round.id);
      syncRound(updated);
      m.close();
      toast('ปิดใช้งาน QR แล้ว', 'success');
      go('rounds', true);
    } catch (err) {
      toast(friendlyError(err), 'error', 'ปิดใช้งาน QR ไม่สำเร็จ');
    }
  });

  m.modal.querySelector('#qr-regenerate')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'สร้างลิงก์ QR ใหม่',
      message: 'ลิงก์และ QR เดิมจะใช้ไม่ได้ทันที<br>ต้องการสร้างลิงก์ใหม่สำหรับรอบนี้หรือไม่?',
      confirmText: 'สร้างใหม่',
      danger: true
    });
    if (!ok) return;
    try {
      const updated = await Data.enableRoundJoin(round.id);
      syncRound(updated);
      m.close();
      toast('สร้างลิงก์ QR ใหม่แล้ว', 'success');
      go('rounds', true);
      setTimeout(() => showRoundQrModal(updated), 280);
    } catch (err) {
      toast(friendlyError(err), 'error', 'สร้างลิงก์ใหม่ไม่สำเร็จ');
    }
  });
}

function qrCanvas(text, target = 1024) {
  const qr = qrcode(0, 'M');
  qr.addData(text, 'Byte');
  qr.make();
  const count = qr.getModuleCount();
  const margin = 4;
  const total = count + margin * 2;
  const scale = Math.max(2, Math.floor(target / total));
  const px = total * scale;
  const canvas = document.createElement('canvas');
  canvas.width = px;
  canvas.height = px;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, px, px);
  ctx.fillStyle = '#000000';
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (qr.isDark(r, c)) ctx.fillRect((c + margin) * scale, (r + margin) * scale, scale, scale);
    }
  }
  return canvas;
}

function safeFilePart(text) {
  return String(text || 'round').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, '-').slice(0, 60) || 'round';
}

function downloadQrPng(round, url) {
  try {
    const canvas = qrCanvas(url, 1024);
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `HR-Star-Gift-QR-${safeFilePart(round.name)}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    toast('ดาวน์โหลด QR แล้ว', 'success');
  } catch (err) {
    console.error(err);
    toast('ดาวน์โหลด QR ไม่สำเร็จ กรุณาลองใหม่', 'error');
  }
}

function printRoundQr(round, url) {
  const svg = qrSvgMarkup(url);
  const w = window.open('', '_blank', 'width=560,height=760');
  if (!w) {
    toast('เบราว์เซอร์บล็อกหน้าต่างพิมพ์ — กรุณาดาวน์โหลด PNG แล้วพิมพ์แทน', 'error');
    return;
  }
  w.document.open();
  w.document.write(`<!doctype html>
<html lang="th"><head><meta charset="utf-8"><title>QR — ${esc(round.name)}</title>
<style>
  body{font-family:"Sarabun","Noto Sans Thai",system-ui,sans-serif;margin:0;padding:32px;text-align:center;color:#111}
  h1{font-size:22px;margin:0 0 4px}
  p{margin:4px 0;color:#444;font-size:13px;word-break:break-all}
  .qr{width:340px;margin:20px auto}
  .qr svg{width:100%;height:auto;display:block}
  .hint{margin-top:16px;font-size:14px;color:#111}
</style></head><body>
  <h1>${esc(round.name)}</h1>
  <p>สแกนเพื่อเข้าร่วมกิจกรรม HR Star Gift</p>
  <div class="qr">${svg}</div>
  <p>${esc(url)}</p>
  <p class="hint">เข้าสู่ระบบด้วยบัญชี Google เพื่อร่วมกิจกรรม</p>
</body></html>`);
  w.document.close();
  setTimeout(() => { try { w.focus(); w.print(); } catch { /* ผู้ใช้สั่งพิมพ์เองได้ */ } }, 400);
}

async function beginNewRound() {
  try {
    const list = await Data.listRounds();
    rounds = list;
    const blocking = list.find((r) => ['ACTIVE', 'PAUSED', 'READY'].includes(r.status));
    if (blocking) {
      const remaining = Math.max(0, blocking.totalPrizes - blocking.awardedPrizes);
      toast(`รอบ "${blocking.name}" ยังเหลือรางวัล ${formatNumber(remaining)} ชิ้น จึงยังสร้างรอบใหม่ไม่ได้`, 'error', 'ยังมีรางวัลเหลือ');
      return;
    }
    openRoundForm();
  } catch (err) {
    toast(friendlyError(err), 'error');
  }
}

function openRoundForm(round = null) {
  const isEdit = !!round;
  const isPaused = round?.status === 'PAUSED';
  const m = createModal({
    title: isEdit ? 'แก้ไขรอบกิจกรรม' : 'สร้างรอบกิจกรรมใหม่',
    subtitle: isEdit
      ? (isPaused
        ? 'รอบถูกหยุดชั่วคราว — แก้ไขชื่อ รายละเอียด และช่วงเวลาได้ แต่จำนวนลูกบอลถูกล็อกไว้แล้ว'
        : 'แก้ไขได้เฉพาะรอบฉบับร่าง')
      : 'กำหนดชื่อและจำนวนลูกบอล จากนั้นเพิ่มของรางวัลในขั้นถัดไป',
    size: 'wide',
    body: `
      <form id="round-form" novalidate>
        <div class="round-form-grid">
          <div class="form-section-title">ข้อมูลรอบกิจกรรม</div>
          <div class="field" style="grid-column:1/-1">
            <label for="rf-name">ชื่อรอบกิจกรรม <span style="color:var(--danger)">*</span></label>
            <input class="input" id="rf-name" name="name" maxlength="120" placeholder="เช่น HR Star Gift งานเลี้ยงบุคลากร 2569" value="${esc(round?.name || '')}" required>
            <span class="hint">ชื่อที่ผู้เล่นจะเห็นบนหน้าเว็บและกระดานผู้โชคดี</span>
          </div>
          <div class="field" style="grid-column:1/-1">
            <label for="rf-desc">รายละเอียดกิจกรรม</label>
            <textarea class="textarea" id="rf-desc" name="description" maxlength="400" placeholder="คำอธิบายสั้น ๆ เช่น กิจกรรมสำหรับบุคลากรในงานประจำปี">${esc(round?.description || '')}</textarea>
          </div>
          <div class="field">
            <label for="rf-balls">จำนวนลูกบอล <span style="color:var(--danger)">*</span></label>
            <input class="input" id="rf-balls" name="ballCount" type="number" min="1" max="1000" step="1" value="${esc(String(round?.totalBalls || 50))}" required ${isPaused ? 'disabled' : ''}>
            <span class="hint">${isPaused
              ? 'จำนวนลูกบอลถูกใช้เริ่มเกมแล้ว จึงเปลี่ยนไม่ได้ระหว่างหยุดชั่วคราว'
              : '1–1,000 ลูก และต้องไม่น้อยกว่าจำนวนรางวัลทั้งหมด'}</span>
          </div>
          <div class="field">
            <span class="field-label">สรุปการตรวจสอบ</span>
            <div class="validation-box" id="rf-preview">กรุณากรอกจำนวนลูกบอล</div>
          </div>
          <div class="form-section-title">ช่วงเวลาเปิดกิจกรรม (ไม่บังคับ)</div>
          <div class="field">
            <label for="rf-start">วันเวลาเริ่มต้น</label>
            <input class="input" id="rf-start" name="startsAt" type="datetime-local" value="${esc(toLocalInput(round?.startsAt))}">
          </div>
          <div class="field">
            <label for="rf-end">วันเวลาสิ้นสุด</label>
            <input class="input" id="rf-end" name="endsAt" type="datetime-local" value="${esc(toLocalInput(round?.endsAt))}">
          </div>
        </div>
        <div class="form-note hidden" id="rf-error" style="margin-top:6px"></div>
        <div class="form-note" style="margin-top:6px">
          ${icon('info')}
          <span>${isPaused
            ? 'รอบนี้ถูกหยุดชั่วคราวอยู่ — บันทึกการแก้ไขแล้วกด “เล่นต่อ” ในหน้ารอบกิจกรรมเพื่อให้ผู้เล่นกลับมาเล่นได้'
            : isEdit
              ? 'การแก้ไขจะมีผลกับข้อมูลรอบนี้ทันที'
              : 'หลังสร้างรอบแล้ว ระบบจะพาคุณไปเพิ่มของรางวัลทันที'} — เมื่อกดเริ่มเกม ระบบจะล็อกจำนวนลูกบอลและรายการรางวัลเพื่อป้องกันการเปลี่ยนแปลงระหว่างกิจกรรม</span>
        </div>
      </form>`,
    footer: `
      <button type="button" class="btn btn-ghost" data-act="cancel">ยกเลิก</button>
      <button type="button" class="btn btn-primary" data-act="save">${icon('check')} ${isEdit ? 'บันทึกการแก้ไข' : 'สร้างรอบกิจกรรม'}</button>`
  });

  const form = m.modal.querySelector('#round-form');
  const errBox = m.modal.querySelector('#rf-error');
  const preview = m.modal.querySelector('#rf-preview');
  const ballsInput = m.modal.querySelector('#rf-balls');

  const updatePreview = () => {
    const n = Number(ballsInput.value);
    if (!Number.isInteger(n) || n < 1) {
      preview.className = 'validation-box danger';
      preview.textContent = 'จำนวนลูกบอลต้องเป็นจำนวนเต็มตั้งแต่ 1 ลูกขึ้นไป';
      return;
    }
    preview.className = 'validation-box ok';
    preview.innerHTML = `ลูกบอล <strong>${formatNumber(n)}</strong> ลูก — ต้องมีรางวัลไม่เกิน ${formatNumber(n)} ชิ้น`;
  };
  ballsInput.addEventListener('input', updatePreview);
  updatePreview();

  const showErr = (msg) => {
    errBox.classList.remove('hidden');
    errBox.style.borderColor = 'rgba(255,107,107,.4)';
    errBox.style.background = 'rgba(255,107,107,.08)';
    errBox.style.color = '#ffcaca';
    errBox.innerHTML = `${icon('alert')}<span>${esc(msg)}</span>`;
  };

  m.modal.querySelector('[data-act="cancel"]').addEventListener('click', m.close);
  m.modal.querySelector('[data-act="save"]').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const payload = {
      name: form.querySelector('#rf-name').value.trim(),
      description: form.querySelector('#rf-desc').value.trim(),
      ballCount: isPaused ? Number(round.totalBalls) : Number(ballsInput.value),
      startsAt: form.querySelector('#rf-start').value ? new Date(form.querySelector('#rf-start').value).toISOString() : null,
      endsAt: form.querySelector('#rf-end').value ? new Date(form.querySelector('#rf-end').value).toISOString() : null
    };
    if (payload.name.length < 3) { showErr('กรุณากรอกชื่อรอบกิจกรรมอย่างน้อย 3 ตัวอักษร'); return; }
    if (!Number.isInteger(payload.ballCount) || payload.ballCount < 1 || payload.ballCount > 1000) {
      showErr('จำนวนลูกบอลต้องอยู่ระหว่าง 1 – 1,000 ลูก'); return;
    }
    if (payload.startsAt && payload.endsAt && new Date(payload.endsAt) <= new Date(payload.startsAt)) {
      showErr('เวลาสิ้นสุดต้องอยู่หลังเวลาเริ่มกิจกรรม'); return;
    }
    if (!isEdit && payload.startsAt && new Date(payload.startsAt) < new Date()) {
      showErr('เวลาเริ่มกิจกรรมต้องเป็นเวลาในอนาคต'); return;
    }
    if (isEdit && payload.ballCount < (round.totalPrizes || 0)) {
      showErr(`จำนวนลูกบอลต้องไม่น้อยกว่าจำนวนรางวัลทั้งหมด (${formatNumber(round.totalPrizes)} ชิ้น)`); return;
    }
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner" style="width:16px;height:16px;border-width:2px"></span> กำลังบันทึก…';
    try {
      if (isEdit) {
        await Data.updateRound(round.id, payload);
        toast('บันทึกการแก้ไขรอบกิจกรรมแล้ว', 'success');
        m.close();
        route();
      } else {
        const created = await Data.createRound(payload);
        prizeRoundId = created.id;
        toast('สร้างรอบกิจกรรมแล้ว — เพิ่มของรางวัลได้เลย', 'success');
        m.close();
        go('prizes');
      }
    } catch (err) {
      btn.disabled = false;
      btn.innerHTML = `${icon('check')} ${isEdit ? 'บันทึกการแก้ไข' : 'สร้างรอบกิจกรรม'}`;
      showErr(friendlyError(err));
    }
  });
}

async function startRoundFlow(roundId) {
  let round = rounds.find((r) => r.id === roundId);
  try {
    const list = await Data.listRounds();
    rounds = list;
    round = list.find((r) => r.id === roundId) || round;
    if (!round) throw new Error('ไม่พบรอบกิจกรรม');

    const otherActive = list.find(
      (r) => r.id !== roundId && (r.status === 'ACTIVE' || r.status === 'PAUSED' || r.status === 'READY')
    );
    if (otherActive) {
      const remaining = Math.max(0, otherActive.totalPrizes - otherActive.awardedPrizes);
      toast(
        `รอบ "${otherActive.name}" ยังเปิดอยู่และเหลือรางวัล ${formatNumber(remaining)} ชิ้น — ต้องแจกให้ครบก่อนเริ่มรอบใหม่`,
        'error',
        'ยังเริ่มเกมไม่ได้'
      );
      return;
    }

    const prizes = await Data.listPrizes(roundId);
    const totalPrizes = prizes.reduce((s, p) => s + Number(p.quantity), 0);
    if (totalPrizes < 1) {
      toast('กรุณาเพิ่มของรางวัลอย่างน้อย 1 ชิ้นก่อนเริ่มเกม', 'error', 'ยังเริ่มเกมไม่ได้');
      return;
    }
    if (Number(round.totalBalls) < totalPrizes) {
      toast(`จำนวนลูกบอล ${formatNumber(round.totalBalls)} ลูก น้อยกว่าจำนวนรางวัล ${formatNumber(totalPrizes)} ชิ้น`, 'error', 'ยังเริ่มเกมไม่ได้');
      return;
    }

    const ok = await confirmDialog({
      title: 'ยืนยันเริ่มเกม',
      message: `
        <div style="display:grid;gap:8px">
          <div>รอบ: <strong style="color:var(--gold)">${esc(round.name)}</strong></div>
          <div>ลูกบอลทั้งหมด <strong>${formatNumber(round.totalBalls)}</strong> ลูก · รางวัลทั้งหมด <strong>${formatNumber(totalPrizes)}</strong> ชิ้น</div>
          <div class="form-note" style="margin-top:6px">${icon('info')}<span>เมื่อเริ่มเกมแล้ว ระบบจะสุ่มตำแหน่งรางวัลลงลูกบอลและ <strong>ล็อกข้อมูลรางวัลกับจำนวนลูกบอลทันที</strong> ไม่สามารถแก้ไขได้ระหว่างกิจกรรม</span></div>
        </div>`,
      confirmText: 'เริ่มเกม'
    });
    if (!ok) return;

    await Data.startRound(roundId);
    sound.start();
    toast('เริ่มเกมแล้ว! ตำแหน่งรางวัลถูกสุ่มและล็อกเรียบร้อย', 'success', 'เปิดกิจกรรม');
    go('rounds', true);
  } catch (err) {
    toast(friendlyError(err), 'error', 'เริ่มเกมไม่สำเร็จ');
  }
}

async function completeRoundFlow(roundId) {
  const round = rounds.find((r) => r.id === roundId);
  if (!round) return;
  const ok = await confirmDialog({
    title: 'ปิดรอบกิจกรรม',
    message: `ปิดรอบ "${esc(round.name)}" อย่างเป็นทางการหรือไม่? ประวัติผู้ได้รับรางวัลจะยังคงอยู่ครบถ้วน`,
    confirmText: 'ปิดรอบ'
  });
  if (!ok) return;
  try {
    await Data.completeRound(roundId);
    toast('ปิดรอบกิจกรรมเรียบร้อย', 'success');
    route();
  } catch (err) {
    toast(friendlyError(err), 'error');
  }
}

/* หยุดรอบชั่วคราวเพื่อแก้ไขข้อมูล — ผู้เล่นเปิดลูกไม่ได้จนกว่าจะเล่นต่อ */
async function pauseRoundFlow(roundId) {
  const round = rounds.find((r) => r.id === roundId);
  if (!round) return;
  const ok = await confirmDialog({
    title: 'หยุดรอบกิจกรรมชั่วคราว',
    message: `
      <div style="display:grid;gap:8px">
        <div>หยุดรอบ <strong style="color:var(--gold)">${esc(round.name)}</strong> ชั่วคราวหรือไม่?</div>
        <div>ผู้เล่นจะเปิดลูกบอลไม่ได้จนกว่าจะกด “เล่นต่อ” — รางวัล ลูกบอล และผลที่แจกไปแล้วยังอยู่ครบ</div>
      </div>`,
    confirmText: 'หยุดชั่วคราว'
  });
  if (!ok) return;
  try {
    await Data.pauseRound(roundId);
    toast('หยุดรอบกิจกรรมชั่วคราวแล้ว — แก้ไขข้อมูลได้', 'success', 'หยุดชั่วคราว');
    route();
  } catch (err) {
    toast(friendlyError(err), 'error', 'หยุดรอบไม่สำเร็จ');
  }
}

/* กลับมาเล่นต่อจากรอบที่หยุดไว้ โดยใช้ลูกบอล/รางวัลชุดเดิม */
async function resumeRoundFlow(roundId) {
  const round = rounds.find((r) => r.id === roundId);
  if (!round) return;
  const ok = await confirmDialog({
    title: 'กลับมาเล่นต่อ',
    message: `
      <div style="display:grid;gap:8px">
        <div>เปิดรอบ <strong style="color:var(--gold)">${esc(round.name)}</strong> ให้ผู้เล่นกลับมาเล่นต่อหรือไม่?</div>
        <div>ระบบจะใช้ลูกบอลและตำแหน่งรางวัลชุดเดิมทั้งหมด</div>
      </div>`,
    confirmText: 'เล่นต่อ'
  });
  if (!ok) return;
  try {
    await Data.resumeRound(roundId);
    toast('เปิดรอบกิจกรรมให้เล่นต่อแล้ว', 'success', 'เล่นต่อ');
    route();
  } catch (err) {
    toast(friendlyError(err), 'error', 'เปิดรอบต่อไม่สำเร็จ');
  }
}

/* ยกเลิกกิจกรรมทั้งรอบ (ปิดถาวร แต่เก็บประวัติไว้) */
async function cancelRoundFlow(roundId) {
  const round = rounds.find((r) => r.id === roundId);
  if (!round) return;
  const ok = await confirmDialog({
    title: 'ยกเลิกกิจกรรม',
    message: `
      <div style="display:grid;gap:8px">
        <div>ยกเลิกกิจกรรมรอบ <strong style="color:var(--gold)">${esc(round.name)}</strong> หรือไม่?</div>
        <div>รอบจะถูกปิดทันที ผู้เล่นจะเปิดลูกบอลไม่ได้อีก และ <strong>ไม่สามารถย้อนกลับได้</strong></div>
        <div class="form-note">ประวัติผู้โชคดีและข้อมูลรอบเดิมจะยังถูกเก็บไว้ทั้งหมด</div>
      </div>`,
    confirmText: 'ยกเลิกกิจกรรม',
    danger: true
  });
  if (!ok) return;
  try {
    await Data.cancelRound(roundId);
    toast('ยกเลิกกิจกรรมเรียบร้อย', 'success');
    route();
  } catch (err) {
    toast(friendlyError(err), 'error', 'ยกเลิกกิจกรรมไม่สำเร็จ');
  }
}

async function resetRoundFlow(roundId) {
  const round = rounds.find((r) => r.id === roundId);
  if (!round) return;
  const m = createModal({
    title: 'รีเซ็ตรอบกิจกรรม',
    subtitle: 'ล้างผลการเล่นแล้วกลับไปเป็นฉบับร่าง',
    body: `
      <div class="validation-box danger" style="margin-bottom:12px">
        ${icon('alert')}
        <div>
          <strong>การรีเซ็ตจะลบผลการเล่นของรอบนี้ทั้งหมด</strong>
          <div style="margin-top:4px;font-size:12px">ผู้โชคดี, ประวัติการเปิดลูกบอล, และลูกบอลที่สุ่มไว้ จะถูกล้าง — รายการรางวัลและการตั้งค่ารอบจะยังอยู่</div>
        </div>
      </div>
      <div class="form-note" style="margin-bottom:10px">รอบ: <strong style="color:var(--ink)">${esc(round.name)}</strong></div>
      <label class="field">
        <span>พิมพ์ชื่อรอบเพื่อยืนยัน <span class="req">*</span></span>
        <input id="reset-confirm-name" class="input" type="text" placeholder="${esc(round.name)}" autocomplete="off">
      </label>
    `,
    footer: `
      <button type="button" class="btn btn-ghost" data-close>ยกเลิก</button>
      <button type="button" class="btn btn-danger" id="btn-confirm-reset">${icon('refresh')} รีเซ็ตรอบนี้</button>
    `
  });

  m.footer.querySelector('#btn-confirm-reset').addEventListener('click', async (e) => {
    const confirmName = String(m.body.querySelector('#reset-confirm-name').value || '').trim();
    if (confirmName !== round.name) {
      toast('ชื่อรอบที่พิมพ์ไม่ตรง กรุณาพิมพ์ให้ตรงเพื่อยืนยัน', 'error');
      return;
    }
    const ok = await confirmDialog({
      title: 'ยืนยันรีเซ็ตรอบ',
      message: `ยืนยันล้างผลการเล่นของรอบ "${esc(round.name)}" และกลับไปเป็นฉบับร่างหรือไม่?`,
      confirmText: 'รีเซ็ตรอบนี้',
      danger: true
    });
    if (!ok) return;
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.innerHTML = '<span class="btn-spinner"></span> กำลังรีเซ็ต...';
    try {
      await Data.resetRound(roundId, confirmName);
      m.close();
      toast('รีเซ็ตรอบเรียบร้อยแล้ว รอบกลับไปเป็นฉบับร่าง', 'success');
      route();
    } catch (err) {
      toast(friendlyError(err), 'error', 'รีเซ็ตรอบไม่สำเร็จ');
      btn.disabled = false;
      btn.innerHTML = `${icon('refresh')} รีเซ็ตรอบนี้`;
      hydrateIcons(btn);
    }
  });
}

async function deleteRoundFlow(roundId) {
  const round = rounds.find((r) => r.id === roundId);
  if (!round) return;
  const ok = await confirmDialog({
    title: 'ลบรอบฉบับร่าง',
    message: `ต้องการลบรอบ "${esc(round.name)}" หรือไม่? การลบนี้ไม่สามารถย้อนกลับได้ (ลบได้เฉพาะรอบฉบับร่างที่ยังไม่มีผู้เล่น)`,
    confirmText: 'ลบรอบ',
    danger: true
  });
  if (!ok) return;
  try {
    await Data.deleteRound(roundId);
    toast('ลบรอบฉบับร่างเรียบร้อย', 'success');
    route();
  } catch (err) {
    toast(friendlyError(err), 'error');
  }
}

async function openRoundDetail(roundId) {
  try {
    const [list, prizes, winners] = await Promise.all([
      Data.listRounds(),
      Data.listPrizes(roundId),
      Data.listWinners({ roundId })
    ]);
    const r = list.find((x) => x.id === roundId);
    if (!r) return;
    const remainingPrizes = Math.max(0, r.totalPrizes - r.awardedPrizes);
    const expired = r.endsAt ? new Date(r.endsAt).getTime() <= Date.now() : false;
    const m = createModal({
      title: r.name,
      subtitle: 'รายละเอียดรอบกิจกรรม',
      size: 'wide',
      body: `
        <div class="flex items-center gap-8 wrap mb-16">${statusPill(r.status)}
          <span class="muted" style="font-size:12px">${esc(formatDate(r.startsAt, { withTime: false }))}${r.endsAt ? ` – ${esc(formatDate(r.endsAt, { withTime: false }))}` : ''}</span>
        </div>
        <p class="muted" style="font-size:13px;margin-bottom:16px">${esc(r.description || 'ไม่มีรายละเอียด')}</p>
        <div class="stat-grid" style="grid-template-columns:repeat(auto-fit,minmax(130px,1fr))">
          <div class="stat"><div class="stat-label">ลูกบอลทั้งหมด</div><div class="stat-value" style="font-size:24px">${formatNumber(r.totalBalls)}</div></div>
          <div class="stat"><div class="stat-label">เปิดแล้ว</div><div class="stat-value" style="font-size:24px">${formatNumber(r.openedBalls)}</div></div>
          <div class="stat"><div class="stat-label">รางวัลทั้งหมด</div><div class="stat-value" style="font-size:24px">${formatNumber(r.totalPrizes)}</div></div>
          <div class="stat"><div class="stat-label">แจกแล้ว</div><div class="stat-value" style="font-size:24px;color:var(--gold)">${formatNumber(r.awardedPrizes)}</div></div>
          <div class="stat"><div class="stat-label">คงเหลือ</div><div class="stat-value" style="font-size:24px;color:var(--ok)">${formatNumber(remainingPrizes)}</div></div>
          <div class="stat"><div class="stat-label">ผู้โชคดี</div><div class="stat-value" style="font-size:24px">${formatNumber(winners.length)}</div></div>
        </div>
        <div class="dh-progress" style="margin-top:16px">
          <div class="flex justify-between"><span>ความคืบหน้ารางวัล</span><span>${r.totalPrizes ? Math.round((r.awardedPrizes / r.totalPrizes) * 100) : 0}%</span></div>
          <div class="progress"><span style="width:${r.totalPrizes ? Math.round((r.awardedPrizes / r.totalPrizes) * 100) : 0}%"></span></div>
        </div>
        <h4 style="font-family:var(--font-display);font-size:13.5px;margin:18px 0 8px;color:var(--ink-2)">รายการรางวัล</h4>
        <div class="prize-admin-list">
          ${prizes.length ? prizes.map((p) => `
            <div class="prize-admin-row">
              <span class="par-img">${prizeImage(p)}</span>
              <div class="par-main"><div class="par-title">${esc(p.title)}</div><div class="par-desc">${esc(p.description || '—')}</div></div>
              <div class="par-stats">
                <div class="par-stat"><div class="psl">ทั้งหมด</div><div class="psv">${formatNumber(p.quantity)}</div></div>
                <div class="par-stat"><div class="psl">แจกแล้ว</div><div class="psv">${formatNumber(p.awarded)}</div></div>
                <div class="par-stat"><div class="psl">คงเหลือ</div><div class="psv gold">${formatNumber(Math.max(0, p.quantity - p.awarded))}</div></div>
              </div>
            </div>`).join('') : '<div class="admin-empty" style="border:0;padding:20px">ยังไม่มีรางวัลในรอบนี้</div>'}
        </div>
        <div class="dh-row-title" style="display:flex;align-items:center;justify-content:space-between;margin:18px 0 8px">
          <h4 style="font-family:var(--font-display);font-size:13.5px;margin:0;color:var(--ink-2)">ผู้ได้รับรางวัลในรอบนี้ (${formatNumber(winners.length)})</h4>
          ${winners.length ? `<button type="button" class="btn btn-ghost btn-sm" data-act="export-round">${icon('download')} ดาวน์โหลด CSV</button>` : ''}
        </div>
        <div class="table-wrap" style="max-height:260px;overflow:auto">
          <table class="data">
            <thead><tr><th>#</th><th>ผู้ได้รับรางวัล</th><th>ของรางวัล</th><th class="num">ลูกบอล</th><th>เวลา</th></tr></thead>
            <tbody>
              ${winners.length ? winners.map((w, i) => `
                <tr>
                  <td class="num">${i + 1}</td>
                  <td>
                    <div style="font-weight:600;font-size:12.5px">${esc(w.userName)}</div>
                    <div class="muted" style="font-size:11px">${esc(w.userEmail)}</div>
                  </td>
                  <td><span class="gold" style="font-weight:600;font-size:12.5px">${esc(w.prizeTitle)}</span></td>
                  <td class="num">#${esc(String(w.ballNumber))}</td>
                  <td style="font-size:11.5px;white-space:nowrap">${esc(formatDate(w.wonAt))}</td>
                </tr>`).join('') : '<tr><td colspan="5"><div class="table-empty">รอบนี้ยังไม่มีผู้ได้รับรางวัล</div></td></tr>'}
            </tbody>
          </table>
        </div>
        ${r.status === 'DRAFT' ? `
          <div class="form-note mt-16">${icon('lock')}<span>รอบนี้ยังเป็นฉบับร่าง — แก้ไขรางวัลและจำนวนลูกบอลได้ ก่อนกดเริ่มเกม</span></div>` : r.status === 'PAUSED' ? `
          <div class="form-note mt-16" style="border-color:rgba(255,190,90,.3);background:rgba(255,190,90,.08);color:#ffd9a3">${icon('pause')}<span>รอบนี้หยุดชั่วคราว — แก้ไขชื่อ รายละเอียด และช่วงเวลาได้ แต่จำนวนลูกบอลและรางวัลถูกล็อกไว้แล้ว</span></div>` : `
          <div class="form-note mt-16">${icon('lock')}<span>รอบนี้เริ่มเกมแล้ว ข้อมูลรางวัลและจำนวนลูกบอลถูกล็อก ไม่สามารถแก้ไขได้</span></div>`}`,
      footer: `
        <button type="button" class="btn btn-ghost" data-act="close">ปิด</button>
        ${r.status !== 'DRAFT' ? `<button type="button" class="btn btn-danger btn-sm" data-act="reset">${icon('refresh')} รีเซ็ตรอบนี้</button>` : ''}
        ${r.status === 'DRAFT' ? `<button type="button" class="btn btn-primary" data-act="start" ${expired ? 'disabled title="เวลาสิ้นสุดของรอบนี้ผ่านไปแล้ว"' : ''}>${icon('play')} เริ่มเกม</button>` : ''}
        <a class="btn btn-outline-gold" href="board.html" target="_blank" rel="noopener">${icon('tv')} กระดาน LIVE</a>`
    });
    m.modal.querySelector('[data-act="close"]').addEventListener('click', m.close);
    m.modal.querySelector('[data-act="export-round"]')?.addEventListener('click', () => {
      if (!winners.length) return;
      exportWinnersCSV(winners.map((w) => ({ ...w, roundName: r.name })));
    });
    m.modal.querySelector('[data-act="start"]')?.addEventListener('click', () => { m.close(); startRoundFlow(roundId); });
    m.modal.querySelector('[data-act="reset"]')?.addEventListener('click', () => { m.close(); resetRoundFlow(roundId); });
  } catch (err) {
    toast(friendlyError(err), 'error');
  }
}

/* ============================================================
   PRIZES
   ============================================================ */
async function renderPrizes(seq) {
  rounds = await Data.listRounds();
  if (seq !== navSeq) return;

  if (!rounds.length) {
    prizeRoundId = null;
    viewEl.innerHTML = `
      <div class="admin-empty">
        <div class="ae-icon">${icon('gift')}</div>
        <p>ยังไม่มีรอบกิจกรรม — สร้างรอบก่อนเพิ่มของรางวัล</p>
        <button type="button" class="btn btn-primary btn-sm mt-16" id="btn-new-round-2">${icon('plus')} สร้างรอบกิจกรรม</button>
      </div>`;
    viewEl.querySelector('#btn-new-round-2')?.addEventListener('click', beginNewRound);
    return;
  }

  if (!prizeRoundId || !rounds.some((r) => r.id === prizeRoundId)) {
    const preferred = rounds.find((r) => r.status === 'DRAFT')
      || rounds.find((r) => r.status === 'ACTIVE')
      || rounds.find((r) => r.status === 'PAUSED')
      || rounds.find((r) => r.status === 'PRIZES_EXHAUSTED')
      || rounds[0];
    prizeRoundId = preferred.id;
  }

  const round = rounds.find((r) => r.id === prizeRoundId);
  const prizes = await Data.listPrizes(round.id);
  if (seq !== navSeq) return;

  const totalQty = prizes.reduce((s, p) => s + Number(p.quantity), 0);
  const awardedQty = prizes.reduce((s, p) => s + Number(p.awarded), 0);
  const isDraft = round.status === 'DRAFT';
  const isPaused = round.status === 'PAUSED';
  const canEdit = isDraft || isPaused;
  const locked = !canEdit;
  const insufficient = Number(round.totalBalls) < totalQty;
  const canStart = isDraft && totalQty > 0 && !insufficient;

  const validation = totalQty < 1
    ? `<div class="validation-box danger"><div class="vb-row"><span>สถานะความพร้อม</span><strong>ยังไม่มีของรางวัล</strong></div><div>เพิ่มของรางวัลอย่างน้อย 1 ชิ้นก่อนเริ่มเกม</div></div>`
    : insufficient
      ? `<div class="validation-box danger"><div class="vb-row"><span>ลูกบอล / รางวัล</span><strong>${formatNumber(round.totalBalls)} / ${formatNumber(totalQty)}</strong></div><div>จำนวนลูกบอลน้อยกว่าจำนวนรางวัล — กรุณาเพิ่มลูกบอลในหน้า “รอบกิจกรรม”</div></div>`
      : `<div class="validation-box ok"><div class="vb-row"><span>ลูกบอล / รางวัล</span><strong>${formatNumber(round.totalBalls)} / ${formatNumber(totalQty)}</strong></div><div>จำนวนลูกบอลเพียงพอกับจำนวนรางวัล — พร้อมเริ่มเกม</div></div>`;

  viewEl.innerHTML = `
    <div class="admin-toolbar">
      <div class="toolbar-left">
        <label style="font-size:12px;color:var(--muted)">เลือกรอบกิจกรรม</label>
        <select class="select" id="prize-round-select">
          ${rounds.map((r) => `<option value="${esc(r.id)}" ${r.id === round.id ? 'selected' : ''}>${esc(r.name)} — ${esc(statusLabelText(r.status))}</option>`).join('')}
        </select>
      </div>
      <div class="toolbar-right">
        <button type="button" class="btn btn-ghost btn-sm" data-act="detail">${icon('search')} ดูข้อมูลรอบ</button>
        <button type="button" class="btn btn-primary btn-sm" id="btn-add-prize" ${!isDraft ? 'disabled title="เพิ่มรางวัลได้เฉพาะรอบฉบับร่าง"' : ''}>${icon('plus')} เพิ่มของรางวัล</button>
      </div>
    </div>

    ${locked ? `
      <div class="lock-banner">
        ${icon('lock')}
        <div><strong>ข้อมูลรางวัลถูกล็อก</strong> — รอบนี้อยู่ในสถานะ “${esc(statusLabelText(round.status))}” ระบบล็อกข้อมูลเมื่อเริ่มเกมเพื่อป้องกันผลสุ่มเปลี่ยนแปลงระหว่างกิจกรรม</div>
      </div>` : ''}

    ${isPaused ? `
      <div class="lock-banner is-warning">
        ${icon('alert')}
        <div><strong>โหมดแก้ไขฉุกเฉิน</strong> — รอบนี้หยุดชั่วคราวอยู่ แก้ไขชื่อ รายละเอียด รูป และจำนวนรางวัลได้
        แต่เพิ่ม/ลบรายการรางวัลไม่ได้ และต้องกด “เล่นต่อ” ที่หน้า “รอบกิจกรรม” เมื่อแก้เสร็จ (ผู้เล่นเปิดลูกบอลไม่ได้ระหว่างนี้)</div>
      </div>` : ''}

    <div class="card card-pad mb-24" style="padding:18px 20px">
      <div class="flex justify-between items-center wrap gap-12">
        <div>
          <div class="flex items-center gap-8 wrap">${statusPill(round.status)}<strong style="font-family:var(--font-display);font-size:16px">${esc(round.name)}</strong></div>
          <p class="muted" style="font-size:12px;margin-top:4px">ลูกบอล ${formatNumber(round.totalBalls)} ลูก · รางวัล ${formatNumber(totalQty)} ชิ้น · แจกแล้ว ${formatNumber(awardedQty)} ชิ้น</p>
        </div>
        <div style="min-width:260px;flex:1;max-width:420px">${validation}</div>
      </div>
      ${isDraft ? `
        <div class="mt-16 flex gap-8 wrap">
          <button type="button" class="btn btn-gold btn-sm" data-act="start" ${canStart ? '' : 'disabled'}>${icon('play')} เริ่มเกมด้วยรอบนี้</button>
          ${!canStart ? `<span class="muted" style="font-size:11.5px;align-self:center">${totalQty < 1 ? 'ยังไม่มีรางวัล' : insufficient ? 'ลูกบอลไม่เพียงพอ' : ''}</span>` : ''}
        </div>` : ''}
    </div>

    ${prizes.length ? `
      <div class="prize-admin-list">
        ${prizes.map((p) => `
          <div class="prize-admin-row">
            <span class="par-img">${prizeImage(p)}</span>
            <div class="par-main">
              <div class="par-title">${esc(p.title)}</div>
              <div class="par-desc">${esc(p.description || 'ไม่มีรายละเอียด')}</div>
            </div>
            <div class="par-stats">
              <div class="par-stat"><div class="psl">กำหนด</div><div class="psv">${formatNumber(p.quantity)}</div></div>
              <div class="par-stat"><div class="psl">แจกแล้ว</div><div class="psv">${formatNumber(p.awarded)}</div></div>
              <div class="par-stat"><div class="psl">คงเหลือ</div><div class="psv gold">${formatNumber(Math.max(0, p.quantity - p.awarded))}</div></div>
            </div>
            <div class="par-actions">
              <button type="button" class="btn btn-ghost btn-sm btn-icon-only" data-act="edit-prize" data-id="${esc(p.id)}" title="แก้ไขรางวัล" aria-label="แก้ไขรางวัล" ${canEdit ? '' : 'disabled'}>${icon('edit')}</button>
              <button type="button" class="btn btn-danger btn-sm btn-icon-only" data-act="delete-prize" data-id="${esc(p.id)}" title="ลบรางวัล (เฉพาะรอบฉบับร่าง)" aria-label="ลบรางวัล" ${isDraft ? '' : 'disabled'}>${icon('trash')}</button>
            </div>
          </div>`).join('')}
      </div>` : `
      <div class="admin-empty">
        <div class="ae-icon">${icon('gift')}</div>
        <p>ยังไม่มีของรางวัลในรอบนี้</p>
        ${isDraft ? `<button type="button" class="btn btn-primary btn-sm mt-16" data-act="add-prize">${icon('plus')} เพิ่มของรางวัลชิ้นแรก</button>` : ''}
      </div>`}`;

  const select = viewEl.querySelector('#prize-round-select');
  select?.addEventListener('change', () => {
    prizeRoundId = select.value;
    route();
  });
  viewEl.querySelector('#btn-add-prize')?.addEventListener('click', () => openPrizeForm(round));
  viewEl.querySelectorAll('[data-act]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const act = btn.dataset.act;
      if (act === 'detail') openRoundDetail(round.id);
      if (act === 'start') startRoundFlow(round.id);
      if (act === 'add-prize') openPrizeForm(round);
      if (act === 'edit-prize') {
        const prize = prizes.find((p) => p.id === btn.dataset.id);
        if (prize) openPrizeForm(round, prize);
      }
      if (act === 'delete-prize') deletePrizeFlow(round, prizes.find((p) => p.id === btn.dataset.id));
    });
  });
}

function statusLabelText(status) {
  return { DRAFT: 'ฉบับร่าง', READY: 'พร้อมเริ่ม', ACTIVE: 'กำลังเปิด', PAUSED: 'หยุดชั่วคราว', PRIZES_EXHAUSTED: 'รางวัลหมด', COMPLETED: 'สิ้นสุดแล้ว' }[status] || status;
}

function openPrizeForm(round, prize = null) {
  const isPausedEdit = round.status === 'PAUSED' && !!prize;
  if (round.status !== 'DRAFT' && !isPausedEdit) {
    toast('เพิ่มหรือแก้ไขรางวัลได้เฉพาะรอบฉบับร่าง หรือแก้ไขรางวัลเดิมระหว่างหยุดชั่วคราวเท่านั้น', 'error');
    return;
  }
  const isEdit = !!prize;
  let imageUrl = prize?.imageUrl || '';
  const absoluteUrl = (src) => {
    try { return new URL(src, location.href).href; } catch { return src; }
  };

  const m = createModal({
    title: isEdit ? 'แก้ไขของรางวัล' : 'เพิ่มของรางวัล',
    subtitle: `รอบ: ${round.name}${isPausedEdit ? ' • โหมดแก้ไขฉุกเฉิน' : ''}`,
    size: 'wide',
    body: `
      <form id="prize-form" novalidate>
        ${isPausedEdit ? `
          <div class="validation-box danger" style="margin-bottom:14px">
            <div class="vb-row"><span>โหมดแก้ไขฉุกเฉิน</span><strong>รอบกำลังดำเนินกิจกรรม</strong></div>
            <div>รอบนี้หยุดชั่วคราวอยู่ การแก้ “จำนวน” จะปรับลูกบอลที่ยังไม่เปิดให้สอดคล้องกันอัตโนมัติ
            และทุกการแก้ไขจะถูกบันทึกใน Audit Log</div>
          </div>` : ''}
        <div class="prize-form-layout">
          <div class="field" style="grid-column:1/-1">
            <label for="pf-title">ชื่อของรางวัล <span style="color:var(--danger)">*</span></label>
            <input class="input" id="pf-title" maxlength="120" placeholder="เช่น บัตรของขวัญ 1,000 บาท" value="${esc(prize?.title || '')}" required>
          </div>
          <div class="field">
            <label for="pf-qty">จำนวนรางวัล <span style="color:var(--danger)">*</span></label>
            <input class="input" id="pf-qty" type="number" min="${isPausedEdit ? Math.max(1, Number(prize.awarded) || 0) : 1}" step="1" value="${esc(String(prize?.quantity || 1))}" required>
            <span class="hint">1 ชิ้น = อยู่ในลูกบอล 1 ลูก${isPausedEdit ? ` • แจกไปแล้ว ${formatNumber(prize.awarded)} ชิ้น (ลดต่ำกว่านี้ไม่ได้)` : ''}</span>
          </div>
          <div class="field">
            <span class="field-label">ยอดรวมสะสม</span>
            <div class="validation-box" id="pf-total">—</div>
          </div>
          <div class="field" style="grid-column:1/-1">
            <label for="pf-desc">รายละเอียด</label>
            <textarea class="textarea" id="pf-desc" maxlength="300" placeholder="รายละเอียดของรางวัล (ไม่บังคับ)">${esc(prize?.description || '')}</textarea>
          </div>
          <div class="field" style="grid-column:1/-1">
            <span class="field-label">รูปภาพของรางวัล</span>
            <div class="image-upload">
              <div class="iu-preview" id="pf-preview">
                ${imageUrl ? `<img src="${esc(imageUrl)}" alt="ตัวอย่างรูป">` : icon('image')}
              </div>
              <div class="iu-controls">
                <input class="file-input" id="pf-file" type="file" accept="image/*">
                <span class="hint">อัปโหลดรูปจากมือถือหรือคอมพิวเตอร์ ระบบจะย่อและบีบอัดรูปให้อัตโนมัติก่อนบันทึก</span>
                <span class="hint" id="pf-size"></span>
                <div class="preset-grid">
                  ${PRESET_IMAGES.map((src) => `<button type="button" class="preset-thumb ${imageUrl === absoluteUrl(src) ? 'is-selected' : ''}" data-src="${esc(src)}" title="ใช้รูปตัวอย่าง"><img src="${esc(src)}" alt=""></button>`).join('')}
                </div>
              </div>
            </div>
          </div>
        </div>
        <div class="form-note hidden" id="pf-error"></div>
      </form>`,
    footer: `
      <button type="button" class="btn btn-ghost" data-act="cancel">ยกเลิก</button>
      <button type="button" class="btn btn-primary" data-act="save">${icon('check')} ${isEdit ? 'บันทึกการแก้ไข' : 'เพิ่มของรางวัล'}</button>`
  });

  const preview = m.modal.querySelector('#pf-preview');
  const totalBox = m.modal.querySelector('#pf-total');
  const qtyInput = m.modal.querySelector('#pf-qty');
  const errBox = m.modal.querySelector('#pf-error');

  const updateTotal = () => {
    const q = Number(qtyInput.value) || 0;
    const otherTotal = Math.max(0, Number(round.totalPrizes || 0) - (prize ? Number(prize.quantity || 0) : 0));
    const grand = otherTotal + q;
    const awarded = isPausedEdit ? Number(prize.awarded) || 0 : 0;
    totalBox.className = 'validation-box ok';
    totalBox.innerHTML = `รางวัลชิ้นนี้ <strong>${formatNumber(q)}</strong> ชิ้น${isPausedEdit ? ` (แจกแล้ว ${formatNumber(awarded)})` : ''} — รวมทุกรายการ <strong>${formatNumber(grand)}</strong> / ${formatNumber(round.totalBalls)} ลูก`;
    if (isPausedEdit && q < awarded) {
      totalBox.className = 'validation-box danger';
      totalBox.innerHTML = `จำนวนต้องไม่น้อยกว่าที่แจกไปแล้ว <strong>${formatNumber(awarded)}</strong> ชิ้น`;
    } else if (grand > Number(round.totalBalls)) {
      totalBox.className = 'validation-box danger';
      totalBox.innerHTML = `รางวัลรวม ${formatNumber(grand)} ชิ้น เกินลูกบอล ${formatNumber(round.totalBalls)} ลูก — กรุณาลดจำนวนหรือเพิ่มลูกบอล`;
    }
  };
  qtyInput.addEventListener('input', updateTotal);
  updateTotal();

  m.modal.querySelectorAll('.preset-thumb').forEach((btn) => {
    btn.addEventListener('click', () => {
      imageUrl = absoluteUrl(btn.dataset.src);
      m.modal.querySelectorAll('.preset-thumb').forEach((b) => b.classList.toggle('is-selected', b === btn));
      preview.innerHTML = `<img src="${esc(imageUrl)}" alt="ตัวอย่างรูป">`;
      const sizeHint = m.modal.querySelector('#pf-size');
      if (sizeHint) sizeHint.textContent = '';
    });
  });

  m.modal.querySelector('#pf-file').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!String(file.type || '').startsWith('image/')) { showPrizeError('กรุณาเลือกไฟล์รูปภาพเท่านั้น'); return; }
    const saveBtn = m.modal.querySelector('[data-act="save"]');
    const sizeHint = m.modal.querySelector('#pf-size');
    saveBtn.disabled = true;
    if (sizeHint) sizeHint.textContent = 'กำลังย่อและบีบอัดรูป…';
    try {
      const small = await shrinkImage(file);
      imageUrl = small.dataUrl;
      preview.innerHTML = `<img src="${esc(imageUrl)}" alt="ตัวอย่างรูป">`;
      if (sizeHint) {
        const kb = Math.max(1, Math.round(small.bytes / 1024));
        sizeHint.textContent = `รูปพร้อมบันทึก: ${small.width}×${small.height} px • ${kb} KB`;
      }
      m.modal.querySelectorAll('.preset-thumb').forEach((b) => b.classList.remove('is-selected'));
    } catch {
      imageUrl = '';
      if (sizeHint) sizeHint.textContent = '';
      showPrizeError('ไม่สามารถอ่านไฟล์รูปภาพนี้ได้ ลองบันทึกเป็น JPG แล้วอัปโหลดใหม่');
    } finally {
      saveBtn.disabled = false;
    }
  });

  function showPrizeError(msg) {
    errBox.classList.remove('hidden');
    errBox.style.borderColor = 'rgba(255,107,107,.4)';
    errBox.style.background = 'rgba(255,107,107,.08)';
    errBox.style.color = '#ffcaca';
    errBox.innerHTML = `${icon('alert')}<span>${esc(msg)}</span>`;
  }

  m.modal.querySelector('[data-act="cancel"]').addEventListener('click', m.close);
  m.modal.querySelector('[data-act="save"]').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const title = m.modal.querySelector('#pf-title').value.trim();
    const quantity = Number(qtyInput.value);
    const description = m.modal.querySelector('#pf-desc').value.trim();
    const image = String(imageUrl || '').trim();
    if (title.length < 2) { showPrizeError('กรุณากรอกชื่อรางวัลอย่างน้อย 2 ตัวอักษร'); return; }
    if (!Number.isInteger(quantity) || quantity < 1) { showPrizeError('จำนวนรางวัลต้องเป็นจำนวนเต็มตั้งแต่ 1 ชิ้นขึ้นไป'); return; }
    if (isPausedEdit && quantity < (Number(prize.awarded) || 0)) {
      showPrizeError(`จำนวนรางวัลต้องไม่น้อยกว่าที่แจกไปแล้ว ${formatNumber(prize.awarded)} ชิ้น`);
      return;
    }
    const otherTotal = Math.max(0, Number(round.totalPrizes || 0) - (prize ? Number(prize.quantity || 0) : 0));
    if (otherTotal + quantity > Number(round.totalBalls)) {
      showPrizeError(`รางวัลรวม ${formatNumber(otherTotal + quantity)} ชิ้น เกินจำนวนลูกบอล ${formatNumber(round.totalBalls)} ลูก — กรุณาลดจำนวนรางวัลหรือเพิ่มลูกบอลก่อน`);
      return;
    }
    const okImageRef = /^https?:\/\//i.test(image) || image.startsWith('data:image/');
    if (image && !okImageRef) { showPrizeError('กรุณาแนบรูปหรือใช้ลิงก์รูปภาพที่ขึ้นต้นด้วย http:// หรือ https://'); return; }

    if (isPausedEdit) {
      const ok = await confirmDialog({
        title: 'ยืนยันการแก้ไขฉุกเฉิน',
        message: `รอบ “${esc(round.name)}” กำลังดำเนินกิจกรรมอยู่ (หยุดชั่วคราว)<br>ต้องการบันทึกการแก้ไขรางวัล “${esc(title)}” จำนวน ${formatNumber(quantity)} ชิ้น หรือไม่?<br><span style="opacity:.75">การแก้ไขจะถูกบันทึกใน Audit Log และมีผลกับลูกบอลที่ยังไม่เปิด</span>`,
        confirmText: 'ยืนยันแก้ไข'
      });
      if (!ok) return;
    }

    btn.disabled = true;
    let finalImage = image;
    let uploaded = '';
    try {
      if (image.startsWith('data:image/')) {
        btn.innerHTML = '<span class="spinner" style="width:16px;height:16px;border-width:2px"></span> กำลังอัปโหลดรูป…';
        finalImage = await Data.uploadPrizeImage(image);
        uploaded = finalImage;
      }
      btn.innerHTML = '<span class="spinner" style="width:16px;height:16px;border-width:2px"></span> กำลังบันทึก…';
      await Data.savePrize({ id: prize?.id || null, roundId: round.id, title, description, imageUrl: finalImage || null, quantity });
      toast(isPausedEdit ? 'บันทึกการแก้ไขฉุกเฉินแล้ว' : isEdit ? 'บันทึกการแก้ไขรางวัลแล้ว' : 'เพิ่มของรางวัลแล้ว', 'success');
      m.close();
      route();
    } catch (err) {
      if (uploaded && typeof Data.deletePrizeImage === 'function') {
        Data.deletePrizeImage(uploaded).catch(() => { /* เก็บกวาดไฟล์ที่ไม่ถูกใช้ */ });
      }
      btn.disabled = false;
      btn.innerHTML = `${icon('check')} ${isEdit ? 'บันทึกการแก้ไข' : 'เพิ่มของรางวัล'}`;
      showPrizeError(friendlyError(err));
    }
  });
}

async function deletePrizeFlow(round, prize) {
  if (!prize) return;
  const ok = await confirmDialog({
    title: 'ลบของรางวัล',
    message: `ต้องการลบ "${esc(prize.title)}" ออกจากรอบนี้หรือไม่?`,
    confirmText: 'ลบรางวัล',
    danger: true
  });
  if (!ok) return;
  try {
    await Data.deletePrize(prize.id);
    toast('ลบของรางวัลแล้ว', 'success');
    route();
  } catch (err) {
    toast(friendlyError(err), 'error');
  }
}

/* ============================================================
   WINNERS
   ============================================================ */
async function renderWinners(seq) {
  const [list, winners] = await Promise.all([Data.listRounds(), Data.listWinners({})]);
  if (seq !== navSeq) return;
  rounds = list;
  winnersData = winners;

  viewEl.innerHTML = `
    <div class="admin-section-head">
      <div>
        <h2>ประวัติผู้ได้รับรางวัล</h2>
        <p>ผู้โชคดีทั้งหมด ${formatNumber(winners.length)} คน จากทุกรอบกิจกรรม</p>
      </div>
      <div class="head-actions">
        <button type="button" class="btn btn-outline-gold btn-sm" id="btn-export-winners">${icon('download')} ส่งออก CSV</button>
      </div>
    </div>

    <div class="admin-toolbar">
      <div class="toolbar-left">
        <input class="input" id="winner-search" type="search" placeholder="ค้นหาชื่อ / อีเมล / รางวัล…" style="min-width:260px" aria-label="ค้นหาผู้โชคดี">
        <select class="select" id="winner-round-filter" style="min-width:210px" aria-label="กรองตามรอบ">
          <option value="">ทุกรอบกิจกรรม</option>
          ${rounds.map((r) => `<option value="${esc(r.id)}">${esc(r.name)}</option>`).join('')}
        </select>
      </div>
      <div class="toolbar-right">
        <span class="admin-id-badge" id="winner-count">${formatNumber(winners.length)} รายการ</span>
      </div>
    </div>

    <div class="table-wrap">
      <table class="data">
        <thead>
          <tr>
            <th style="width:56px">ลำดับ</th>
            <th>ผู้ได้รับรางวัล</th>
            <th>ของรางวัล</th>
            <th>รอบกิจกรรม</th>
            <th>ลูกบอล</th>
            <th>วันเวลา</th>
          </tr>
        </thead>
        <tbody id="winners-tbody"></tbody>
      </table>
    </div>`;

  const search = viewEl.querySelector('#winner-search');
  const filter = viewEl.querySelector('#winner-round-filter');
  const renderRows = () => renderWinnerRows(search.value, filter.value);
  search.addEventListener('input', debounce(renderRows, 180));
  filter.addEventListener('change', renderRows);
  renderRows();

  viewEl.querySelector('#btn-export-winners').addEventListener('click', () => {
    const rows = filteredWinners(search.value, filter.value);
    if (!rows.length) { toast('ไม่มีข้อมูลสำหรับส่งออก', 'error'); return; }
    exportWinnersCSV(rows);
  });
}

function filteredWinners(query = '', roundId = '') {
  const q = String(query).trim().toLowerCase();
  return winnersData
    .filter((w) => !roundId || w.roundId === roundId)
    .filter((w) => !q || [w.userName, w.userEmail, w.prizeTitle, w.roundName].some((v) => String(v).toLowerCase().includes(q)));
}

function renderWinnerRows(query, roundId) {
  const tbody = document.getElementById('winners-tbody');
  if (!tbody) return;
  const rows = filteredWinners(query, roundId);
  const count = document.getElementById('winner-count');
  if (count) count.textContent = `${formatNumber(rows.length)} รายการ`;
  tbody.innerHTML = rows.length
    ? rows.map((w, i) => `
      <tr>
        <td class="num muted">${i + 1}</td>
        <td>
          <div class="flex items-center gap-8">
            ${avatarHTML({ name: w.userName, avatarUrl: w.avatarUrl }, 'avatar-sm')}
            <div style="min-width:0">
              <div style="color:var(--ink);font-weight:600;font-size:13.5px">${esc(w.userName)}</div>
              <div class="muted" style="font-size:11px">${esc(w.userEmail)}</div>
            </div>
          </div>
        </td>
        <td>
          <div class="flex items-center gap-8">
            <span style="width:30px;height:30px;flex:none;display:grid;place-items:center">${prizeImage({ imageUrl: w.prizeImageUrl, title: w.prizeTitle })}</span>
            <span class="gold" style="font-weight:600;font-size:13px">${esc(w.prizeTitle)}</span>
          </div>
        </td>
        <td style="font-size:12.5px">${esc(w.roundName)}</td>
        <td class="num">#${esc(String(w.ballNumber))}</td>
        <td style="font-size:12px;white-space:nowrap">${esc(formatDate(w.wonAt))}</td>
      </tr>`).join('')
    : `<tr><td colspan="6"><div class="table-empty">ไม่พบข้อมูลผู้ได้รับรางวัลตามเงื่อนไขที่ค้นหา</div></td></tr>`;
  hydrateIcons(tbody);
}

function exportWinnersCSV(rows) {
  const data = [
    ['ลำดับ', 'ชื่อผู้ได้รับรางวัล', 'อีเมล', 'ของรางวัล', 'รอบกิจกรรม', 'ลูกบอลหมายเลข', 'วันและเวลา'],
    ...rows.map((w, i) => [i + 1, w.userName, w.userEmail, w.prizeTitle, w.roundName, w.ballNumber, formatDate(w.wonAt)])
  ];
  csvDownload(`hr-star-gift-winners-${dateStamp()}.csv`, data);
  toast(`ส่งออกผู้โชคดี ${formatNumber(rows.length)} รายการแล้ว`, 'success');
}

/* ============================================================
   PLAYERS
   ============================================================ */
async function renderPlayers(seq) {
  playersData = await Data.listPlayers();
  if (seq !== navSeq) return;

  viewEl.innerHTML = `
    <div class="admin-section-head">
      <div>
        <h2>ผู้เล่นทั้งหมด</h2>
        <p>ผู้ที่เคยเข้าสู่ระบบและร่วมกิจกรรม ${formatNumber(playersData.length)} บัญชี</p>
      </div>
      <div class="head-actions">
        <button type="button" class="btn btn-outline-gold btn-sm" id="btn-export-players">${icon('download')} ส่งออก CSV</button>
      </div>
    </div>

    <div class="admin-toolbar">
      <div class="toolbar-left">
        <input class="input" id="player-search" type="search" placeholder="ค้นหาชื่อหรืออีเมล…" style="min-width:260px" aria-label="ค้นหาผู้เล่น">
      </div>
      <div class="toolbar-right">
        <span class="admin-id-badge" id="player-count">${formatNumber(playersData.length)} บัญชี</span>
      </div>
    </div>

    <div class="table-wrap">
      <table class="data">
        <thead>
          <tr>
            <th style="width:56px">ลำดับ</th>
            <th>ผู้เล่น</th>
            <th>อีเมล</th>
            <th>เล่น (ครั้ง)</th>
            <th>ได้รับรางวัล</th>
            <th>เข้าสู่ระบบล่าสุด</th>
          </tr>
        </thead>
        <tbody id="players-tbody"></tbody>
      </table>
    </div>`;

  const search = viewEl.querySelector('#player-search');
  search.addEventListener('input', debounce(() => renderPlayerRows(search.value), 180));
  renderPlayerRows('');
  viewEl.querySelector('#btn-export-players').addEventListener('click', () => {
    const rows = filterPlayers(search.value);
    if (!rows.length) { toast('ไม่มีข้อมูลสำหรับส่งออก', 'error'); return; }
    csvDownload(`hr-star-gift-players-${dateStamp()}.csv`, [
      ['ลำดับ', 'ชื่อ', 'อีเมล', 'จำนวนครั้งที่เล่น', 'จำนวนรางวัล', 'เข้าสู่ระบบล่าสุด'],
      ...rows.map((p, i) => [i + 1, p.name, p.email, p.plays, p.wins, p.lastLoginAt ? formatDate(p.lastLoginAt) : '—'])
    ]);
    toast(`ส่งออกผู้เล่น ${formatNumber(rows.length)} บัญชีแล้ว`, 'success');
  });
}

function filterPlayers(query = '') {
  const q = String(query).trim().toLowerCase();
  return playersData.filter((p) => !q || [p.name, p.email].some((v) => String(v).toLowerCase().includes(q)));
}

function renderPlayerRows(query) {
  const tbody = document.getElementById('players-tbody');
  if (!tbody) return;
  const rows = filterPlayers(query);
  const count = document.getElementById('player-count');
  if (count) count.textContent = `${formatNumber(rows.length)} บัญชี`;
  tbody.innerHTML = rows.length
    ? rows.map((p, i) => `
      <tr>
        <td class="num muted">${i + 1}</td>
        <td>
          <div class="flex items-center gap-8">
            ${avatarHTML(p, 'avatar-sm')}
            <span style="color:var(--ink);font-weight:600;font-size:13.5px">${esc(p.name)}</span>
          </div>
        </td>
        <td style="font-size:12.5px">${esc(p.email)}</td>
        <td class="num">${formatNumber(p.plays)}</td>
        <td class="num ${p.wins > 0 ? 'gold' : ''}">${formatNumber(p.wins)}</td>
        <td style="font-size:12px;white-space:nowrap">${p.lastLoginAt ? esc(formatDate(p.lastLoginAt)) : '—'}</td>
      </tr>`).join('')
    : `<tr><td colspan="6"><div class="table-empty">ไม่พบผู้เล่นตามเงื่อนไขที่ค้นหา</div></td></tr>`;
  hydrateIcons(tbody);
}

/* ============================================================
   SETTINGS
   ============================================================ */
async function renderSettings(seq) {
  const [settings, logs] = await Promise.all([Data.getSettings(), Data.getAuditLogs()]);
  if (seq !== navSeq) return;
  settingsData = settings;
  auditData = logs;

  const canManage = !!settings.isPrimary;
  const myEmail = String(session?.user?.email || settings.you?.email || '').toLowerCase();
  const modeLabel = {
    all: 'อนุญาตทุกบัญชี Google',
    kku: 'เฉพาะบัญชี @kku.ac.th',
    allowlist: 'เฉพาะอีเมลในรายการอนุญาต'
  }[settings.accessMode] || settings.accessMode;
  const adminRows = (settings.admins || []).map((a) => {
    const rowEmail = String(a.email || '').toLowerCase();
    const isPrimaryRow = !!a.isPrimary || rowEmail === 'pongka@kku.ac.th';
    const canRemove = canManage && !isPrimaryRow && rowEmail !== myEmail;
    return `
      <div class="flex items-center gap-8" style="padding:9px 0;border-bottom:1px solid rgba(160,185,255,.07)">
        <span class="admin-id-badge">${icon('shield')} ADMIN</span>
        <div class="min-w-0" style="flex:1">
          <div style="font-size:13px;color:var(--ink-2)">${esc(a.email)}</div>
          ${a.name ? `<div class="muted" style="font-size:11px">${esc(a.name)}</div>` : ''}
        </div>
        ${isPrimaryRow
          ? '<span class="muted" style="font-size:10.5px;white-space:nowrap">ผู้ดูแลหลัก</span>'
          : canRemove
            ? `<button type="button" class="btn btn-danger btn-sm btn-icon-only" data-remove-admin="${esc(a.id)}" data-email="${esc(a.email)}" title="ถอดผู้ดูแล" aria-label="ถอดผู้ดูแล">${icon('trash')}</button>`
            : ''}
      </div>`;
  }).join('');

  viewEl.innerHTML = `
    <div class="admin-section-head">
      <div>
        <h2>ตั้งค่าการเข้าเล่น</h2>
        <p>กำหนดว่าใครสามารถเข้าร่วมกิจกรรมได้ — การตรวจสอบจริงเกิดขึ้นที่ระบบส่วนกลาง</p>
      </div>
    </div>

    <div class="settings-grid">
      ${canManage ? `
      <div class="card settings-card">
        <h3>สิทธิ์การเข้าเล่น</h3>
        <p class="settings-desc">ค่าเริ่มต้นคืออนุญาตเฉพาะอีเมล @kku.ac.th — บัญชีผู้ดูแลระบบเข้าได้เสมอ</p>
        <form id="settings-form">
          <div class="radio-cards">
            <label class="radio-card">
              <input type="radio" name="accessMode" value="all" ${settings.accessMode === 'all' ? 'checked' : ''}>
              <span><span class="rc-label">อนุญาตทุกบัญชี Google</span><span class="rc-hint d-block">ใครมีบัญชี Google ก็เข้าเล่นได้</span></span>
            </label>
            <label class="radio-card">
              <input type="radio" name="accessMode" value="kku" ${settings.accessMode === 'kku' ? 'checked' : ''}>
              <span><span class="rc-label">เฉพาะบัญชี @kku.ac.th</span><span class="rc-hint">แนะนำสำหรับกิจกรรมภายในมหาวิทยาลัย</span></span>
            </label>
            <label class="radio-card">
              <input type="radio" name="accessMode" value="allowlist" ${settings.accessMode === 'allowlist' ? 'checked' : ''}>
              <span><span class="rc-label">เฉพาะอีเมลในรายการอนุญาต</span><span class="rc-hint">เพิ่มอีเมลที่ต้องการด้านล่าง</span></span>
            </label>
          </div>

          <div class="field mt-16" id="allowlist-field" style="${settings.accessMode === 'allowlist' ? '' : 'display:none'}">
            <label for="allowlist">รายชื่ออีเมลที่อนุญาต</label>
            <textarea class="textarea" id="allowlist" placeholder="email1@kku.ac.th&#10;email2@kku.ac.th">${esc((settings.allowlist || []).join('\n'))}</textarea>
            <span class="hint">หนึ่งอีเมลต่อบรรทัด หรือคั่นด้วยเครื่องหมายจุลภาค</span>
          </div>

          <div class="form-note mt-16">
            ${icon('info')}
            <span>การเปลี่ยนสิทธิ์มีผลกับการเข้าสู่ระบบครั้งถัดไปของผู้เล่น</span>
          </div>

          <button type="submit" class="btn btn-primary mt-16" id="btn-save-settings">${icon('check')} บันทึกการตั้งค่า</button>
        </form>
      </div>` : `
      <div class="card settings-card">
        <h3>สิทธิ์การเข้าเล่น</h3>
        <p class="settings-desc">สถานะปัจจุบัน: <strong style="color:var(--gold)">${esc(modeLabel)}</strong></p>
        ${settings.accessMode === 'allowlist' ? `
          <div class="field mt-16">
            <span class="field-label">รายชื่ออีเมลที่อนุญาต (${formatNumber((settings.allowlist || []).length)})</span>
            <div class="form-note" style="max-height:180px;overflow:auto;white-space:pre-wrap">${esc((settings.allowlist || []).join('\n') || 'ยังไม่มีรายชื่อ')}</div>
          </div>` : ''}
        <div class="form-note mt-16">
          ${icon('lock')}
          <span>เฉพาะผู้ดูแลหลักเท่านั้นที่แก้ไขการตั้งค่าการเข้าเล่นและจัดการรายชื่อผู้ดูแลได้</span>
        </div>
      </div>`}

      <div style="display:grid;gap:18px">
        <div class="card settings-card">
          <h3>ผู้ดูแลระบบ</h3>
          <p class="settings-desc">สิทธิ์ Admin ถูกตรวจสอบจากระบบส่วนกลางทุกครั้งที่เรียกใช้ฟังก์ชัน</p>
          ${adminRows || '<div class="table-empty">ยังไม่มีรายชื่อผู้ดูแล</div>'}
          ${canManage ? `
            <form id="add-admin-form" class="mt-16">
              <div class="field">
                <label for="new-admin-email">เพิ่มผู้ดูแล (อีเมล Google)</label>
                <input class="input" id="new-admin-email" type="email" placeholder="name@kku.ac.th" autocomplete="off" required>
              </div>
              <div class="field mt-8">
                <label for="new-admin-name">ชื่อที่แสดง (ไม่บังคับ)</label>
                <input class="input" id="new-admin-name" maxlength="255" placeholder="ชื่อ-นามสกุล" autocomplete="off">
              </div>
              <button type="submit" class="btn btn-primary btn-sm mt-8" id="btn-add-admin">${icon('plus')} เพิ่มผู้ดูแล</button>
            </form>` : `
            <div class="form-note mt-16">${icon('info')}<span>การเพิ่ม/ถอดผู้ดูแลทำได้เฉพาะผู้ดูแลหลักเท่านั้น</span></div>`}
        </div>

        <div class="card settings-card">
          <h3>บันทึกการใช้งานของ Admin</h3>
          <p class="settings-desc">Audit Log ล่าสุด — เพื่อการตรวจสอบย้อนหลัง</p>
          <div class="audit-list">
            ${logs.length ? logs.slice(0, 40).map((l) => `
              <div class="audit-row">
                <span class="ar-dot"></span>
                <div class="ar-main">
                  <div class="ar-detail">${esc(l.detail)}</div>
                  <div class="ar-meta">${esc(l.actorEmail)} · ${esc(formatDate(l.at))}</div>
                </div>
              </div>`).join('') : '<div class="table-empty">ยังไม่มีบันทึก</div>'}
          </div>
        </div>

        ${isDemo ? `
        <div class="card settings-card danger-zone">
          <h3>จัดการข้อมูล</h3>
          <p class="settings-desc">การรีเซ็ตจะสร้างข้อมูลเริ่มต้นใหม่ทั้งหมดในเบราว์เซอร์นี้ (รอบ รางวัล ผู้เล่น และผู้โชคดีจะกลับเป็นค่าเริ่มต้น)</p>
          <button type="button" class="btn btn-danger btn-sm" id="btn-reset-demo">${icon('refresh')} รีเซ็ตข้อมูล</button>
        </div>` : ''}
      </div>
    </div>`;

  const form = viewEl.querySelector('#settings-form');
  form?.addEventListener('change', (e) => {
    if (e.target.name === 'accessMode') {
      const allowField = viewEl.querySelector('#allowlist-field');
      allowField.style.display = e.target.value === 'allowlist' ? '' : 'none';
    }
  });

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = viewEl.querySelector('#btn-save-settings');
    const mode = form.querySelector('input[name="accessMode"]:checked')?.value;
    const allowlist = viewEl.querySelector('#allowlist')?.value || '';
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner" style="width:16px;height:16px;border-width:2px"></span> กำลังบันทึก…';
    try {
      await Data.updateSettings({ accessMode: mode, allowlist });
      toast('บันทึกการตั้งค่าแล้ว', 'success');
      route();
    } catch (err) {
      btn.disabled = false;
      btn.innerHTML = `${icon('check')} บันทึกการตั้งค่า`;
      toast(friendlyError(err), 'error', 'บันทึกไม่สำเร็จ');
    }
  });

  viewEl.querySelector('#add-admin-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = viewEl.querySelector('#btn-add-admin');
    const email = viewEl.querySelector('#new-admin-email').value.trim();
    const name = viewEl.querySelector('#new-admin-name').value.trim();
    if (!email) { toast('กรุณากรอกอีเมลผู้ดูแล', 'error'); return; }
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner" style="width:16px;height:16px;border-width:2px"></span> กำลังเพิ่ม…';
    try {
      await Data.addAdmin({ email, name });
      toast(`เพิ่มผู้ดูแล ${email} แล้ว`, 'success');
      route();
    } catch (err) {
      btn.disabled = false;
      btn.innerHTML = `${icon('plus')} เพิ่มผู้ดูแล`;
      toast(friendlyError(err), 'error', 'เพิ่มผู้ดูแลไม่สำเร็จ');
    }
  });

  viewEl.querySelectorAll('[data-remove-admin]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const adminId = btn.dataset.removeAdmin;
      const email = btn.dataset.email || '';
      const ok = await confirmDialog({
        title: 'ถอดผู้ดูแล',
        message: `ต้องการถอดสิทธิ์ผู้ดูแลของ ${email} หรือไม่? บัญชีนี้จะยังเล่นได้ตามปกติ แต่จะเข้าหน้าผู้ดูแลไม่ได้`,
        confirmText: 'ถอดสิทธิ์',
        danger: true
      });
      if (!ok) return;
      btn.disabled = true;
      try {
        await Data.removeAdmin(adminId);
        toast(`ถอดสิทธิ์ผู้ดูแล ${email} แล้ว`, 'success');
        route();
      } catch (err) {
        btn.disabled = false;
        toast(friendlyError(err), 'error', 'ถอดสิทธิ์ไม่สำเร็จ');
      }
    });
  });

  viewEl.querySelector('#btn-reset-demo')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'รีเซ็ตข้อมูล',
      message: 'ข้อมูลรอบ รางวัล ผู้เล่น และผู้โชคดีในเบราว์เซอร์นี้จะถูกสร้างใหม่ทั้งหมด',
      confirmText: 'รีเซ็ตข้อมูล',
      danger: true
    });
    if (!ok) return;
    try {
      await Data.resetDemoData();
      toast('รีเซ็ตข้อมูลแล้ว', 'success');
      window.location.reload();
    } catch (err) {
      toast(friendlyError(err), 'error');
    }
  });
}

/* ============================================================
   REALTIME
   ============================================================ */
function setupRealtime() {
  Data.subscribe((event) => {
    if (!['ball-opened', 'round-started', 'round-created', 'round-updated', 'round-completed', 'round-deleted', 'prize-saved', 'prize-deleted', 'settings-updated', 'state-changed', 'storage-sync', 'demo-reset', 'session'].includes(event?.type)) return;
    clearTimeout(realtimeTimer);
    realtimeTimer = setTimeout(() => {
      if (currentView === 'dashboard' || currentView === 'rounds' || currentView === 'winners' || currentView === 'players') {
        route();
      }
    }, 1200);
  });
}

/* ============================================================
   HELPERS
   ============================================================ */
function toLocalInput(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function dateStamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
}
