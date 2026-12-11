import test from 'node:test';
import assert from 'node:assert/strict';

/* Mock localStorage (โมดูลแตะ localStorage เฉพาะตอนเรียกฟังก์ชัน) */
const store = new Map();
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => { store.set(key, String(value)); },
  removeItem: (key) => { store.delete(key); },
  clear: () => { store.clear(); }
};

const {
  newGuestId, normalizeGuestName, guestNameLength,
  loadGuest, saveGuest, clearGuestName, clearGuest
} = await import('../js/guest.js');

const ID_RE = /^[A-Za-z0-9_-]{16,64}$/;

test('รหัสเครื่องผ่านรูปแบบที่เซิร์ฟเวอร์ยอมรับ และยาว 36 ตัว', () => {
  for (let i = 0; i < 20; i++) {
    const id = newGuestId();
    assert.match(id, ID_RE);
    assert.equal(id.length, 36);
  }
});

test('ตัดช่องว่างซ้อน/อักขระซ่อน และตัดหัวท้ายชื่อ', () => {
  assert.equal(normalizeGuestName('  สมชาย   ใจดี  '), 'สมชาย ใจดี');
  assert.equal(normalizeGuestName('A\u200bB\u0000C'), 'A B C');
  assert.equal(normalizeGuestName('\u2028ประกาศิต\tใจกล้า\u2029'), 'ประกาศิต ใจกล้า');
  assert.equal(normalizeGuestName(null), '');
});

test('นับความยาวชื่อเป็นจำนวนตัวอักษรจริง (รองรับภาษาไทย)', () => {
  assert.equal(guestNameLength('สมชาย ใจดี'), 10);
  assert.equal(guestNameLength('  สมชาย   ใจดี  '), 10);
  assert.equal(guestNameLength(''), 0);
});

test('ชื่อที่ต่างแค่ตัวพิมพ์/ช่องว่างให้ค่าปกติเท่ากัน (ใช้เป็นกุญแจกันชื่อซ้ำ)', () => {
  const a = normalizeGuestName('  Somchai   Jaidee ').toLowerCase();
  const b = normalizeGuestName('somchai jaidee').toLowerCase();
  assert.equal(a, b);
});

test('บันทึกและโหลดตัวตนผู้เข้าร่วมแยกตามลิงก์ QR', () => {
  store.clear();
  const tokenA = 'a'.repeat(32);
  const tokenB = 'b'.repeat(32);
  const id = newGuestId();

  saveGuest(tokenA, { id, name: 'สมชาย ใจดี' });
  const loaded = loadGuest(tokenA);
  assert.equal(loaded.id, id);
  assert.equal(loaded.name, 'สมชาย ใจดี');
  assert.equal(loadGuest(tokenB), null, 'ลิงก์อื่นต้องไม่เห็นตัวตนนี้');
});

test('ล้างชื่อเมื่อชื่อซ้ำ แต่ยังเก็บรหัสเครื่องเดิมไว้', () => {
  store.clear();
  const token = 'c'.repeat(32);
  const id = newGuestId();
  saveGuest(token, { id, name: 'สมชาย ใจดี' });

  clearGuestName(token);
  const loaded = loadGuest(token);
  assert.equal(loaded.id, id);
  assert.equal(loaded.name, '');
});

test('clearGuest ลบตัวตนทั้งหมดของลิงก์นั้น', () => {
  store.clear();
  const token = 'd'.repeat(32);
  saveGuest(token, { id: newGuestId(), name: 'ทดสอบ' });
  clearGuest(token);
  assert.equal(loadGuest(token), null);
});

test('ไม่ยอมรับตัวตนที่ถูกแก้ไขให้ผิดรูปแบบ', () => {
  store.clear();
  const token = 'e'.repeat(32);
  localStorage.setItem('hrsg.guest.v1', JSON.stringify({ [token]: { id: 'short', name: 'x' } }));
  assert.equal(loadGuest(token), null);
  assert.equal(saveGuest(token, { id: 'bad id!!', name: 'x' }), null);
});

test('ไม่บันทึกเมื่อไม่มีลิงก์ QR', () => {
  store.clear();
  assert.equal(saveGuest('', { id: newGuestId(), name: 'x' }), null);
  assert.equal(loadGuest(''), null);
});
