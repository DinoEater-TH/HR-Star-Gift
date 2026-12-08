/* ============================================================
   HR Star Gift — auth.js
   จัดการ session ฝั่งหน้าจอ + การป้องกันหน้า
   การตรวจสิทธิ์ Admin ที่แท้จริงต้องเกิดที่ Backend (Phase 2)
   ============================================================ */

import { Data, isDemo } from './data.js';

let sessionCache = null;

export function currentPageFile() {
  const file = window.location.pathname.split('/').pop() || 'index.html';
  return file + (window.location.search || '');
}

export function loginUrl(next = currentPageFile()) {
  return `login.html?next=${encodeURIComponent(next)}`;
}

export async function getSession(force = false) {
  if (sessionCache && !force) return sessionCache;
  sessionCache = await Data.getSession();
  return sessionCache;
}

export async function loginDemo(account = 'player') {
  sessionCache = await Data.signInDemo(account);
  return sessionCache;
}

export async function loginGoogle(successUrl, failureUrl) {
  if (typeof Data.signInGoogle !== 'function') {
    const err = new Error('ระบบจริงยังไม่พร้อมใช้งาน');
    err.code = 'UNSUPPORTED';
    throw err;
  }
  return Data.signInGoogle(successUrl, failureUrl);
}

export async function loginWithEmailDemo(email) {
  sessionCache = await Data.signInEmailDemo(email);
  return sessionCache;
}

export async function logout(redirectTo = 'index.html') {
  await Data.signOut();
  sessionCache = null;
  window.location.href = redirectTo;
}

/** ใช้ป้องกันหน้า: ถ้ายังไม่ login จะพาไปหน้า login พร้อมกลับมาหน้านี้ */
export async function requireAuth({ admin = false } = {}) {
  const session = await getSession(true);
  if (!session) {
    window.location.replace(loginUrl());
    return null;
  }
  if (admin && !session.isAdmin) return { forbidden: true, session };
  return session;
}

export function isDemoMode() {
  return isDemo;
}

export function clearSessionCache() {
  sessionCache = null;
}
