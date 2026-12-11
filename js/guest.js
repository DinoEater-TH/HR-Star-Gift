/* ============================================================
   HR Star Gift — guest.js
   ตัวตนผู้เข้าร่วมผ่าน QR (ไม่ต้องล็อกอิน)

   - เก็บ "รหัสเครื่อง" (UUID 36 ตัวอักษร) ต่อลิงก์ QR ไว้ใน localStorage
   - เก็บชื่อที่ผู้ใช้พิมพ์ไว้ด้วย เพื่อกลับมาเปิดลิงก์เดิมได้โดยไม่ต้องพิมพ์ซ้ำ
   - ชื่อถูกล้างได้เมื่อเซิร์ฟเวอร์แจ้งว่าชื่อซ้ำ เพื่อให้กรอกชื่อใหม่ได้
   - ไม่มีข้อมูลลับใด ๆ ที่นี่: การกันซ้ำ/กันโกงทั้งหมดตัดสินที่เซิร์ฟเวอร์
   ============================================================ */

const STORE_KEY = 'hrsg.guest.v1';
const ID_RE = /^[A-Za-z0-9_-]{16,64}$/;

function readStore() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeStore(store) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch { /* พื้นที่เต็ม/ถูกปิด */ }
}

function entryKey(token) {
  return String(token || '').trim();
}

/** สร้างรหัสเครื่องแบบสุ่ม 36 ตัวอักษร (ใช้เข้ากับคอลัมน์ userId ได้พอดี) */
export function newGuestId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  const hex = () => Math.floor(Math.random() * 16).toString(16);
  const part = (n) => Array.from({ length: n }, hex).join('');
  return `${part(8)}-${part(4)}-4${part(3)}-a${part(3)}-${part(12)}`;
}

/** ตัดอักขระควบคุม/ซ่อน ปรับช่องว่างซ้อนให้เหลือช่องเดียว แล้วตัดหัวท้าย */
export function normalizeGuestName(value) {
  return String(value || '')
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028\u2029]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** นับความยาวชื่อเป็นจำนวนตัวอักษรจริง (ตัวอักษรไทย + อีโมจิไม่ถูกนับผิด) */
export function guestNameLength(name) {
  return [...normalizeGuestName(name)].length;
}

/** โหลดตัวตนผู้เข้าร่วมของลิงก์ QR นี้ (คืน null หากยังไม่เคยเข้าร่วม) */
export function loadGuest(token) {
  const key = entryKey(token);
  if (!key) return null;
  const entry = readStore()[key];
  if (!entry || typeof entry !== 'object') return null;
  const id = String(entry.id || '');
  if (!ID_RE.test(id)) return null;
  return {
    id,
    name: normalizeGuestName(entry.name || ''),
    savedAt: entry.savedAt || null
  };
}

/** บันทึก/อัปเดตตัวตนผู้เข้าร่วมของลิงก์ QR นี้ */
export function saveGuest(token, guest) {
  const key = entryKey(token);
  if (!key || !guest?.id) return null;
  const id = String(guest.id);
  if (!ID_RE.test(id)) return null;
  const store = readStore();
  const record = {
    id,
    name: normalizeGuestName(guest.name || ''),
    savedAt: new Date().toISOString()
  };
  store[key] = record;
  writeStore(store);
  return record;
}

/** ล้างเฉพาะชื่อ (เก็บรหัสเครื่องเดิมไว้) — ใช้เมื่อชื่อซ้ำกับคนอื่น */
export function clearGuestName(token) {
  const key = entryKey(token);
  const store = readStore();
  if (store[key]) {
    store[key].name = '';
    writeStore(store);
  }
}

/** ล้างตัวตนทั้งหมดของลิงก์นี้ (ใช้เมื่อต้องการเริ่มใหม่จริง ๆ) */
export function clearGuest(token) {
  const key = entryKey(token);
  const store = readStore();
  if (key in store) {
    delete store[key];
    writeStore(store);
  }
}
