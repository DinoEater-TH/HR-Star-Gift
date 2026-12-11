/* ============================================================
   HR Star Gift — board.js
   กระดานผู้โชคดี: อัปเดตเรียลไทม์ ไม่มีปุ่มควบคุมผู้ดูแล
   ============================================================ */

import { initShell, sound } from './app.js';
import { Data } from './data.js';
import {
  esc, formatNumber, orbSVG, prizeImage, formatDate, statusPill,
  icon, hydrateIcons, avatarHTML, createModal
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
  flash: document.getElementById('board-flash'),
  updated: document.getElementById('board-updated'),
  exportCsv: document.getElementById('btn-export-csv'),
  exportJson: document.getElementById('btn-export-json')
};

let lastWinnerId = undefined;
let hasRendered = false;
let refreshTimer = null;
let lastWinners = [];
let lastRound = null;
let currentRound = null;
let currentState = null;

const TH_DAYS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];

startClock();
setInterval(tickCountdown, 1000);
loadState(true);
setupRealtime();
setupExport();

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

/* ---------------------- นับถอยหลังจบรอบ ---------------------- */
function tickCountdown() {
  const el = document.getElementById('board-countdown');
  if (!el) return;
  const r = currentRound;
  if (!r || !r.endsAt) { el.textContent = ''; return; }
  const diff = new Date(r.endsAt).getTime() - Date.now();
  if (!Number.isFinite(diff)) { el.textContent = ''; return; }
  if (diff <= 0) { el.textContent = 'รอบกิจกรรมสิ้นสุดแล้ว'; return; }
  const s = Math.floor(diff / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const parts = [];
  if (d) parts.push(`${d} วัน`);
  if (h || d) parts.push(`${h} ชม.`);
  if (m || h || d) parts.push(`${m} นาที`);
  parts.push(`${sec} วินาที`);
  el.textContent = `หมดเวลาในอีก ${parts.join(' ')}`;
}

/* ---------------------- รายละเอียดจากการ์ดสถิติ ---------------------- */
function showStatModal(kind) {
  const state = currentState;
  if (!state || !state.round) return;
  if (kind === 'prizes') {
    const prizes = (state.prizes || []).filter((p) => Number(p.remaining) > 0);
    const body = prizes.length ? `
      <div class="round-form-grid">${prizes.map((p) => `
        <div class="prize-admin-row">
          <span class="par-img">${prizeImage(p)}</span>
          <div class="par-main"><div class="par-title">${esc(p.title)}</div><div class="par-desc">${esc(p.description || '—')}</div></div>
          <div class="par-stats">
            <div class="par-stat"><div class="psl">คงเหลือ</div><div class="psv gold">${formatNumber(p.remaining)}</div></div>
            <div class="par-stat"><div class="psl">แจกแล้ว</div><div class="psv">${formatNumber(p.awarded)}</div></div>
          </div>
        </div>`).join('')}</div>`
      : '<div class="admin-empty" style="border:0;padding:20px">ไม่มีรางวัลคงเหลือในรอบนี้</div>';
    createModal({ title: 'รางวัลคงเหลือ', subtitle: state.round.name, size: 'wide', body });
    return;
  }
  if (kind === 'players') {
    const players = state.players || [];
    const body = players.length ? `
      <table class="data-table"><thead><tr><th>ชื่อ</th><th>อีเมล</th><th>ลูกบอล</th><th>เวลา</th></tr></thead><tbody>
      ${players.map((p) => `<tr>
        <td>${esc(p.userName || '—')}</td>
        <td>${esc(p.userEmail || '—')}</td>
        <td>${esc(String(p.ballNumber ?? '—'))}</td>
        <td>${esc(p.playedAt ? formatDate(p.playedAt) : '—')}</td>
      </tr>`).join('')}
      </tbody></table>`
      : '<div class="admin-empty" style="border:0;padding:20px">ยังไม่มีผู้เข้าร่วมในรอบนี้</div>';
    createModal({ title: 'ผู้เข้าร่วมกิจกรรม', subtitle: `${formatNumber(players.length)} คน · ${state.round.name}`, size: 'wide', body });
    return;
  }
  if (kind === 'winners') {
    const winners = state.winners || [];
    const body = winners.length ? `
      <table class="data-table"><thead><tr><th>ชื่อ</th><th>อีเมล</th><th>รางวัล</th><th>ลูกบอล</th></tr></thead><tbody>
      ${winners.map((w) => `<tr>
        <td>${esc(w.userName || '—')}</td>
        <td>${esc(w.userEmail || '—')}</td>
        <td>${esc(w.prizeTitle || '—')}</td>
        <td>${esc(String(w.ballNumber ?? '—'))}</td>
      </tr>`).join('')}
      </tbody></table>`
      : '<div class="admin-empty" style="border:0;padding:20px">ยังไม่มีผู้โชคดีในรอบนี้</div>';
    createModal({ title: 'รายชื่อผู้โชคดี', subtitle: `${formatNumber(winners.length)} คน · ${state.round.name}`, size: 'wide', body });
  }
}

/* ---------------------- โหลด / เรนเดอร์ ---------------------- */
async function loadState(initial = false) {
  try {
    const state = await Data.getPublicGameState();
    currentState = state;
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
  currentRound = r;
  if (!r) {
    lastRound = null;
    lastWinners = [];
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
    markUpdated();
    syncExportButtons();
    return;
  }

  const exhausted = r.status === 'PRIZES_EXHAUSTED' || r.remainingPrizes <= 0;
  const winners = state.winners || [];
  lastRound = r;
  lastWinners = winners;
  const latest = winners[0] || null;
  const fresh = hasRendered && latest && latest.id !== lastWinnerId;

  els.round.innerHTML = `
    ${statusPill(r.status)}
    <h2>${esc(r.name)}</h2>
    <span class="muted" style="font-size:11.5px">${esc(formatDate(r.startsAt, { withTime: false }))}${r.endsAt ? ` – ${esc(formatDate(r.endsAt))}` : ''}</span>
    ${r.endsAt ? `<span class="board-countdown" id="board-countdown"></span>` : ''}`;
  tickCountdown();

  els.stats.innerHTML = `
    <div class="board-stat">
      <span class="bs-icon">${icon('ball')}</span>
      <div>
        <div class="bs-label">ลูกบอลคงเหลือ</div>
        <div class="bs-value">${formatNumber(exhausted ? 0 : state.stats.remainingBalls)}<small>ลูก</small></div>
      </div>
    </div>
    <button type="button" class="board-stat" data-stat="prizes" title="ดูรางวัลที่เหลือ">
      <span class="bs-icon">${icon('gift')}</span>
      <div>
        <div class="bs-label">รางวัลคงเหลือ</div>
        <div class="bs-value">${formatNumber(state.stats.remainingPrizes)}<small>ชิ้น</small></div>
      </div>
    </button>
    <button type="button" class="board-stat" data-stat="players" title="ดูชื่อและอีเมลผู้เข้าร่วม">
      <span class="bs-icon">${icon('users')}</span>
      <div>
        <div class="bs-label">ผู้เข้าร่วมกิจกรรม</div>
        <div class="bs-value">${formatNumber(state.stats.players)}<small>คน</small></div>
      </div>
    </button>
    <button type="button" class="board-stat" data-stat="winners" title="ดูรายชื่อและอีเมลผู้โชคดี">
      <span class="bs-icon">${icon('crown')}</span>
      <div>
        <div class="bs-label">ผู้โชคดี</div>
        <div class="bs-value">${formatNumber(state.stats.winners)}<small>คน</small></div>
      </div>
    </button>`;
  els.stats.querySelectorAll('[data-stat]').forEach((btn) => {
    btn.addEventListener('click', () => showStatModal(btn.dataset.stat));
  });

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
  markUpdated();
  syncExportButtons();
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

function markUpdated() {
  if (!els.updated) return;
  const now = new Date();
  const t = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
  els.updated.textContent = `อัปเดตล่าสุด ${t}`;
}

function syncExportButtons() {
  const has = lastWinners.length > 0;
  if (els.exportCsv) els.exportCsv.disabled = !has;
  if (els.exportJson) els.exportJson.disabled = !has;
}

function setupExport() {
  els.exportCsv?.addEventListener('click', () => exportWinnersCSV());
  els.exportJson?.addEventListener('click', () => exportWinnersJSON());
}

function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 800);
}

function csvCell(value) {
  const s = String(value ?? '');
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function exportRows() {
  return lastWinners.map((w, i) => ({
    ลำดับ: i + 1,
    ชื่อผู้ได้รับรางวัล: w.userName || '',
    ของรางวัล: w.prizeTitle || '',
    ลูกบอลหมายเลข: w.ballNumber ?? '',
    วันเวลา: formatDate(w.wonAt),
    รอบกิจกรรม: lastRound?.name || ''
  }));
}

function exportWinnersCSV() {
  const rows = exportRows();
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const lines = [headers.join(',')].concat(rows.map((r) => headers.map((h) => csvCell(r[h])).join(',')));
  // BOM for Excel Thai
  const blob = new Blob(['\ufeff', lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const name = `hr-star-gift-winners-${safeStamp()}.csv`;
  downloadBlob(name, blob);
}

function exportWinnersJSON() {
  const rows = exportRows();
  if (!rows.length) return;
  const payload = {
    exportedAt: new Date().toISOString(),
    round: lastRound ? { id: lastRound.id, name: lastRound.name, status: lastRound.status } : null,
    winners: rows
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8;' });
  downloadBlob(`hr-star-gift-winners-${safeStamp()}.json`, blob);
}

function safeStamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
}
