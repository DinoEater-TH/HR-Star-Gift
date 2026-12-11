/* ============================================================
   HR Star Gift — app.js
   งานกลางที่ทุกหน้าต้องใช้: พื้นหลังดาว, ไอคอน, เสียง, ปุ่มเสียง, PWA
   ============================================================ */

import { CONFIG } from './config.js';
import { initStarfield } from './starfield.js';
import { sound } from './audio.js';
import { hydrateIcons, icon, toast, esc } from './ui.js';

/** เรียกเมื่อ DOM พร้อม — ตั้งค่าพื้นฐานของหน้า */
export function initShell() {
  initStarfield(document.getElementById('starfield'));
  hydrateIcons();
  setupSoundToggles();

  // เสียงคลิกสั้น ๆ เฉพาะเมื่อผู้ใช้เปิดเสียงไว้ (เริ่มทำงานหลังผู้ใช้คลิกครั้งแรกเท่านั้น)
  document.addEventListener('click', (e) => {
    if (e.target.closest('button, a, .ball-tile, .select-all')) sound.click();
  }, { passive: true });

  // ปี พ.ศ. ใน footer
  document.querySelectorAll('[data-current-year]').forEach((el) => {
    el.textContent = String(new Date().getFullYear() + 543);
  });

  registerServiceWorker();
}

function setupSoundToggles() {
  document.querySelectorAll('[data-sound-toggle]').forEach((btn) => {
    const render = () => {
      btn.innerHTML = icon(sound.enabled ? 'soundOn' : 'soundOff');
      btn.setAttribute('aria-pressed', String(sound.enabled));
      btn.setAttribute('aria-label', sound.enabled ? 'ปิดเสียง' : 'เปิดเสียง');
      btn.title = sound.enabled ? 'ปิดเสียง' : 'เปิดเสียง';
      btn.classList.toggle('is-on', sound.enabled);
    };
    render();
    btn.addEventListener('click', () => {
      const on = sound.toggle();
      render();
      toast(on ? 'เปิดเสียงประกอบแล้ว' : 'ปิดเสียงประกอบแล้ว', 'info', on ? 'เสียงเปิด' : 'เสียงปิด');
      if (on) sound.click();
    });
  });
}

/** แสดงข้อความผิดพลาดแบบเป็นมิตร */
export function friendlyError(err, fallback = 'เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง') {
  const map = {
    AUTH_REQUIRED: 'กรุณาเข้าสู่ระบบก่อนใช้งาน',
    ACCESS_DENIED: err?.message || 'คุณไม่มีสิทธิ์เข้าร่วมกิจกรรม',
    FORBIDDEN: 'เฉพาะผู้ดูแลระบบเท่านั้น',
    BALL_TAKEN: 'ลูกบอลนี้ถูกเปิดไปแล้ว กรุณาเลือกลูกบอลใหม่',
    ALREADY_PLAYED: 'คุณได้ใช้สิทธิ์เปิดลูกบอลในรอบนี้แล้ว',
    NAME_TAKEN: err?.message || 'ชื่อนี้ถูกใช้เปิดลูกบอลในรอบนี้แล้ว กรุณากรอกชื่อให้ต่างจากเดิม',
    JOIN_INVALID: err?.message || 'ลิงก์ QR นี้ไม่ถูกต้องหรือถูกปิดใช้งานแล้ว',
    JOIN_INCOMPLETE: err?.message || 'ข้อมูลเข้าร่วมกิจกรรมไม่ครบ กรุณาเปิดลิงก์ QR ใหม่อีกครั้ง',
    ROUND_NOT_STARTED: err?.message || 'กิจกรรมนี้ยังไม่เริ่ม กรุณารอผู้ดูแลระบบเริ่มเกม',
    ROUND_CLOSED: err?.message || 'กิจกรรมนี้ปิดแล้ว',
    ROUND_PAUSED: err?.message || 'กิจกรรมถูกหยุดชั่วคราว กรุณารอสักครู่แล้วลองใหม่อีกครั้ง',
    NO_ACTIVE_ROUND: 'ยังไม่มีรอบกิจกรรมที่เปิดอยู่',
    PRIZES_EXHAUSTED: 'รางวัลทั้งหมดถูกแจกเรียบร้อยแล้ว',
    ROUND_LOCKED: err?.message || 'ไม่สามารถทำรายการนี้ได้ในสถานะปัจจุบัน',
    PRIMARY_ONLY: err?.message || 'เฉพาะผู้ดูแลหลักเท่านั้นที่ทำรายการนี้ได้',
    PROTECTED_ADMIN: err?.message || 'ไม่สามารถถอดผู้ดูแลหลักออกจากระบบได้',
    ALREADY_ADMIN: err?.message || 'อีเมลนี้เป็นผู้ดูแลระบบอยู่แล้ว'
  };
  return map[err?.code] || err?.message || fallback;
}

/** แสดงสถานะผู้ใช้บน Header (ใช้ร่วมกันหลายหน้า) */
export function renderHeaderUser(container, session, { adminLink = true } = {}) {
  if (!container) return;
  if (!session) {
    container.innerHTML = `
      <a class="btn btn-primary btn-sm" href="login.html">
        ${icon('google')} <span>เข้าสู่ระบบ</span>
      </a>`;
    return;
  }
  const { user, isAdmin } = session;
  const avatar = user.avatarUrl
    ? `<img src="${esc(user.avatarUrl)}" alt="">`
    : `<span class="avatar avatar-sm" style="display:grid;place-items:center;background:#1b2947;color:var(--gold);font-weight:700;font-size:12px">${esc((user.name || '?').slice(0, 1))}</span>`;
  container.innerHTML = `
    <a class="user-chip" href="${isAdmin && adminLink ? 'admin.html' : 'player.html'}" title="${esc(user.email)}">
      ${avatar}
      <div class="min-w-0">
        <span class="uc-name">${esc(user.name)}</span>
        <span class="uc-role">${isAdmin ? 'ผู้ดูแลระบบ' : 'ผู้เล่น'}</span>
      </div>
    </a>`;
}

/** ลงทะเบียน Service Worker (PWA) */
function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => { /* เงียบไว้ ไม่รบกวนผู้ใช้ */ });
  });
}

export { sound };
