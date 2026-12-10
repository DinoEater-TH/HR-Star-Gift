/* ============================================================
   HR Star Gift — board.js
   กระดานผู้โชคดี: อัปเดตเรียลไทม์ ไม่มีปุ่มควบคุมผู้ดูแล
   ============================================================ */

import { initShell, sound } from './app.js';
import { Data } from './data.js';
import {
  esc, formatNumber, orbSVG, prizeImage, formatDate, statusPill,
  icon, hydrateIcons, avatarHTML
} from './ui.js';

initShell();

const els = {
  round: document.getElementById('board-round'),
  stats: document.getElementById('board-stats'),
  latest: document.getElementById('board-latest'),
  winners: document.getElementById('board-winners'),
  ticker: document.getElementById('board-ticker'),
  time: document.getElementById('board-time'),
  date: document.getElementById('board-date'),
  flash: document.getElementById('board-flash')
};

let lastWinnerId = undefined;
let hasRendered = false;
let refreshTimer = null;

const TH_DAYS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];

startClock();
loadState(true);
setupRealtime();

/* ---------------------- นาฬิกา ---------------------- */
function startClock() {
  const tick = () => {
    const now = new Date();
    if (els.time) els.time.textContent = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    if (els.date) els.date.textContent = `วัน${TH_DAYS[now.getDay()]} ${formatDate(now.toISOString(), { withTime: false })}`;
  };
  tick();
  setInterval(tick, 15000);
}

/* ---------------------- โหลด / เรนเดอร์ ---------------------- */
async function loadState(initial = false) {
  try {
    const state = await Data.getPublicGameState();
    render(state, initial);
  } catch (err) {
    console.error(err);
    if (initial) {
      els.latest.innerHTML = `
        <div class="latest-empty">
          <h2>ไม่สามารถเชื่อมต่อข้อมูลได้</h2>
          <p>กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ตของจอนี้</p>
        </div>`;
    }
  }
}

function render(state, initial = false) {
  const r = state.round;
  if (!r) {
    els.round.innerHTML = `<h2>ยังไม่มีรอบกิจกรรม</h2>`;
    els.stats.innerHTML = '';
    els.latest.innerHTML = `
      <div class="latest-empty">
        <div class="le-orb">${orbSVG({ stars: 7 })}</div>
        <h2>ยังไม่มีรอบกิจกรรมที่เปิดอยู่</h2>
        <p>กรุณารอการประกาศจากกองทรัพยากรบุคคล</p>
      </div>`;
    els.winners.innerHTML = `<div class="bw-empty">ยังไม่มีผู้ได้รับรางวัล</div>`;
    setTicker('HR Star Gift · กองทรัพยากรบุคคล มหาวิทยาลัยขอนแก่น');
    return;
  }

  const exhausted = r.status === 'PRIZES_EXHAUSTED' || r.remainingPrizes <= 0;
  const winners = state.winners || [];
  const latest = winners[0] || null;
  const fresh = hasRendered && latest && latest.id !== lastWinnerId;

  els.round.innerHTML = `
    ${statusPill(r.status)}
    <h2>${esc(r.name)}</h2>
    <span class="muted" style="font-size:11.5px">${esc(formatDate(r.startsAt, { withTime: false }))}${r.endsAt ? ` – ${esc(formatDate(r.endsAt, { withTime: false }))}` : ''}</span>`;

  els.stats.innerHTML = `
    <div class="board-stat">
      <span class="bs-icon">${icon('ball')}</span>
      <div>
        <div class="bs-label">ลูกบอลคงเหลือ</div>
        <div class="bs-value">${formatNumber(exhausted ? 0 : state.stats.remainingBalls)}<small>ลูก</small></div>
      </div>
    </div>
    <div class="board-stat">
      <span class="bs-icon">${icon('gift')}</span>
      <div>
        <div class="bs-label">รางวัลคงเหลือ</div>
        <div class="bs-value">${formatNumber(state.stats.remainingPrizes)}<small>ชิ้น</small></div>
      </div>
    </div>
    <div class="board-stat">
      <span class="bs-icon">${icon('users')}</span>
      <div>
        <div class="bs-label">ผู้เข้าร่วมกิจกรรม</div>
        <div class="bs-value">${formatNumber(state.stats.players)}<small>คน</small></div>
      </div>
    </div>
    <div class="board-stat">
      <span class="bs-icon">${icon('crown')}</span>
      <div>
        <div class="bs-label">ผู้โชคดี</div>
        <div class="bs-value">${formatNumber(state.stats.winners)}<small>คน</small></div>
      </div>
    </div>`;

  if (exhausted) {
    els.latest.classList.remove('has-winner');
    els.latest.innerHTML = `
      <div class="exhausted-banner">
        <span class="eb-icon">${icon('trophy')}</span>
        <h2>รางวัลทั้งหมดถูกแจกเรียบร้อยแล้ว</h2>
        <p>รอบ "${esc(r.name)}" แจกของรางวัลครบ ${formatNumber(r.totalPrizes)} ชิ้น<br>ขอขอบคุณทุกท่านที่ร่วมสนุกกับ HR Star Gift</p>
      </div>`;
  } else if (latest) {
    els.latest.classList.add('has-winner');
    els.latest.innerHTML = `
      <div class="latest-winner ${fresh ? 'winner-in' : ''}">
        <span class="lw-badge">ผู้โชคดีล่าสุด</span>
        <div class="lw-name">${esc(latest.userName)}</div>
        <div class="lw-sub">ได้รับรางวัลจากลูกบอลหมายเลข ${esc(String(latest.ballNumber))}</div>
        <div class="lw-prize">
          <img src="${esc(latest.prizeImageUrl || 'assets/images/prizes/prize-default.svg')}" alt="${esc(latest.prizeTitle)}"
               onerror="this.src='assets/images/prizes/prize-default.svg'">
          <div class="lwp-info">
            <div class="lwp-label">ของรางวัล</div>
            <div class="lwp-name">${esc(latest.prizeTitle)}</div>
            <div class="lwp-meta">ประกาศเมื่อ ${esc(formatDate(latest.wonAt))}</div>
          </div>
        </div>
        <div class="lw-time">ขอแสดงความยินดี! กรุณาติดต่อเจ้าหน้าที่เพื่อรับรางวัล</div>
      </div>`;
    hydrateIcons(els.latest);
  } else {
    els.latest.classList.remove('has-winner');
    els.latest.innerHTML = `
      <div class="latest-empty">
        <div class="le-orb">${orbSVG({ stars: 7 })}</div>
        <h2>รอประกาศผู้โชคดีคนแรก</h2>
        <p>เลือกเปิดลูกบอลดาวแล้วผลรางวัลจะปรากฏบนกระดานนี้ทันที</p>
      </div>`;
  }

  els.winners.innerHTML = winners.length
    ? winners.slice(0, 12).map((w, i) => `
      <div class="bw-item ${fresh && i === 0 ? 'winner-in' : ''}">
        ${avatarHTML({ name: w.userName, avatarUrl: w.avatarUrl }, 'bw-avatar')}
        <div class="bw-info">
          <div class="bw-name">${esc(w.userName)}</div>
          <div class="bw-prize">ได้รับ <strong>${esc(w.prizeTitle)}</strong></div>
        </div>
        ${prizeImage({ imageUrl: w.prizeImageUrl, title: w.prizeTitle }, 'bw-thumb')}
      </div>`).join('')
    : `<div class="bw-empty">ยังไม่มีผู้ได้รับรางวัล</div>`;

  if (fresh) {
    triggerFlash();
    if (sound.enabled) sound.fanfare();
  }

  setTicker(
    winners.length
      ? `ผู้โชคดี: ${winners.slice(0, 8).map((w) => `${w.userName} ได้รับ ${w.prizeTitle}`).join('  •  ')}`
      : 'ร่วมสนุกกับ HR Star Gift · 1 บัญชี Google เปิดได้ 1 ลูกต่อรอบ'
  );

  lastWinnerId = latest?.id || null;
  hasRendered = true;
}

function setTicker(text) {
  if (!els.ticker) return;
  els.ticker.textContent = `✦  ${text}  ✦`;
}

function triggerFlash() {
  if (!els.flash) return;
  els.flash.classList.remove('is-firing');
  void els.flash.offsetWidth;
  els.flash.classList.add('is-firing');
}

function setupRealtime() {
  Data.subscribe((event) => {
    if (!['ball-opened', 'round-started', 'round-created', 'round-completed', 'round-updated', 'prize-saved', 'prize-deleted', 'settings-updated', 'state-changed', 'storage-sync', 'demo-reset'].includes(event?.type)) return;
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => loadState(false), 500);
  });
}
