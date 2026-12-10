/* ============================================================
   HR Star Gift — home.js
   หน้าแรก: แสดงรอบที่เปิดอยู่ ของรางวัล และสถานะผู้ใช้
   ============================================================ */

import { initShell, renderHeaderUser, friendlyError } from './app.js';
import { Data } from './data.js';
import { getSession } from './auth.js';
import {
  esc, formatNumber, statusPill, orbSVG, prizeImage, toast,
  formatDate, hydrateIcons
} from './ui.js';

initShell();

const heroOrb = document.getElementById('hero-orb');
if (heroOrb) heroOrb.innerHTML = orbSVG({ stars: 7 });

let countdownTimer = null;

boot();

async function boot() {
  let session = null;
  try {
    session = await getSession();
  } catch { /* ignore */ }
  renderHeaderUser(document.getElementById('header-user'), session);
  renderCta(session, null);

  try {
    const state = await Data.getPublicGameState();
    renderHomeState(state, session);
    subscribeLive();
  } catch (err) {
    console.error(err);
    const section = document.getElementById('round-section');
    if (section) {
      section.innerHTML = `
        <div class="card card-pad text-center">
          <p class="muted">ไม่สามารถโหลดข้อมูลรอบกิจกรรมได้</p>
          <p class="mt-8" style="font-size:13px;color:var(--danger)">${esc(friendlyError(err))}</p>
          <button class="btn btn-ghost btn-sm mt-16" onclick="location.reload()">ลองอีกครั้ง</button>
        </div>`;
    }
    toast(friendlyError(err), 'error', 'โหลดข้อมูลไม่สำเร็จ');
  }
}

function renderCta(session, state) {
  const primary = document.getElementById('cta-primary');
  const label = document.getElementById('cta-label');
  if (!primary || !label) return;
  if (!session) {
    primary.href = 'login.html';
    label.textContent = 'เข้าสู่ระบบด้วย Google';
    return;
  }
  primary.href = 'player.html';
  label.textContent = 'เข้าสู่เกมของฉัน';
  primary.querySelector('svg')?.remove();
}

function renderHomeState(state, session) {
  const section = document.getElementById('round-section');
  const prizeSection = document.getElementById('prize-preview-section');
  if (!section) return;

  if (!state.round) {
    section.innerHTML = `
      <div class="card card-pad text-center" style="padding:48px 24px">
        <div style="font-size:40px;margin-bottom:8px">🌙</div>
        <h2 style="font-size:24px">ยังไม่มีรอบกิจกรรมที่เปิดอยู่</h2>
        <p class="muted mt-8">กรุณารอการประกาศจากกองทรัพยากรบุคคล หรือติดต่อผู้ดูแลระบบ</p>
        <a class="btn btn-outline-gold btn-sm mt-16" href="admin.html">สำหรับผู้ดูแลระบบ</a>
      </div>`;
    if (prizeSection) prizeSection.innerHTML = '';
    return;
  }

  const r = state.round;
  const isActive = r.status === 'ACTIVE';
  const isPaused = r.status === 'PAUSED';
  const exhausted = r.status === 'PRIZES_EXHAUSTED';
  const ready = r.status === 'DRAFT' || r.status === 'READY';
  const ballPct = r.totalBalls ? Math.round((r.openedBalls / r.totalBalls) * 100) : 0;
  const prizePct = r.totalPrizes ? Math.round((r.awardedPrizes / r.totalPrizes) * 100) : 0;

  document.getElementById('hero-balls').textContent = formatNumber(r.remainingBalls);
  document.getElementById('hero-prizes').textContent = formatNumber(r.remainingPrizes);

  renderCta(session, r);

  const statusNote = isActive
    ? 'กำลังเปิดให้ร่วมสนุก — เลือกลูกบอลดาวของคุณได้เลย'
    : isPaused
      ? 'กิจกรรมหยุดชั่วคราว ผู้ดูแลระบบกำลังแก้ไขข้อมูล กรุณารอสักครู่แล้วกลับมาใหม่'
      : exhausted
        ? 'รางวัลทั้งหมดถูกแจกเรียบร้อยแล้ว ขอบคุณทุกท่านที่ร่วมสนุก'
        : `รอบนี้ยังไม่เปิดให้เล่น (${r.status === 'DRAFT' ? 'ฉบับร่าง' : 'พร้อมเริ่ม'})`;

  section.innerHTML = `
    <div class="round-spotlight">
      <div class="rs-main">
        <div class="rs-statusline">
          ${statusPill(r.status)}
          <span class="muted" style="font-size:12.5px">
            ${esc(formatDate(r.startsAt, { withTime: false }))}${r.endsAt ? ` – ${esc(formatDate(r.endsAt, { withTime: false }))}` : ''}
          </span>
          ${isActive && r.endsAt ? `<span class="muted" style="font-size:12.5px">· เหลือเวลา <strong class="gold" data-countdown="${esc(r.endsAt)}">—</strong></span>` : ''}
        </div>
        <h2>${esc(r.name)}</h2>
        <p class="rs-desc">${esc(r.description || statusNote)}</p>

        <div class="rs-counters">
          <div class="rs-counter">
            <span class="rc-label"><span data-icon="ball" style="display:inline-flex;width:14px;height:14px"></span> ลูกบอลคงเหลือ</span>
            <span class="rc-value">${formatNumber(r.remainingBalls)} <small>/ ${formatNumber(r.totalBalls)} ลูก</small></span>
          </div>
          <div class="rs-counter">
            <span class="rc-label"><span data-icon="gift" style="display:inline-flex;width:14px;height:14px"></span> รางวัลคงเหลือ</span>
            <span class="rc-value">${formatNumber(r.remainingPrizes)} <small>/ ${formatNumber(r.totalPrizes)} ชิ้น</small></span>
          </div>
          <div class="rs-counter">
            <span class="rc-label"><span data-icon="crown" style="display:inline-flex;width:14px;height:14px"></span> ผู้โชคดีแล้ว</span>
            <span class="rc-value">${formatNumber(state.stats?.winners || 0)} <small>คน</small></span>
          </div>
        </div>

        <div style="margin-top:24px;display:grid;gap:10px;max-width:560px">
          <div class="flex justify-between" style="font-size:12px;color:var(--muted)">
            <span>ความคืบหน้าการเปิดลูกบอล</span><span>${ballPct}%</span>
          </div>
          <div class="progress"><span style="width:${ballPct}%"></span></div>
          <div class="flex justify-between" style="font-size:12px;color:var(--muted);margin-top:4px">
            <span>รางวัลที่แจกแล้ว</span><span>${prizePct}%</span>
          </div>
          <div class="progress"><span style="width:${prizePct}%"></span></div>
        </div>
      </div>

      <div class="rs-side">
        <div class="side-row"><span>จำนวนลูกบอลทั้งหมด</span><strong>${formatNumber(r.totalBalls)} ลูก</strong></div>
        <div class="side-row"><span>เปิดแล้ว</span><strong>${formatNumber(r.openedBalls)} ลูก</strong></div>
        <div class="side-row"><span>ผู้เข้าร่วมกิจกรรม</span><strong>${formatNumber(state.stats?.players || 0)} คน</strong></div>
        <div class="side-row"><span>รางวัลทั้งหมด</span><strong>${formatNumber(r.totalPrizes)} ชิ้น</strong></div>
        <div class="side-row"><span>สถานะ</span><strong>${esc(statusNote)}</strong></div>

        ${isActive
          ? `<a class="btn btn-primary btn-block mt-8" href="${session ? 'player.html' : 'login.html'}">
               <span data-icon="ball" style="display:inline-flex;width:18px;height:18px"></span>
               ${session ? 'เลือกเปิดลูกบอล' : 'เข้าสู่ระบบเพื่อเล่น'}
             </a>`
          : isPaused
            ? `<div class="form-note" style="border-color:rgba(255,190,90,.3);background:rgba(255,190,90,.08);color:#ffd9a3">
                 <span data-icon="pause" style="display:inline-flex;width:16px;height:16px"></span>
                 กิจกรรมหยุดชั่วคราว — กรุณารอการประกาศจากผู้ดูแลระบบ
               </div>`
            : exhausted
              ? `<div class="form-note" style="border-color:rgba(255,200,87,.3);background:rgba(255,200,87,.08);color:#ffe1a1">
                   <span data-icon="trophy" style="display:inline-flex;width:16px;height:16px"></span>
                   รางวัลทั้งหมดถูกแจกเรียบร้อยแล้ว
                 </div>`
              : `<button class="btn btn-ghost btn-block" disabled>ยังไม่เปิดให้เล่น</button>`}
        <a class="btn btn-ghost btn-sm btn-block" href="board.html">เปิดกระดานผู้โชคดี</a>
      </div>
    </div>`;

  renderPrizes(state);
  startCountdown();
  hydrateNewIcons(section);
}

function renderPrizes(state) {
  const section = document.getElementById('prize-preview-section');
  if (!section) return;
  const prizes = (state.prizes || []).filter((p) => p.remaining > 0).slice(0, 5);
  if (!prizes.length) { section.innerHTML = ''; return; }

  section.innerHTML = `
    <div class="section-head" style="margin-top:8px">
      <div>
        <span class="eyebrow">PRIZES</span>
        <h2 class="mt-8">ของรางวัลในรอบนี้</h2>
        <p>เหลือทั้งหมด ${formatNumber(state.round.remainingPrizes)} ชิ้น — ทุกลูกบอลมีโอกาสเท่ากัน</p>
      </div>
      <a class="btn btn-ghost btn-sm" href="board.html">
        <span data-icon="tv" style="display:inline-flex;width:16px;height:16px"></span> ดูผู้โชคดี
      </a>
    </div>
    <div class="prize-preview-grid">
      ${prizes.map((p) => `
        <article class="prize-preview">
          <div class="pp-img">${prizeImage(p)}</div>
          <div class="pp-body">
            <h3>${esc(p.title)}</h3>
            <p>${esc(p.description || '')}</p>
            <div class="pp-meta">
              <span class="pp-remain">เหลือ ${formatNumber(p.remaining)} ชิ้น</span>
              <span class="muted" style="font-size:12px">จาก ${formatNumber(p.quantity)} ชิ้น</span>
            </div>
          </div>
        </article>`).join('')}
    </div>`;
  hydrateNewIcons(section);
}

function startCountdown() {
  clearInterval(countdownTimer);
  const el = document.querySelector('[data-countdown]');
  if (!el) return;
  const end = new Date(el.dataset.countdown).getTime();
  const tick = () => {
    const diff = end - Date.now();
    if (diff <= 0) {
      el.textContent = 'สิ้นสุดแล้ว';
      clearInterval(countdownTimer);
      return;
    }
    const h = Math.floor(diff / 3600000);
    const m = Math.floor((diff % 3600000) / 60000);
    const s = Math.floor((diff % 60000) / 1000);
    el.textContent = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')} ชม.`;
  };
  tick();
  countdownTimer = setInterval(tick, 1000);
}

function hydrateNewIcons(root) {
  hydrateIcons(root);
}

function subscribeLive() {
  let t = null;
  Data.subscribe((event) => {
    if (!['ball-opened', 'round-started', 'round-created', 'round-updated', 'round-completed', 'settings-updated', 'state-changed', 'storage-sync', 'demo-reset'].includes(event?.type)) return;
    clearTimeout(t);
    t = setTimeout(async () => {
      try {
        const state = await Data.getPublicGameState();
        const session = await getSession();
        renderHomeState(state, session);
      } catch { /* ignore */ }
    }, 450);
  });
}
