/* ============================================================
   HR Star Gift — live signal helper (Phase 4)
   เขียนสัญญาณสั้น ๆ ลงตาราง live_signals (อ่านได้สาธารณะ)
   เพื่อให้เบราว์เซอร์รับรู้การเปลี่ยนแปลงผ่าน Appwrite Realtime
   ตัวสัญญาณไม่มีข้อมูลรางวัล/ตำแหน่งลูกบอล/อีเมลผู้เล่น
   ============================================================ */

import * as sdk from 'node-appwrite';

const DB = 'hr_star_gift';
const SIGNAL_TABLE = 'live_signals';
const RETENTION_MS = 6 * 60 * 60 * 1000; /* เก็บย้อนหลัง 6 ชั่วโมง ก็เพียงพอต่อการเล่นสด */

/**
 * ส่งสัญญาณการเปลี่ยนแปลง (ไม่ทำให้คำสั่งหลักล้มเหลวถ้าส่งไม่ได้)
 * @param {object} tdb TablesDB client (server/API key)
 * @param {string} kind ประเภทเหตุการณ์
 * @param {string|null} roundId รอบที่เกี่ยวข้อง
 */
export async function signal(tdb, kind, roundId = null) {
  const now = new Date();
  try {
    await tdb.createRow(DB, SIGNAL_TABLE, sdk.ID.unique(), {
      kind: String(kind || '').slice(0, 40),
      roundId: roundId ? String(roundId).slice(0, 36) : null,
      at: now.toISOString()
    });
  } catch { /* realtime เป็นงานเสริม ไม่กระทบผลหลัก */ }

  /* เก็บกวาดสัญญาณเก่าเป็นครั้งคราว เพื่อไม่ให้ตารางโตไม่มีที่สิ้นสุด */
  if (Math.random() < 0.04) {
    try {
      const cutoff = new Date(now.getTime() - RETENTION_MS).toISOString();
      const old = await tdb.listRows(DB, SIGNAL_TABLE, [
        sdk.Query.lessThan('at', cutoff),
        sdk.Query.limit(100)
      ]);
      for (const row of old.rows || []) {
        await tdb.deleteRow(DB, SIGNAL_TABLE, row.$id).catch(() => {});
      }
    } catch { /* ไม่เป็นไร */ }
  }
}
