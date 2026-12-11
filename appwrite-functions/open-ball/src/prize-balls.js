/* ============================================================
   HR Star Gift — prize-balls.js
   วางแผนปรับลูกบอลเมื่อผู้ดูแลแก้ "จำนวนรางวัล" ระหว่างรอบหยุดชั่วคราว
   ตำแหน่งรางวัลถูกฝังในลูกบอลตั้งแต่เริ่มเกม จึงต้องขยับลูกบอลที่ยัง
   ไม่ถูกเปิดให้ตรงกับจำนวนใหม่ ไม่งั้นรอบจะแจกไม่ครบหรือแจกเกินจำนวน
   ============================================================ */

/* availableBalls: ลูกบอลที่ยังไม่ถูกเปิด (status = available)
   prizeId: รางวัลที่กำลังแก้จำนวน
   delta: จำนวนใหม่ - จำนวนเดิม
   คืน { ok, limit, assign, clear } โดย assign/clear เป็น id ของลูกบอล */
export function planPrizeBallAdjust({ availableBalls, prizeId, delta }) {
  const balls = Array.isArray(availableBalls) ? availableBalls : [];
  const idOf = (b) => b.$id || b.id;

  if (delta > 0) {
    const empty = balls.filter((b) => !b.prizeId);
    if (empty.length < delta) return { ok: false, limit: empty.length, assign: [], clear: [] };
    return { ok: true, limit: empty.length, assign: empty.slice(0, delta).map(idOf), clear: [] };
  }

  if (delta < 0) {
    const assigned = balls.filter((b) => b.prizeId === prizeId);
    const need = -delta;
    if (assigned.length < need) return { ok: false, limit: assigned.length, assign: [], clear: [] };
    return { ok: true, limit: assigned.length, assign: [], clear: assigned.slice(0, need).map(idOf) };
  }

  return { ok: true, limit: 0, assign: [], clear: [] };
}
