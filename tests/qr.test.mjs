import test from 'node:test';
import assert from 'node:assert/strict';

import qrcode from '../js/vendor/qrcode-generator.js';

const JOIN_URL = 'https://dinoeater-th.github.io/HR-Star-Gift/player.html?join=AbCdEfGhIjKlMnOpQrStUvWxYz012345';

function makeQr(text) {
  const qr = qrcode(0, 'M');
  qr.addData(text, 'Byte');
  qr.make();
  return qr;
}

test('ตัวสร้าง QR (vendored) สร้างโมดูลและ SVG ได้โดยไม่ต้องต่อเน็ต', () => {
  const qr = makeQr(JOIN_URL);
  const count = qr.getModuleCount();
  assert.ok(count >= 21 && count <= 177, `module count ต้องอยู่ในช่วง QR ปกติ (ได้ ${count})`);

  const svg = qr.createSvgTag({ cellSize: 8, margin: 4, scalable: true });
  assert.match(svg, /^<svg/);
  assert.match(svg, /<\/svg>$/);
  assert.match(svg, /viewBox=/);
});

test('โมดูล QR มีค่าตัดสินใจแบบคงที่ (สแกนซ้ำได้ผลเดิม)', () => {
  const a = makeQr(JOIN_URL);
  const b = makeQr(JOIN_URL);
  assert.equal(a.getModuleCount(), b.getModuleCount());
  for (let r = 0; r < a.getModuleCount(); r++) {
    for (let c = 0; c < a.getModuleCount(); c++) {
      assert.equal(a.isDark(r, c), b.isDark(r, c));
    }
  }
});

test('ลิงก์ที่มี join token ต่างกันได้ QR ต่างกัน', () => {
  const a = makeQr(JOIN_URL);
  const b = makeQr(JOIN_URL.replace('AbCd', 'ZzYy'));
  let same = a.getModuleCount() === b.getModuleCount();
  if (same) {
    same = a.isDark(0, 0) === b.isDark(0, 0);
    for (let r = 0; r < a.getModuleCount() && same; r++) {
      for (let c = 0; c < a.getModuleCount() && same; c++) {
        if (a.isDark(r, c) !== b.isDark(r, c)) same = false;
      }
    }
  }
  assert.equal(same, false);
});

test('join token ตามรูปแบบที่เซิร์ฟเวอร์ยอมรับ (base64url 16–64 ตัว)', () => {
  const token = 'AbCdEfGhIjKlMnOpQrStUvWxYz012345';
  assert.match(token, /^[A-Za-z0-9_-]{16,64}$/);
  assert.doesNotMatch('สั้นเกิน', /^[A-Za-z0-9_-]{16,64}$/);
  assert.doesNotMatch('has space in the token value', /^[A-Za-z0-9_-]{16,64}$/);
  assert.doesNotMatch('x'.repeat(65), /^[A-Za-z0-9_-]{16,64}$/);
});
