/* ============================================================
   HR DRAGON BALL — login.js
   หน้าเข้าสู่ระบบ (Phase 1: บัญชีสาธิต / Phase 2: Google OAuth จริง)
   ============================================================ */

import { initShell, friendlyError } from './app.js';
import { orbSVG, icon, toast, esc, hydrateIcons } from './ui.js';
import { getSession, loginDemo, loginWithEmailDemo } from './auth.js';
import { isDemo } from './data.js';
import { CONFIG } from './config.js';

initShell();

const orbHost = document.getElementById('login-orb');
if (orbHost) orbHost.innerHTML = orbSVG({ stars: 7 });

const card = document.getElementById('auth-card');
const ALLOWED_NEXT = ['index.html', 'player.html', 'admin.html', 'board.html'];

function nextTarget() {
  const raw = new URLSearchParams(location.search).get('next') || '';
  const clean = raw.split('#')[0].split('?')[0];
  return ALLOWED_NEXT.includes(clean) ? raw : '';
}

boot();

async function boot() {
  let session = null;
  try { session = await getSession(true); } catch { /* ignore */ }

  if (session) {
    renderLoggedIn(session);
    return;
  }
  renderLoginForm();
}

function renderLoggedIn(session) {
  const { user, isAdmin } = session;
  const next = nextTarget();
  const destination = next || (isAdmin ? 'admin.html' : 'player.html');
  card.innerHTML = `
    <div class="text-center">
      <div class="auth-avatar">${user.avatarUrl
        ? `<img src="${esc(user.avatarUrl)}" alt="">`
        : `<span>${esc((user.name || '?').slice(0, 1))}</span>`}</div>
      <h2 style="font-size:24px">คุณเข้าสู่ระบบแล้ว</h2>
      <p class="muted mt-8" style="font-size:14px">${esc(user.name)}<br>${esc(user.email)}</p>
      ${isAdmin ? '<span class="pill pill--active mt-16" style="display:inline-flex">ผู้ดูแลระบบ</span>' : '<span class="pill pill--draft mt-16" style="display:inline-flex">ผู้เล่น</span>'}
    </div>
    <div class="mt-24" style="display:grid;gap:10px">
      <a class="btn btn-primary btn-block" href="${esc(destination)}">ดำเนินการต่อ ${icon('arrowRight')}</a>
      <a class="btn btn-ghost btn-block" href="index.html">กลับหน้าแรก</a>
    </div>`;
}

function renderLoginForm() {
  card.innerHTML = `
    <div class="auth-card-head">
      <span class="eyebrow" style="font-size:10.5px">SIGN IN</span>
      <h2>เข้าสู่ระบบ</h2>
      <p class="muted">ใช้บัญชี Google ของคุณเพื่อเข้าร่วมกิจกรรม</p>
    </div>

    <div id="auth-alert" class="auth-alert hidden" role="alert"></div>

    <button type="button" class="btn btn-google btn-lg btn-block mt-24" id="btn-google">
      ${icon('google')} <span>${isDemo ? 'เข้าสู่ระบบด้วย Google (สาธิต)' : 'เข้าสู่ระบบด้วย Google'}</span>
    </button>

    ${isDemo ? `
      <div class="auth-note mt-16">
        <span data-icon="info"></span>
        <span>โหมดสาธิต: ระบบจะเข้าสู่ระบบด้วยบัญชีตัวอย่างทันที<br>ในระบบจริง ปุ่มนี้จะเปิดหน้าต่างเลือกบัญชี Google</span>
      </div>

      <div class="auth-divider"><span>บัญชีทดลอง</span></div>

      <div class="demo-account-list">
        <button type="button" class="demo-account" data-demo-account="player">
          <img src="assets/images/avatars/avatar-4.svg" alt="">
          <span class="da-info">
            <strong>ผู้เล่น (บุคลากร KKU)</strong>
            <small>nattapon.j@kku.ac.th</small>
          </span>
          ${icon('arrowRight')}
        </button>
        <button type="button" class="demo-account" data-demo-account="admin">
          <img src="assets/images/avatars/avatar-1.svg" alt="">
          <span class="da-info">
            <strong>ผู้ดูแลระบบ (Admin)</strong>
            <small>${esc(CONFIG.PRIMARY_ADMIN)}</small>
          </span>
          ${icon('arrowRight')}
        </button>
      </div>

      <details class="auth-more">
        <summary>ทดสอบบัญชีที่ไม่ได้รับอนุญาต</summary>
        <p class="muted" style="font-size:12px;margin:8px 0 10px">ระบบตั้งค่าเริ่มต้นให้อนุญาตเฉพาะ @kku.ac.th — ลองใช้อีเมลอื่นเพื่อดูข้อความปฏิเสธ</p>
        <div class="input-group">
          <input class="input" id="denied-email" type="email" placeholder="name@gmail.com" value="somchai@gmail.com">
          <button class="btn btn-ghost" type="button" id="btn-denied">ทดลอง</button>
        </div>
      </details>
    ` : `
      <p class="auth-note mt-16">ระบบจะพาคุณไปยังหน้าต่าง Google Authentication</p>
    `}

    <p class="auth-terms">
      การเข้าสู่ระบบถือว่าคุณยอมรับข้อกำหนดการใช้งานและนโยบายความเป็นส่วนตัวของกิจกรรม<br>
      ระบบเก็บเฉพาะข้อมูลที่จำเป็น ได้แก่ ชื่อ อีเมล รูปโปรไฟล์ และประวัติการเล่น
    </p>

    <a class="auth-back" href="index.html">${icon('arrowRight')} กลับหน้าแรก</a>`;

  hydrateIcons(card);

  card.querySelector('#btn-google')?.addEventListener('click', () => handleDemoLogin('player'));
  card.querySelectorAll('[data-demo-account]').forEach((btn) => {
    btn.addEventListener('click', () => handleDemoLogin(btn.dataset.demoAccount));
  });
  card.querySelector('#btn-denied')?.addEventListener('click', () => {
    const email = card.querySelector('#denied-email')?.value.trim();
    if (!email) { toast('กรุณากรอกอีเมล', 'error'); return; }
    handleDemoEmail(email);
  });
}

function setBusy(btn, busy, label = 'กำลังเข้าสู่ระบบ…') {
  if (!btn) return;
  if (busy) {
    btn.dataset.original = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner" style="width:18px;height:18px;border-width:2px"></span> ${esc(label)}`;
  } else {
    btn.disabled = false;
    if (btn.dataset.original) btn.innerHTML = btn.dataset.original;
  }
}

function showError(message) {
  const box = card.querySelector('#auth-alert');
  if (!box) { toast(message, 'error', 'เข้าสู่ระบบไม่สำเร็จ'); return; }
  box.classList.remove('hidden');
  box.innerHTML = `${icon('alert')}<span>${esc(message)}</span>`;
  box.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

async function handleDemoLogin(account) {
  const btn = card.querySelector(`[data-demo-account="${account}"]`) || card.querySelector('#btn-google');
  setBusy(btn, true);
  try {
    const session = await loginDemo(account);
    const next = nextTarget();
    const dest = next || (session.isAdmin ? 'admin.html' : 'player.html');
    window.location.href = dest;
  } catch (err) {
    setBusy(btn, false);
    showError(friendlyError(err));
    toast(friendlyError(err), 'error', 'เข้าสู่ระบบไม่สำเร็จ');
  }
}

async function handleDemoEmail(email) {
  const btn = card.querySelector('#btn-denied');
  setBusy(btn, true, 'กำลังตรวจสอบ…');
  try {
    await loginWithEmailDemo(email);
    window.location.href = nextTarget() || 'player.html';
  } catch (err) {
    setBusy(btn, false);
    showError(friendlyError(err));
  }
}
