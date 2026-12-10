/* ============================================================
   HR Star Gift — create-round function (เฉพาะแอดมิน)
   สร้างรอบกิจกรรมใหม่ในสถานะ DRAFT (ยังไม่สุ่มตำแหน่งรางวัล)
   ============================================================ */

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

export default async function ({ req, res, log, error }) {
  try {
    const tdb = serverTables(req);
    const { email } = await requireAdmin(req, tdb);
    const body = req.bodyJson || {};

    const name = String(body.name || '').trim();
    if (name.length < 3) throw httpError(400, 'VALIDATION', 'ชื่อรอบต้องมีอย่างน้อย 3 ตัวอักษร');
    if (name.length > 255) throw httpError(400, 'VALIDATION', 'ชื่อรอบยาวเกินไป (สูงสุด 255 ตัวอักษร)');
    const description = String(body.description || '').trim() || null;
    if (description && description.length > 2000) {
      throw httpError(400, 'VALIDATION', 'รายละเอียดรอบยาวเกินไป (สูงสุด 2,000 ตัวอักษร)');
    }
    const ballCount = Number(body.ballCount);
    if (!Number.isInteger(ballCount) || ballCount < 1 || ballCount > 1000) {
      throw httpError(400, 'VALIDATION', 'จำนวนลูกบอลต้องอยู่ระหว่าง 1 - 1,000 ลูก');
    }

    /* ตรวจช่วงเวลา: วันเวลาเริ่มต้องเป็นอนาคต (ถ้ากำหนด) และเวลาสิ้นสุดต้องอยู่หลังเวลาเริ่ม */
    const startsAt = body.startsAt || null;
    const endsAt = body.endsAt || null;
    const startDate = startsAt ? new Date(startsAt) : null;
    const endDate = endsAt ? new Date(endsAt) : null;
    if (startDate && Number.isNaN(startDate.getTime())) throw httpError(400, 'VALIDATION', 'วันเวลาเริ่มไม่ถูกต้อง');
    if (endDate && Number.isNaN(endDate.getTime())) throw httpError(400, 'VALIDATION', 'วันเวลาสิ้นสุดไม่ถูกต้อง');
    if (startDate && startDate.getTime() < Date.now() - 60 * 1000) {
      throw httpError(400, 'VALIDATION', 'เวลาเริ่มกิจกรรมต้องเป็นเวลาในอนาคต');
    }
    if (startDate && endDate && endDate.getTime() <= startDate.getTime()) {
      throw httpError(400, 'VALIDATION', 'เวลาสิ้นสุดต้องอยู่หลังเวลาเริ่มกิจกรรม');
    }

    /* ห้ามสร้างรอบใหม่ขณะที่ยังมีรอบเปิดอยู่/หยุดชั่วคราวและเหลือรางวัล */
    const activeRes = await tdb.listRows(DB, 'rounds', [
      sdk.Query.equal('status', ['ACTIVE', 'PAUSED']),
      sdk.Query.limit(10)
    ]);
    const active = (activeRes.rows || []).find((r) => Number(r.awardedPrizes) < Number(r.totalPrizes));
    if (active) {
      throw httpError(409, 'ROUND_LOCKED', `ยังมีรอบ "${active.name}" ที่เปิดอยู่และเหลือรางวัล ${active.totalPrizes - active.awardedPrizes} ชิ้น จึงยังเริ่มรอบใหม่ไม่ได้`);
    }

    const now = new Date().toISOString();
    const round = await tdb.createRow(DB, 'rounds', sdk.ID.unique(), {
      name,
      description,
      status: 'DRAFT',
      totalBalls: ballCount,
      openedBalls: 0,
      totalPrizes: 0,
      awardedPrizes: 0,
      startsAt,
      endsAt
    });

    try {
      await tdb.createRow(DB, 'audit_logs', sdk.ID.unique(), {
        action: 'ROUND_CREATED', actorEmail: email, detail: `สร้างรอบ "${name}" (${ballCount} ลูก)`, at: now
      });
    } catch { /* audit เป็นงานเสริม */ }

    await signal(tdb, 'round-created', round.$id);

    log(`create-round by ${email}: ${round.$id}`);
    return res.json({ ok: true, data: mapRound(round) });
  } catch (err) {
    error('create-round error: ' + (err?.message || err));
    const status = err?.status && Number.isInteger(err.status) ? err.status : 500;
    const code = err?.code || (status === 500 ? 'INTERNAL_ERROR' : 'ERROR');
    const message = status === 500 ? 'เกิดข้อผิดพลาดภายในระบบ กรุณาลองใหม่อีกครั้ง' : err.message;
    return res.json({ error: { code, message } }, status);
  }
};
