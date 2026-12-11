/* ============================================================
   HR Star Gift — admin-actions function (เฉพาะแอดมิน)
   ศูนย์รวมคำสั่งจัดการ: รอบ/รางวัล/ผู้โชคดี/ผู้เล่น/ตั้งค่า/ภาพรวม/Audit
   ส่งคำสั่งผ่าน { action: "...", ...payload }
   ============================================================ */

import * as sdk from 'node-appwrite';
import { InputFile } from 'node-appwrite/file';
import { randomBytes } from 'node:crypto';
import { signal } from './signal.js';
import { planPrizeBallAdjust } from './prize-balls.js';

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
  let adminRow = null;
  let isAdmin = email === PRIMARY_ADMIN;
  if (!isAdmin) {
    const res = await tdb.listRows(DB, 'admins', [sdk.Query.equal('email', email), sdk.Query.limit(1)]);
    adminRow = (res.rows || [])[0] || null;
    isAdmin = !!adminRow;
  }
  if (!isAdmin) throw httpError(403, 'FORBIDDEN', 'เฉพาะผู้ดูแลระบบเท่านั้น');
  const isPrimary = email === PRIMARY_ADMIN || !!adminRow?.isPrimary;
  return { me, email, isPrimary };
}

/* การตั้งค่าหลัก (โหมดอนุญาต, รายชื่ออนุญาต) และการเพิ่ม/ถอดผู้ดูแล
   ทำได้เฉพาะผู้ดูแลหลักเท่านั้น — ตรวจที่เซิร์ฟเวอร์ทุกครั้ง */
function requirePrimary(isPrimary) {
  if (!isPrimary) {
    throw httpError(403, 'PRIMARY_ONLY', 'เฉพาะผู้ดูแลหลัก (pongka@kku.ac.th) เท่านั้นที่ทำรายการนี้ได้');
  }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const normalizeEmail = (v) => String(v || '').trim().toLowerCase();

function parseDate(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? NaN : d;
}
/* ตรวจช่วงเวลาของรอบ: ต้องเป็นวันที่ถูกต้อง และถ้ามีทั้งคู่ endsAt ต้องอยู่หลัง startsAt */
function validateWindow(startsAt, endsAt, { futureStart = false } = {}) {
  const s = parseDate(startsAt);
  const e = parseDate(endsAt);
  if (Number.isNaN(s)) throw httpError(400, 'VALIDATION', 'วันเวลาเริ่มไม่ถูกต้อง');
  if (Number.isNaN(e)) throw httpError(400, 'VALIDATION', 'วันเวลาสิ้นสุดไม่ถูกต้อง');
  if (s && e && e.getTime() <= s.getTime()) {
    throw httpError(400, 'VALIDATION', 'เวลาสิ้นสุดต้องอยู่หลังเวลาเริ่มกิจกรรม');
  }
  if (futureStart && s && s.getTime() < Date.now() - 60 * 1000) {
    throw httpError(400, 'VALIDATION', 'เวลาเริ่มกิจกรรมต้องเป็นเวลาในอนาคต');
  }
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
async function audit(tdb, email, action, detail) {
  try {
    await tdb.createRow(DB, 'audit_logs', sdk.ID.unique(), { action, actorEmail: email, detail, at: new Date().toISOString() });
  } catch { /* audit เป็นงานเสริม */ }
}
async function getRoundOr404(tdb, roundId) {
  if (!roundId) throw httpError(400, 'VALIDATION', 'กรุณาระบุรอบกิจกรรม');
  try { return await tdb.getRow(DB, 'rounds', roundId); }
  catch { throw httpError(404, 'NOT_FOUND', 'ไม่พบรอบกิจกรรม'); }
}
async function syncRoundTotals(tdb, roundId) {
  const prizes = await listAll(tdb, 'prizes', [sdk.Query.equal('roundId', roundId)]);
  const totalPrizes = prizes.reduce((s, p) => s + (Number(p.quantity) || 0), 0);
  const awardedPrizes = prizes.reduce((s, p) => s + (Number(p.awarded) || 0), 0);
  try { await tdb.updateRow(DB, 'rounds', roundId, { totalPrizes, awardedPrizes }); } catch { /* ignore */ }
  return { totalPrizes, awardedPrizes, prizes };
}

/* ---------- รูปภาพรางวัล (Appwrite Storage) ---------- */
const PRIZE_BUCKET = 'prize_images';
function prizeImageFileId(url) {
  const m = new RegExp(`/storage/buckets/${PRIZE_BUCKET}/files/([A-Za-z0-9._-]+)(?:/|$)`).exec(String(url || ''));
  return m ? m[1] : '';
}
async function deletePrizeImageFile(req, url) {
  const fileId = prizeImageFileId(url);
  if (!fileId) return;
  try {
    await new sdk.Storage(serverClient(req)).deleteFile({ bucketId: PRIZE_BUCKET, fileId });
  } catch { /* ไฟล์อาจถูกลบไปแล้ว */ }
}

const mapRound = (r) => r ? {
  id: r.$id, name: r.name, description: r.description || '', status: r.status,
  totalBalls: r.totalBalls, openedBalls: r.openedBalls,
  totalPrizes: r.totalPrizes, awardedPrizes: r.awardedPrizes,
  startsAt: r.startsAt || null, endsAt: r.endsAt || null,
  startedAt: r.startedAt || null, completedAt: r.completedAt || null,
  joinEnabled: !!r.joinToken, joinToken: r.joinToken || null,
  createdAt: r.$createdAt, updatedAt: r.$updatedAt
} : null;
const mapPrize = (p) => ({
  id: p.$id, roundId: p.roundId, title: p.title, description: p.description || '',
  imageUrl: p.imageUrl || '', quantity: p.quantity, awarded: p.awarded,
  remaining: Math.max(0, p.quantity - p.awarded), sortOrder: p.sortOrder,
  createdAt: p.$createdAt, updatedAt: p.$updatedAt
});
const mapWinner = (w) => ({
  id: w.$id, roundId: w.roundId, roundName: w.roundName,
  userName: w.userName, userEmail: w.userEmail || '', avatarUrl: w.avatarUrl || '',
  prizeTitle: w.prizeTitle, prizeImageUrl: w.prizeImageUrl || '',
  ballNumber: w.ballNumber, wonAt: w.wonAt, isGuest: !!w.isGuest
});

export default async function ({ req, res, log, error }) {
  try {
    const tdb = serverTables(req);
    const { email, isPrimary } = await requireAdmin(req, tdb);
    const body = req.bodyJson || {};
    const action = String(body.action || '');

    if (action === 'listRounds') {
      const rounds = await listAll(tdb, 'rounds', [sdk.Query.orderAsc('$createdAt')]);
      rounds.sort((a, b) => new Date(b.$createdAt) - new Date(a.$createdAt));
      return res.json({ ok: true, data: rounds.map(mapRound) });
    }

    if (action === 'getRound') {
      const round = await getRoundOr404(tdb, body.roundId);
      return res.json({ ok: true, data: mapRound(round) });
    }

    /* อัปโหลดรูปที่ย่อ/บีบอัดจากเบราว์เซอร์แล้วขึ้น Storage (คืน URL สั้น ๆ เก็บในตาราง) */
    if (action === 'uploadPrizeImage') {
      const raw = String(body.dataUrl || '').trim();
      const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(raw);
      if (!m) throw httpError(400, 'VALIDATION', 'ไฟล์รูปภาพต้องเป็น PNG, JPG หรือ WebP เท่านั้น');
      const mime = m[1];
      const buffer = Buffer.from(m[2].replace(/\s+/g, ''), 'base64');
      if (!buffer.length) throw httpError(400, 'VALIDATION', 'ไม่พบข้อมูลรูปภาพ');
      if (buffer.length > 1024 * 1024) throw httpError(400, 'IMAGE_TOO_LARGE', 'รูปภาพใหญ่เกิน 1 MB กรุณาเลือกรูปอื่น');
      const ext = mime === 'image/png' ? 'png' : mime === 'image/jpeg' ? 'jpg' : 'webp';
      const storage = new sdk.Storage(serverClient(req));
      let file;
      try {
        file = await storage.createFile({
          bucketId: PRIZE_BUCKET,
          fileId: sdk.ID.unique(),
          file: InputFile.fromBuffer(buffer, `prize-${Date.now()}.${ext}`)
        });
      } catch (e) {
        error('uploadPrizeImage storage error: ' + (e?.message || e) + ' | code=' + (e?.code || '') + ' | bytes=' + buffer.length);
        throw httpError(502, 'STORAGE_ERROR', 'อัปโหลดรูปไม่สำเร็จ: ' + (e?.message || 'storage error'));
      }
      const url = `${ENDPOINT.replace(/\/+$/, '')}/storage/buckets/${PRIZE_BUCKET}/files/${file.$id}/view?project=${PROJECT_ID}`;
      return res.json({ ok: true, data: { fileId: file.$id, url } });
    }

    if (action === 'deletePrizeImage') {
      await deletePrizeImageFile(req, body.url);
      return res.json({ ok: true, data: true });
    }

    if (action === 'updateRound') {
      const patch = body.patch || body;
      const round = await getRoundOr404(tdb, body.roundId || patch.roundId);
      if (!['DRAFT', 'PAUSED'].includes(round.status)) {
        throw httpError(409, 'ROUND_LOCKED', 'แก้ไขได้เฉพาะรอบฉบับร่างหรือรอบที่หยุดชั่วคราวเท่านั้น');
      }
      const data = {};
      if (patch.name !== undefined) {
        const name = String(patch.name).trim();
        if (name.length < 3) throw httpError(400, 'VALIDATION', 'ชื่อรอบต้องมีอย่างน้อย 3 ตัวอักษร');
        data.name = name;
      }
      if (patch.description !== undefined) data.description = String(patch.description || '').trim() || null;
      if (patch.ballCount !== undefined) {
        const balls = Number(patch.ballCount);
        if (!Number.isInteger(balls) || balls < 1 || balls > 1000) throw httpError(400, 'VALIDATION', 'จำนวนลูกบอลต้องอยู่ระหว่าง 1 - 1,000 ลูก');
        if (round.status === 'PAUSED' && balls !== Number(round.totalBalls)) {
          throw httpError(400, 'VALIDATION', 'เปลี่ยนจำนวนลูกบอลไม่ได้หลังเริ่มเกมแล้ว');
        }
        const prizes = await listAll(tdb, 'prizes', [sdk.Query.equal('roundId', round.$id)]);
        const totalPrizes = prizes.reduce((s, p) => s + (Number(p.quantity) || 0), 0);
        if (balls < totalPrizes) throw httpError(400, 'VALIDATION', `จำนวนลูกบอล (${balls}) ต้องไม่น้อยกว่าจำนวนรางวัลทั้งหมด (${totalPrizes})`);
        data.totalBalls = balls;
      }
      if (patch.startsAt !== undefined || patch.endsAt !== undefined) {
        const nextStart = patch.startsAt !== undefined ? (patch.startsAt || null) : (round.startsAt || null);
        const nextEnd = patch.endsAt !== undefined ? (patch.endsAt || null) : (round.endsAt || null);
        validateWindow(nextStart, nextEnd);
        if (patch.startsAt !== undefined) data.startsAt = nextStart;
        if (patch.endsAt !== undefined) data.endsAt = nextEnd;
      }
      const updated = await tdb.updateRow(DB, 'rounds', round.$id, data);
      await audit(tdb, email, 'ROUND_UPDATED', `แก้ไขข้อมูลรอบ "${updated.name}"`);
      await signal(tdb, 'round-updated', round.$id);
      return res.json({ ok: true, data: mapRound(updated) });
    }

    if (action === 'deleteRound') {
      const round = await getRoundOr404(tdb, body.roundId);
      if (round.status !== 'DRAFT') throw httpError(409, 'ROUND_LOCKED', 'ลบได้เฉพาะรอบฉบับร่างที่ยังไม่เริ่มเกม');
      const plays = await listAll(tdb, 'plays', [sdk.Query.equal('roundId', round.$id)]);
      if (plays.length) throw httpError(409, 'ROUND_LOCKED', 'รอบนี้มีประวัติการเล่นแล้ว จึงลบไม่ได้');
      for (const p of await listAll(tdb, 'prizes', [sdk.Query.equal('roundId', round.$id)])) {
        await deletePrizeImageFile(req, p.imageUrl);
        await tdb.deleteRow(DB, 'prizes', p.$id);
      }
      for (const b of await listAll(tdb, 'balls', [sdk.Query.equal('roundId', round.$id)])) await tdb.deleteRow(DB, 'balls', b.$id);
      await tdb.deleteRow(DB, 'rounds', round.$id);
      await audit(tdb, email, 'ROUND_DELETED', `ลบรอบฉบับร่าง "${round.name}"`);
      await signal(tdb, 'round-deleted', round.$id);
      return res.json({ ok: true, data: true });
    }

    /* ปิดรอบถาวร: ทำได้เมื่อแจกของรางวัลครบแล้วเท่านั้น (ยกเลิกกลางคันใช้ cancelRound) */
    if (action === 'completeRound') {
      const round = await getRoundOr404(tdb, body.roundId);
      if (round.status === 'COMPLETED') throw httpError(409, 'ROUND_LOCKED', 'รอบนี้ปิดไปแล้ว');
      if (round.status !== 'PRIZES_EXHAUSTED') {
        throw httpError(409, 'ROUND_LOCKED', 'ปิดรอบได้เมื่อรางวัลถูกแจกครบแล้วเท่านั้น — ถ้าต้องการหยุดกลางคันให้ใช้ “ยกเลิกกิจกรรม”');
      }
      const updated = await tdb.updateRow(DB, 'rounds', round.$id, { status: 'COMPLETED', completedAt: new Date().toISOString() });
      await audit(tdb, email, 'ROUND_COMPLETED', `ปิดรอบ "${updated.name}"`);
      await signal(tdb, 'round-completed', round.$id);
      return res.json({ ok: true, data: mapRound(updated) });
    }

    /* หยุดรอบชั่วคราว: ผู้เล่นเปิดลูกไม่ได้ แต่ข้อมูลรอบ/รางวัล/ลูกบอลยังอยู่ครบ */
    if (action === 'pauseRound') {
      const round = await getRoundOr404(tdb, body.roundId);
      if (round.status !== 'ACTIVE') throw httpError(409, 'ROUND_LOCKED', 'หยุดได้เฉพาะรอบที่กำลังเปิดอยู่เท่านั้น');
      const updated = await tdb.updateRow(DB, 'rounds', round.$id, { status: 'PAUSED' });
      await audit(tdb, email, 'ROUND_PAUSED', `หยุดรอบ "${updated.name}" ชั่วคราว`);
      await signal(tdb, 'round-updated', round.$id);
      return res.json({ ok: true, data: mapRound(updated) });
    }

    /* กลับมาเล่นต่อจากรอบที่หยุดไว้ โดยใช้ลูกบอล/รางวัลชุดเดิม */
    if (action === 'resumeRound') {
      const round = await getRoundOr404(tdb, body.roundId);
      if (round.status !== 'PAUSED') throw httpError(409, 'ROUND_LOCKED', 'กลับมาเล่นต่อได้เฉพาะรอบที่หยุดชั่วคราวเท่านั้น');
      const activeRes = await tdb.listRows(DB, 'rounds', [sdk.Query.equal('status', 'ACTIVE'), sdk.Query.limit(5)]);
      const other = (activeRes.rows || []).find((r) => r.$id !== round.$id);
      if (other) throw httpError(409, 'ROUND_LOCKED', `ยังมีรอบ "${other.name}" เปิดอยู่ กรุณาหยุดหรือปิดรอบนั้นก่อน`);
      const updated = await tdb.updateRow(DB, 'rounds', round.$id, { status: 'ACTIVE' });
      await audit(tdb, email, 'ROUND_RESUMED', `กลับมาเล่นต่อรอบ "${updated.name}"`);
      await signal(tdb, 'round-updated', round.$id);
      return res.json({ ok: true, data: mapRound(updated) });
    }

    /* ยกเลิกกิจกรรม: ปิดรอบทันทีโดยเก็บประวัติ/ผู้โชคดีเดิมไว้ */
    if (action === 'cancelRound') {
      const round = await getRoundOr404(tdb, body.roundId);
      if (round.status === 'DRAFT') {
        throw httpError(409, 'ROUND_LOCKED', 'รอบฉบับร่างที่ยังไม่เริ่มเกมไม่ต้องยกเลิก — ให้ลบรอบแทน');
      }
      if (round.status === 'COMPLETED') throw httpError(409, 'ROUND_LOCKED', 'รอบนี้ปิดหรือถูกยกเลิกไปแล้ว');
      const updated = await tdb.updateRow(DB, 'rounds', round.$id, { status: 'COMPLETED', completedAt: new Date().toISOString() });
      await audit(tdb, email, 'ROUND_CANCELLED', `ยกเลิกกิจกรรมรอบ "${updated.name}"`);
      await signal(tdb, 'round-completed', round.$id);
      return res.json({ ok: true, data: mapRound(updated) });
    }

    /* รีเซ็ตรอบ: ล้างผลการเล่น/ลูกบอล/ผู้โชคดีของรอบนี้ แล้วกลับไปเป็น DRAFT
       ใช้สำหรับทดสอบหรือเริ่มรอบเดิมใหม่ (เก็บการตั้งค่ารอบและรายการรางวัลไว้) */
    if (action === 'resetRound') {
      const round = await getRoundOr404(tdb, body.roundId);
      if (round.status === 'DRAFT') {
        throw httpError(409, 'ROUND_LOCKED', 'รอบนี้ยังเป็นฉบับร่างอยู่แล้ว ไม่มีผลการเล่นให้รีเซ็ต');
      }
      const confirmName = String(body.confirmName || '').trim();
      if (confirmName !== round.name) {
        throw httpError(400, 'VALIDATION', 'กรุณาพิมพ์ชื่อรอบให้ตรงเพื่อยืนยันการรีเซ็ต');
      }

      for (const w of await listAll(tdb, 'winners', [sdk.Query.equal('roundId', round.$id)])) {
        await tdb.deleteRow(DB, 'winners', w.$id);
      }
      for (const p of await listAll(tdb, 'plays', [sdk.Query.equal('roundId', round.$id)])) {
        await tdb.deleteRow(DB, 'plays', p.$id);
      }
      for (const b of await listAll(tdb, 'balls', [sdk.Query.equal('roundId', round.$id)])) {
        await tdb.deleteRow(DB, 'balls', b.$id);
      }
      for (const p of await listAll(tdb, 'prizes', [sdk.Query.equal('roundId', round.$id)])) {
        await tdb.updateRow(DB, 'prizes', p.$id, { awarded: 0 });
      }

      const updated = await tdb.updateRow(DB, 'rounds', round.$id, {
        status: 'DRAFT',
        openedBalls: 0,
        awardedPrizes: 0,
        startedAt: null,
        completedAt: null
      });
      await syncRoundTotals(tdb, round.$id);
      await audit(tdb, email, 'ROUND_RESET', `รีเซ็ตรอบ "${round.name}" (ล้างผลการเล่นและผู้โชคดีแล้วกลับเป็นฉบับร่าง)`);
      await signal(tdb, 'round-updated', round.$id);
      return res.json({ ok: true, data: mapRound(updated) });
    }

    /* ---------- QR เข้าร่วมกิจกรรม (ไม่บังคับ) ----------
       สร้างลิงก์/คิวอาร์โค้ดเฉพาะรอบ เพื่อให้ผู้เล่นสแกนแล้วเข้าหน้ารอบนั้นได้ทันที
       ตัวคิวอาร์ไม่ให้สิทธิ์พิเศษ: ผู้เล่นยังต้องล็อกอิน Google และผ่านเงื่อนไขสิทธิ์ตามปกติ */
    if (action === 'enableRoundJoin') {
      const round = await getRoundOr404(tdb, body.roundId);
      if (round.status === 'COMPLETED') {
        throw httpError(409, 'ROUND_LOCKED', 'รอบนี้ปิดแล้ว ไม่สามารถสร้าง QR เข้าร่วมได้');
      }
      const token = randomBytes(24).toString('base64url');
      const updated = await tdb.updateRow(DB, 'rounds', round.$id, { joinToken: token });
      await audit(tdb, email, 'ROUND_QR_ENABLED', `สร้าง QR เข้าร่วมกิจกรรมรอบ "${round.name}"`);
      return res.json({ ok: true, data: mapRound(updated) });
    }

    if (action === 'disableRoundJoin') {
      const round = await getRoundOr404(tdb, body.roundId);
      const updated = await tdb.updateRow(DB, 'rounds', round.$id, { joinToken: null });
      await audit(tdb, email, 'ROUND_QR_DISABLED', `ปิด QR เข้าร่วมกิจกรรมรอบ "${round.name}"`);
      return res.json({ ok: true, data: mapRound(updated) });
    }

    if (action === 'listPrizes') {
      const round = await getRoundOr404(tdb, body.roundId);
      const prizes = await listAll(tdb, 'prizes', [sdk.Query.equal('roundId', round.$id), sdk.Query.orderAsc('sortOrder')]);
      prizes.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
      return res.json({ ok: true, data: prizes.map(mapPrize) });
    }

    if (action === 'savePrize') {
      const round = await getRoundOr404(tdb, body.roundId);
      const isPaused = round.status === 'PAUSED';
      if (round.status !== 'DRAFT' && !isPaused) {
        throw httpError(409, 'ROUND_LOCKED', 'เพิ่ม/แก้ไขรางวัลได้เฉพาะรอบฉบับร่าง (DRAFT) หรือระหว่างหยุดชั่วคราว (PAUSED) เท่านั้น');
      }
      /* โหมดฉุกเฉินแก้ได้เฉพาะรางวัลที่มีอยู่ — เพิ่มรายการใหม่กลางงานไม่ได้ */
      if (isPaused && !body.id) {
        throw httpError(409, 'ROUND_LOCKED', 'ระหว่างกิจกรรมแก้ไขได้เฉพาะรางวัลที่มีอยู่แล้ว ไม่สามารถเพิ่มรางวัลใหม่ได้');
      }
      const title = String(body.title || '').trim();
      if (title.length < 2) throw httpError(400, 'VALIDATION', 'กรุณากรอกชื่อรางวัลอย่างน้อย 2 ตัวอักษร');
      if (title.length > 120) throw httpError(400, 'VALIDATION', 'ชื่อรางวัลยาวเกินไป (สูงสุด 120 ตัวอักษร)');
      const qty = Number(body.quantity);
      if (!Number.isInteger(qty) || qty < 1) throw httpError(400, 'VALIDATION', 'จำนวนรางวัลต้องเป็นจำนวนเต็มตั้งแต่ 1 ชิ้นขึ้นไป');
      if (qty > 1000) throw httpError(400, 'VALIDATION', 'จำนวนรางวัลต่อรายการต้องไม่เกิน 1,000 ชิ้น');
      const description = String(body.description || '').trim() || null;
      if (description && description.length > 500) {
        throw httpError(400, 'VALIDATION', 'รายละเอียดรางวัลยาวเกินไป (สูงสุด 500 ตัวอักษร)');
      }
      const imageRaw = String(body.imageUrl || '').trim();
      /* รองรับเฉพาะลิงก์ https/http (รูปที่อัปโหลดขึ้น Storage หรือรูปตัวอย่างแบบ absolute) */
      if (imageRaw) {
        if (!/^https?:\/\//i.test(imageRaw)) {
          throw httpError(400, 'VALIDATION', 'รูปภาพของรางวัลต้องเป็นลิงก์ https:// ที่ได้จากการอัปโหลดหรือรูปตัวอย่างในระบบ');
        }
        if (imageRaw.length > 2000) {
          throw httpError(400, 'VALIDATION', 'ลิงก์รูปภาพยาวเกินไป กรุณาอัปโหลดรูปใหม่');
        }
      }
      const imageUrl = imageRaw || null;

      /* รวมจำนวนรางวัลทั้งหมดในรอบ (หลังบันทึก) ต้องไม่เกินจำนวนลูกบอล */
      const siblings = await listAll(tdb, 'prizes', [sdk.Query.equal('roundId', round.$id)]);
      const otherTotal = siblings
        .filter((p) => p.$id !== body.id)
        .reduce((s, p) => s + (Number(p.quantity) || 0), 0);
      const grandTotal = otherTotal + qty;
      if (grandTotal > Number(round.totalBalls)) {
        throw httpError(
          400, 'VALIDATION',
          `รางวัลรวม ${grandTotal} ชิ้น เกินจำนวนลูกบอล ${round.totalBalls} ลูก — กรุณาลดจำนวนรางวัลหรือเพิ่มลูกบอลก่อน`
        );
      }

      let saved;
      if (body.id) {
        let prize;
        try { prize = await tdb.getRow(DB, 'prizes', body.id); }
        catch { throw httpError(404, 'NOT_FOUND', 'ไม่พบของรางวัล'); }
        if (prize.roundId !== round.$id) throw httpError(400, 'VALIDATION', 'ของรางวัลนี้ไม่ได้อยู่ในรอบที่ระบุ');
        if (prize.awarded > qty) throw httpError(400, 'VALIDATION', 'จำนวนรางวัลต้องไม่น้อยกว่าจำนวนที่แจกไปแล้ว');

        /* โหมดฉุกเฉิน: จำนวนรางวัลผูกกับลูกบอลที่ยังไม่เปิด ต้องขยับให้ตรงกันก่อนบันทึก */
        let ballPlan = null;
        if (isPaused) {
          const delta = qty - (Number(prize.quantity) || 0);
          if (delta !== 0) {
            const availableBalls = await listAll(tdb, 'balls', [
              sdk.Query.equal('roundId', round.$id),
              sdk.Query.equal('status', 'available')
            ]);
            ballPlan = planPrizeBallAdjust({ availableBalls, prizeId: prize.$id, delta });
            if (!ballPlan.ok) {
              throw httpError(409, 'ROUND_LOCKED', delta > 0
                ? `เพิ่มจำนวนได้อีกไม่เกิน ${ballPlan.limit} ชิ้น เพราะเหลือลูกบอลว่างที่ยังไม่เปิดเพียง ${ballPlan.limit} ลูก`
                : 'ไม่สามารถลดจำนวนได้ เพราะลูกบอลที่ผูกกับรางวัลนี้ถูกเปิดไปแล้ว');
            }
          }
        }

        saved = await tdb.updateRow(DB, 'prizes', prize.$id, { title, description, imageUrl, quantity: qty });
        for (const ballId of ballPlan?.assign || []) {
          await tdb.updateRow(DB, 'balls', ballId, { prizeId: prize.$id });
        }
        for (const ballId of ballPlan?.clear || []) {
          await tdb.updateRow(DB, 'balls', ballId, { prizeId: null });
        }
        /* ระหว่างกิจกรรมห้ามลบรูปเดิม เพราะผู้โชคดีที่ได้ไปแล้วยังอ้างอิงรูปนั้นอยู่ */
        if (prize.imageUrl && prize.imageUrl !== imageUrl && !isPaused) {
          await deletePrizeImageFile(req, prize.imageUrl);
        }
        await audit(tdb, email, isPaused ? 'PRIZE_EMERGENCY_UPDATED' : 'PRIZE_UPDATED',
          isPaused
            ? `[แก้ไขฉุกเฉินระหว่างกิจกรรม] แก้ไขรางวัล "${title}" จำนวน ${qty} ชิ้น`
            : `แก้ไขรางวัล "${title}" จำนวน ${qty} ชิ้น`);
      } else {
        const existing = await listAll(tdb, 'prizes', [sdk.Query.equal('roundId', round.$id)]);
        const maxOrder = existing.reduce((m, p) => Math.max(m, p.sortOrder ?? -1), -1);
        saved = await tdb.createRow(DB, 'prizes', sdk.ID.unique(), {
          roundId: round.$id, title, description, imageUrl, quantity: qty, awarded: 0, sortOrder: maxOrder + 1
        });
        await audit(tdb, email, 'PRIZE_CREATED', `เพิ่มรางวัล "${title}" จำนวน ${qty} ชิ้น`);
      }
      await syncRoundTotals(tdb, round.$id);
      await signal(tdb, 'prize-saved', round.$id);
      return res.json({ ok: true, data: mapPrize(saved) });
    }

    if (action === 'deletePrize') {
      let prize;
      try { prize = await tdb.getRow(DB, 'prizes', body.prizeId); }
      catch { throw httpError(404, 'NOT_FOUND', 'ไม่พบของรางวัล'); }
      const round = await getRoundOr404(tdb, prize.roundId);
      if (round.status !== 'DRAFT') throw httpError(409, 'ROUND_LOCKED', 'ลบรางวัลได้เฉพาะรอบฉบับร่างเท่านั้น');
      if (prize.awarded > 0) throw httpError(409, 'ROUND_LOCKED', 'รางวัลนี้ถูกแจกไปแล้ว จึงลบไม่ได้');
      await tdb.deleteRow(DB, 'prizes', prize.$id);
      await deletePrizeImageFile(req, prize.imageUrl);
      await syncRoundTotals(tdb, round.$id);
      await audit(tdb, email, 'PRIZE_DELETED', `ลบรางวัล "${prize.title}"`);
      await signal(tdb, 'prize-deleted', round.$id);
      return res.json({ ok: true, data: true });
    }

    if (action === 'listWinners') {
      const queries = [];
      if (body.roundId) queries.push(sdk.Query.equal('roundId', body.roundId));
      queries.push(sdk.Query.orderDesc('wonAt'));
      let winners = await listAll(tdb, 'winners', queries);
      const term = String(body.search || '').trim().toLowerCase();
      if (term) {
        winners = winners.filter((w) =>
          [w.userName, w.userEmail, w.prizeTitle].some((v) => String(v || '').toLowerCase().includes(term)));
      }
      winners.sort((a, b) => new Date(b.wonAt) - new Date(a.wonAt));
      return res.json({ ok: true, data: winners.map(mapWinner) });
    }

    if (action === 'listPlayers') {
      const [users, plays] = await Promise.all([
        listAll(tdb, 'users', [sdk.Query.orderAsc('email')]),
        listAll(tdb, 'plays', [])
      ]);
      const agg = new Map();
      for (const p of plays) {
        const a = agg.get(p.userId) || { plays: 0, wins: 0, name: '', isGuest: false, playedAt: null };
        a.plays += 1;
        if (p.prizeId) a.wins += 1;
        if (p.userName) a.name = p.userName;
        if (p.isGuest) a.isGuest = true;
        if (!a.playedAt || new Date(p.playedAt) > new Date(a.playedAt)) a.playedAt = p.playedAt;
        agg.set(p.userId, a);
      }
      const data = users.map((u) => ({
        id: u.$id, name: u.name, email: u.email, avatarUrl: u.avatarUrl || '',
        playsCount: agg.get(u.$id)?.plays || 0,
        winsCount: agg.get(u.$id)?.wins || 0,
        lastLoginAt: u.lastLoginAt || null,
        createdAt: u.$createdAt,
        isGuest: false
      }));
      /* ผู้เข้าร่วมผ่าน QR ไม่มีบัญชี Google — เพิ่มให้เห็นในรายชื่อผู้เล่นด้วย */
      const knownUserIds = new Set(users.map((u) => u.$id));
      for (const [userId, a] of agg) {
        if (knownUserIds.has(userId)) continue;
        data.push({
          id: userId, name: a.name || 'ผู้เข้าร่วมผ่าน QR', email: '', avatarUrl: '',
          playsCount: a.plays, winsCount: a.wins,
          lastLoginAt: a.playedAt, createdAt: a.playedAt, isGuest: true
        });
      }
      data.sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'th'));
      return res.json({ ok: true, data });
    }

    if (action === 'getSettings') {
      let settings = { accessMode: 'kku', allowlist: [] };
      try {
        const s = await tdb.getRow(DB, 'system_settings', 'main');
        settings = { accessMode: s.accessMode || 'kku', allowlist: s.allowlist || [] };
      } catch { /* ใช้ค่าเริ่มต้น */ }
      const admins = await listAll(tdb, 'admins', [sdk.Query.orderAsc('email')]);
      return res.json({
        ok: true,
        data: {
          ...settings,
          isPrimary,
          you: { email, isPrimary },
          admins: admins.map((a) => ({ id: a.$id, email: a.email, name: a.name || '', isPrimary: !!a.isPrimary }))
        }
      });
    }

    if (action === 'updateSettings') {
      requirePrimary(isPrimary);
      const mode = String(body.accessMode || '');
      if (!['all', 'kku', 'allowlist'].includes(mode)) throw httpError(400, 'VALIDATION', 'โหมดสิทธิ์ไม่ถูกต้อง');
      let allowlist = [];
      if (Array.isArray(body.allowlist)) allowlist = body.allowlist;
      else if (typeof body.allowlist === 'string') allowlist = body.allowlist.split(/[\n,]+/);
      allowlist = [...new Set(allowlist.map((e) => String(e).trim().toLowerCase()).filter(Boolean))];
      if (allowlist.length > 1000) throw httpError(400, 'VALIDATION', 'รายชื่ออีเมลอนุญาตมากเกินไป (สูงสุด 1,000 รายการ)');
      const badEmail = allowlist.find((e) => !EMAIL_RE.test(e) || e.length > 255);
      if (badEmail) throw httpError(400, 'VALIDATION', `อีเมลไม่ถูกต้อง: ${badEmail}`);
      const data = { accessMode: mode, allowlist, updatedAt: new Date().toISOString() };
      let saved;
      if (typeof tdb.upsertRow === 'function') saved = await tdb.upsertRow(DB, 'system_settings', 'main', data);
      else {
        try { saved = await tdb.createRow(DB, 'system_settings', 'main', data); }
        catch { saved = await tdb.updateRow(DB, 'system_settings', 'main', data); }
      }
      await audit(tdb, email, 'SETTINGS_UPDATED', `เปลี่ยนโหมดสิทธิ์เข้าเล่นเป็น ${mode}`);
      await signal(tdb, 'settings-updated');
      return res.json({ ok: true, data: { accessMode: saved.accessMode, allowlist: saved.allowlist || [] } });
    }

    if (action === 'addAdmin') {
      requirePrimary(isPrimary);
      const newEmail = normalizeEmail(body.email);
      if (!newEmail || newEmail.length > 255 || !EMAIL_RE.test(newEmail)) {
        throw httpError(400, 'VALIDATION', 'กรุณากรอกอีเมลผู้ดูแลให้ถูกต้อง');
      }
      if (newEmail === PRIMARY_ADMIN) throw httpError(409, 'ALREADY_ADMIN', 'อีเมลนี้เป็นผู้ดูแลหลักของระบบอยู่แล้ว');
      const exists = await tdb.listRows(DB, 'admins', [sdk.Query.equal('email', newEmail), sdk.Query.limit(1)]);
      if ((exists.rows || []).length) throw httpError(409, 'ALREADY_ADMIN', 'อีเมลนี้เป็นผู้ดูแลระบบอยู่แล้ว');
      const name = String(body.name || '').trim().slice(0, 255) || null;
      const row = await tdb.createRow(DB, 'admins', sdk.ID.unique(), { email: newEmail, name, isPrimary: false });
      await audit(tdb, email, 'ADMIN_ADDED', `เพิ่มผู้ดูแลระบบ ${newEmail}`);
      return res.json({ ok: true, data: { id: row.$id, email: row.email, name: row.name || '', isPrimary: false } });
    }

    if (action === 'removeAdmin') {
      requirePrimary(isPrimary);
      const adminId = String(body.adminId || '').trim();
      const targetEmail = normalizeEmail(body.email);
      let row = null;
      if (adminId) {
        try { row = await tdb.getRow(DB, 'admins', adminId); }
        catch { throw httpError(404, 'NOT_FOUND', 'ไม่พบผู้ดูแลรายนี้'); }
      } else if (targetEmail) {
        const res = await tdb.listRows(DB, 'admins', [sdk.Query.equal('email', targetEmail), sdk.Query.limit(1)]);
        row = (res.rows || [])[0] || null;
      }
      if (!row) throw httpError(404, 'NOT_FOUND', 'ไม่พบผู้ดูแลรายนี้');
      const rowEmail = normalizeEmail(row.email);
      if (row.isPrimary || rowEmail === PRIMARY_ADMIN) {
        throw httpError(409, 'PROTECTED_ADMIN', 'ถอดผู้ดูแลหลักออกจากระบบไม่ได้');
      }
      if (rowEmail === email) throw httpError(409, 'PROTECTED_ADMIN', 'ถอดตัวเองออกจากรายชื่อผู้ดูแลไม่ได้');
      await tdb.deleteRow(DB, 'admins', row.$id);
      await audit(tdb, email, 'ADMIN_REMOVED', `ถอดผู้ดูแลระบบ ${rowEmail}`);
      return res.json({ ok: true, data: true });
    }

    if (action === 'getOverview') {
      const [rounds, plays, winners] = await Promise.all([
        listAll(tdb, 'rounds', []),
        listAll(tdb, 'plays', []),
        listAll(tdb, 'winners', [sdk.Query.orderDesc('wonAt')], 200)
      ]);
      rounds.sort((a, b) => new Date(b.$createdAt) - new Date(a.$createdAt));
      winners.sort((a, b) => new Date(b.wonAt) - new Date(a.wonAt));
      const totals = rounds.reduce((s, r) => ({
        totalBalls: s.totalBalls + (Number(r.totalBalls) || 0),
        openedBalls: s.openedBalls + (Number(r.openedBalls) || 0),
        totalPrizes: s.totalPrizes + (Number(r.totalPrizes) || 0),
        awardedPrizes: s.awardedPrizes + (Number(r.awardedPrizes) || 0)
      }), { totalBalls: 0, openedBalls: 0, totalPrizes: 0, awardedPrizes: 0 });
      return res.json({
        ok: true,
        data: {
          stats: {
            rounds: rounds.length,
            players: new Set(plays.map((p) => p.userId)).size,
            ...totals,
            remainingPrizes: Math.max(0, totals.totalPrizes - totals.awardedPrizes),
            winners: winners.length
          },
          activeRound: mapRound(rounds.find((r) => r.status === 'ACTIVE') || rounds.find((r) => r.status === 'PAUSED') || null),
          rounds: rounds.map(mapRound),
          latestWinners: winners.slice(0, 10).map(mapWinner)
        }
      });
    }

    if (action === 'listAuditLogs') {
      const rows = await listAll(tdb, 'audit_logs', [sdk.Query.orderDesc('at')], 500);
      rows.sort((a, b) => new Date(b.at) - new Date(a.at));
      const limit = Math.min(300, Math.max(1, Number(body.limit) || 100));
      return res.json({
        ok: true,
        data: rows.slice(0, limit).map((a) => ({
          id: a.$id, action: a.action, actorEmail: a.actorEmail || '', detail: a.detail || '', at: a.at, createdAt: a.$createdAt
        }))
      });
    }

    throw httpError(400, 'VALIDATION', `ไม่รู้จักคำสั่ง: ${action || '(ว่าง)'}`);
  } catch (err) {
    error('admin-actions error: ' + (err?.message || err));
    const status = err?.status && Number.isInteger(err.status) ? err.status : 500;
    const code = err?.code || (status === 500 ? 'INTERNAL_ERROR' : 'ERROR');
    const message = status === 500 ? 'เกิดข้อผิดพลาดภายในระบบ กรุณาลองใหม่อีกครั้ง' : err.message;
    return res.json({ error: { code, message } }, status);
  }
};
