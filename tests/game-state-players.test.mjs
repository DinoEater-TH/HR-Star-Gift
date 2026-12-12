import test from 'node:test';
import assert from 'node:assert/strict';

import { buildPlayers, needsUserLookup } from '../appwrite-functions/get-game-state/src/players.js';

test('ประวัติการเล่นมีชื่ออยู่แล้ว: ไม่ต้องอ่านตาราง users', () => {
  const plays = [
    { userId: 'u1', userName: 'สมชาย', userEmail: 'a@kku.ac.th', ballNumber: 3, playedAt: '2026-12-10T10:00:00.000Z' },
    { userId: 'g1', userName: 'ผู้เข้าร่วม QR', isGuest: true, ballNumber: 7, playedAt: '2026-12-10T10:01:00.000Z' }
  ];
  assert.equal(needsUserLookup(plays), false);

  const players = buildPlayers(plays, []);
  assert.equal(players.length, 2);
  assert.equal(players[0].userName, 'ผู้เข้าร่วม QR'); // เรียงใหม่สุดก่อน
  assert.equal(players[0].userEmail, '');
  assert.equal(players[0].isGuest, true);
  assert.equal(players[1].userName, 'สมชาย');
  assert.equal(players[1].userEmail, 'a@kku.ac.th');
});

test('ประวัติเก่าที่ไม่มีชื่อ: อ่าน users แล้วใช้ชื่อจากตารางเป็นตัวสำรอง', () => {
  const plays = [{ userId: 'u9', userName: '', ballNumber: 1, playedAt: '2026-12-01T00:00:00.000Z' }];
  assert.equal(needsUserLookup(plays), true);

  const players = buildPlayers(plays, [{ $id: 'u9', name: 'ชื่อจาก users', email: 'old@kku.ac.th' }]);
  assert.equal(players[0].userName, 'ชื่อจาก users');
  assert.equal(players[0].userEmail, 'old@kku.ac.th');
});

test('ไม่พบผู้ใช้ในตาราง users: ไม่ล้มและคืนค่าว่าง', () => {
  const players = buildPlayers([{ userId: 'ghost', ballNumber: 2, playedAt: '2026-12-01T00:00:00.000Z' }], []);
  assert.equal(players[0].userName, '');
  assert.equal(players[0].userEmail, '');
});

test('รายการว่างหรือค่าไม่ถูกต้อง: ไม่ล้ม', () => {
  assert.deepEqual(buildPlayers([], []), []);
  assert.deepEqual(buildPlayers(null, null), []);
  assert.equal(needsUserLookup(null), false);
  assert.equal(needsUserLookup(undefined), false);
});

test('ถ้ามีข้อมูลใน users ให้ใช้อีเมลจาก users ก่อน (พฤติกรรมเดิม)', () => {
  const players = buildPlayers(
    [{ userId: 'u1', userName: 'ก', userEmail: 'play@kku.ac.th', ballNumber: 1, playedAt: '2026-12-01T00:00:00.000Z' }],
    [{ $id: 'u1', email: 'user@kku.ac.th' }]
  );
  assert.equal(players[0].userEmail, 'user@kku.ac.th');
});
