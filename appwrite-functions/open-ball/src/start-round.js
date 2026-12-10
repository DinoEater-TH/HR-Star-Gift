/* ============================================================
   HR Star Gift — start-round function (เฉพาะแอดมิน)
   เริ่มเกม: สุ่มตำแหน่งรางวัลลงลูกบอลด้วยตัวสุ่มปลอดภัยฝั่งเซิร์ฟเวอร์
   แล้วล็อกข้อมูลทันที (สร้างลูกบอลทั้งหมดพร้อมสถานะ available)
   ============================================================ */

import { randomInt } from 'node:crypto';
import * as sdk from 'node-appwrite';
import { signal } from './signal.js';

const ENDPOINT = process.env.APPWRITE_FUNCTION_API_ENDPOINT || 'https://sgp.cloud.appwrite.io/v1';
const PROJECT_ID = process.env.APPWRITE_FUNCTION_PROJECT_ID || '6b18192ed4df28375534';
const DB = 'hr_star_gift';
function getHeader(req, name) {
  try { return req.headers?.[name] || req.raw?.headers?.get?.(name) || ''; } catch { return ''; }
}

const PRIMARY_ADMIN = 'pongka@kku.ac.th';

function serverClient(req) {
  const apiKey = getHeader(req, 'x-appwrite-key') || process.env.APPWRITE_API_KEY || process.env.APPWRITE_FUNCTION_API_KEY || '';
  return new sdk.Client().setEndpoint(ENDPOINT).setProject(PROJECT_ID).setKey(apiKey);
}
function serverTables(req) {
  const TablesDB = sdk.TablesDB || sdk.Databases;
  return new TablesDB(serverClient(req));
}
function httpError(status, code, message) {
  const e = new Error(message);
  e.status = status;
  e.code = code;
  return e;
}
async function requireAdmin(req, tdb) {
  let me = null;
  const headerUserId = getHeader(req, 'x-appwrite-user-id') || '';
  if (headerUserId && sdk.Users) {
    try { me = await new sdk.Users(serverClient(req)).get(headerUserId); } catch { /* ลอง JWT */ }
  }
  if (!me) {
    const jwt = req.headers['x-appwrite-jwt'] || '';
    if (!jwt) throw httpError(401, 'AUTH_REQUIRED', 'กรุณาเข้าสู่ระบบก่อนใช้งาน');
    const uc = new sdk.Client().setEndpoint(ENDPOINT).setProject(PROJECT_ID).setJWT(jwt);
    me = await new sdk.Account(uc).get();
  }
  const email = String(me.email || '').toLowerCase();
  let isAdmin = email === PRIMARY_ADMIN;
  if (!isAdmin) {
    const res = await tdb.listRows(DB, 'admins', [sdk.Query.equal('email', email), sdk.Query.limit(1)]);
    isAdmin = (res.rows || []).length > 0;
  }
  if (!isAdmin) throw httpError(403, 'FORBIDDEN', 'เฉพาะผู้ดูแลระบบเท่านั้น');
  return { me, email };
}
function mapRound(r) {
  if (!r) return null;
  return {
    id: r.$id, name: r.name, description: r.description || '', status: r.status,
    totalBalls: r.totalBalls, openedBalls: r.openedBalls,
    totalPrizes: r.totalPrizes, awardedPrizes: r.awardedPrizes,
    startsAt: r.startsAt || null, endsAt: r.endsAt || null,
    startedAt: r.startedAt || null, completedAt: r.completedAt || null,
    createdAt: r.$createdAt, updatedAt: r.$updatedAt
  };
}
async function listAll(tdb, tableId, queries = [], pageSize = 500) {
  const rows = [];
  let cursor = null;
  for (;;) {
    const q = [...queries, sdk.Query.limit(pageSize)];
    if (cursor) q.push(sdk.Query.cursorAfter(cursor));
    const res = await tdb.listRows(DB, tableId, q);
    const batch = res.rows || [];
    rows.push(...batch);
    if (batch.length < pageSize) break;
    cursor = batch[batch.length - 1].$id;
  }
  return rows;
}

export default async function ({ req, res, log, error }) {
  try {
    const tdb = serverTables(req);
    const { email } = await requireAdmin(req, tdb);
    const body = req.bodyJson || {};
    const roundId = body.roundId || body.round_id || '';
    if (!roundId) throw httpError(400, 'VALIDATION', 'กรุณาระบุรอบกิจกรรม');

    let round;
    try { round = await tdb.getRow(DB, 'rounds', roundId); }
    catch { throw httpError(404, 'NOT_FOUND', 'ไม่พบรอบกิจกรรม'); }
    if (round.status !== 'DRAFT') throw httpError(409, 'ROUND_LOCKED', 'เริ่มเกมได้เฉพาะรอบที่เป็นฉบับร่าง (DRAFT) เท่านั้น');

    /* กันเริ่มรอบที่ช่วงเวลาสิ้นสุดผ่านไปแล้ว */
    if (round.endsAt) {
      const endsAt = new Date(round.endsAt);
      if (!Number.isNaN(endsAt.getTime()) && endsAt.getTime() <= Date.now()) {
        throw httpError(400, 'VALIDATION', 'เวลาสิ้นสุดของรอบนี้ผ่านไปแล้ว กรุณาแก้ไขช่วงเวลาให้เป็นอนาคตก่อนเริ่มเกม');
      }
    }

    /* ห้ามมีรอบ ACTIVE/PAUSED อื่นที่ยังเหลือรางวัล */
    const activeRes = await tdb.listRows(DB, 'rounds', [
      sdk.Query.equal('status', ['ACTIVE', 'PAUSED']),
      sdk.Query.limit(10)
    ]);
    const blocking = (activeRes.rows || []).find((r) => r.$id !== roundId && Number(r.awardedPrizes) < Number(r.totalPrizes));
    if (blocking) {
      throw httpError(409, 'ROUND_LOCKED', `ยังมีรอบ "${blocking.name}" ที่เปิดอยู่และเหลือรางวัล ${blocking.totalPrizes - blocking.awardedPrizes} ชิ้น จึงยังเริ่มรอบใหม่ไม่ได้`);
    }

    const prizes = (await listAll(tdb, 'prizes', [sdk.Query.equal('roundId', roundId), sdk.Query.orderAsc('sortOrder')]))
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    const totalPrizes = prizes.reduce((s, p) => s + (Number(p.quantity) || 0), 0);
    if (totalPrizes < 1) throw httpError(400, 'VALIDATION', 'ต้องมีของรางวัลอย่างน้อย 1 ชิ้นก่อนเริ่มเกม');
    if (round.totalBalls < totalPrizes) {
      throw httpError(400, 'VALIDATION', `จำนวนลูกบอล (${round.totalBalls}) ต้องไม่น้อยกว่าจำนวนรางวัลทั้งหมด (${totalPrizes})`);
    }

    /* กรณีเคยเริ่มค้างกลางคัน: ลบลูกบอลเดิมของรอบนี้ก่อนสร้างใหม่ */
    const existingBalls = await listAll(tdb, 'balls', [sdk.Query.equal('roundId', roundId)]);
    for (const b of existingBalls) {
      try { await tdb.deleteRow(DB, 'balls', b.$id); } catch { /* ข้าม */ }
    }

    /* สุ่มตำแหน่งรางวัล: ขยายรางวัลตามจำนวน แล้วสลับ Fisher-Yates ด้วยตัวสุ่มปลอดภัย */
    const slots = [];
    for (const p of prizes) {
      for (let i = 0; i < Number(p.quantity); i++) slots.push(p.$id);
    }
    while (slots.length < round.totalBalls) slots.push(null);
    for (let i = slots.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [slots[i], slots[j]] = [slots[j], slots[i]];
    }

    const batchSize = 25;
    for (let start = 0; start < slots.length; start += batchSize) {
      const chunk = slots.slice(start, start + batchSize);
      await Promise.all(chunk.map((prizeId, k) => tdb.createRow(DB, 'balls', sdk.ID.unique(), {
        roundId,
        number: start + k + 1,
        prizeId: prizeId || null,
        status: 'available'
      })));
    }

    const now = new Date().toISOString();
    const updated = await tdb.updateRow(DB, 'rounds', roundId, {
      status: 'ACTIVE',
      startedAt: now,
      totalPrizes,
      awardedPrizes: 0,
      openedBalls: 0
    });

    try {
      await tdb.createRow(DB, 'audit_logs', sdk.ID.unique(), {
        action: 'ROUND_STARTED', actorEmail: email,
        detail: `เริ่มรอบ "${updated.name}" พร้อมลูกบอล ${updated.totalBalls} ลูก (รางวัล ${totalPrizes} ชิ้น)`, at: now
      });
    } catch { /* audit เป็นงานเสริม */ }

    await signal(tdb, 'round-started', roundId);

    log(`start-round by ${email}: ${roundId} balls=${slots.length} prizes=${totalPrizes}`);
    return res.json({ ok: true, data: mapRound(updated) });
  } catch (err) {
    error('start-round error: ' + (err?.message || err));
    const status = err?.status && Number.isInteger(err.status) ? err.status : 500;
    const code = err?.code || (status === 500 ? 'INTERNAL_ERROR' : 'ERROR');
    const message = status === 500 ? 'เกิดข้อผิดพลาดภายในระบบ กรุณาลองใหม่อีกครั้ง' : err.message;
    return res.json({ error: { code, message } }, status);
  }
};
