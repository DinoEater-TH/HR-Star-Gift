import test from 'node:test';
import assert from 'node:assert/strict';

import { planPrizeBallAdjust } from '../appwrite-functions/open-ball/src/prize-balls.js';

const ball = (id, prizeId = null) => ({ $id: id, prizeId });

test('เพิ่มจำนวน: ผูกลูกบอลว่างให้รางวัลตามจำนวนที่เพิ่ม', () => {
  const plan = planPrizeBallAdjust({
    availableBalls: [ball('b1'), ball('b2', 'pz_1'), ball('b3'), ball('b4')],
    prizeId: 'pz_1',
    delta: 2
  });
  assert.equal(plan.ok, true);
  assert.deepEqual(plan.assign, ['b1', 'b3']);
  assert.deepEqual(plan.clear, []);
});

test('เพิ่มจำนวนเกินลูกบอลว่าง: ปฏิเสธและบอกเพดาน', () => {
  const plan = planPrizeBallAdjust({
    availableBalls: [ball('b1'), ball('b2', 'pz_1'), ball('b3')],
    prizeId: 'pz_1',
    delta: 3
  });
  assert.equal(plan.ok, false);
  assert.equal(plan.limit, 2);
  assert.deepEqual(plan.assign, []);
});

test('ลดจำนวน: คืนลูกบอลที่ยังไม่เปิดของรางวัลนั้นเป็นลูกว่าง', () => {
  const plan = planPrizeBallAdjust({
    availableBalls: [ball('b1', 'pz_1'), ball('b2', 'pz_2'), ball('b3', 'pz_1')],
    prizeId: 'pz_1',
    delta: -1
  });
  assert.equal(plan.ok, true);
  assert.deepEqual(plan.clear, ['b1']);
  assert.deepEqual(plan.assign, []);
});

test('ลดจำนวนเกินลูกที่เหลือ: ปฏิเสธ', () => {
  const plan = planPrizeBallAdjust({
    availableBalls: [ball('b1', 'pz_1'), ball('b2', 'pz_2')],
    prizeId: 'pz_1',
    delta: -2
  });
  assert.equal(plan.ok, false);
  assert.equal(plan.limit, 1);
});

test('จำนวนเท่าเดิม: ไม่ขยับลูกบอล', () => {
  const plan = planPrizeBallAdjust({ availableBalls: [ball('b1')], prizeId: 'pz_1', delta: 0 });
  assert.deepEqual(plan, { ok: true, limit: 0, assign: [], clear: [] });
});

test('รองรับลูกบอลที่ใช้ id แทน $id', () => {
  const plan = planPrizeBallAdjust({ availableBalls: [{ id: 'x1', prizeId: null }], prizeId: 'pz_1', delta: 1 });
  assert.deepEqual(plan.assign, ['x1']);
});
