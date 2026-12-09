import test from 'node:test';
import assert from 'node:assert/strict';

import {
  esc,
  formatNumber,
  formatDate,
  maskEmail,
  initials,
  statusPill,
  STATUS_LABEL
} from '../js/ui.js';

test('esc ป้องกัน HTML injection ครบทุกอักขระ', () => {
  assert.equal(esc(`<b>"x" & 'y'</b>`), '&lt;b&gt;&quot;x&quot; &amp; &#39;y&#39;&lt;/b&gt;');
  assert.equal(esc(null), '');
  assert.equal(esc(0), '0');
});

test('formatNumber แสดงหลักพันแบบไทย', () => {
  assert.equal(formatNumber(1234), '1,234');
  assert.equal(formatNumber('2500'), '2,500');
  assert.equal(formatNumber(undefined), '0');
});

test('formatDate แสดงปี พ.ศ. และเวลาแบบ 24 ชั่วโมง', () => {
  const iso = new Date(2026, 11, 8, 9, 5).toISOString();
  assert.equal(formatDate(iso), '8 ธ.ค. 2569 09:05');
  assert.equal(formatDate(iso, { withTime: false }), '8 ธ.ค. 2569');
  assert.equal(formatDate(iso, { short: true }), '8 ธ.ค. 09:05');
  assert.equal(formatDate(null), '—');
  assert.equal(formatDate('ไม่ใช่วันที่'), '—');
});

test('maskEmail ปิดบังชื่ออีเมลบางส่วน', () => {
  assert.equal(maskEmail('somchai.j@kku.ac.th'), 'so***@kku.ac.th');
  assert.equal(maskEmail('ab@kku.ac.th'), 'a*@kku.ac.th');
  assert.equal(maskEmail(''), '—');
  assert.equal(maskEmail('ไม่มีโดเมน'), 'ไม่มีโดเมน');
});

test('initials ใช้อักษรแรกของสองคำแรก', () => {
  assert.equal(initials('ปองกา แสงทอง'), 'ปแ');
  assert.equal(initials('  somchai   jaidee '), 'SJ');
  assert.equal(initials(''), '?');
});

test('statusPill แสดงป้ายสถานะและคลาสที่ถูกต้อง', () => {
  assert.match(statusPill('ACTIVE'), /pill--active/);
  assert.match(statusPill('ACTIVE'), /กำลังเปิด/);
  assert.match(statusPill('PAUSED'), /pill--paused/);
  assert.match(statusPill('PAUSED'), /หยุดชั่วคราว/);
  assert.match(statusPill('PRIZES_EXHAUSTED'), /pill--exhausted/);
  assert.match(statusPill('DRAFT'), new RegExp(STATUS_LABEL.DRAFT));
});
