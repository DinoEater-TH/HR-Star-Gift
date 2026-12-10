/* ============================================================
   HR Star Gift — open-ball function
   เปิดลูกบอล: ตัดสินผลทั้งหมดฝั่งเซิร์ฟเวอร์ (ตำแหน่งรางวัลไม่เคยออกจากเซิร์ฟเวอร์)
   การกันเปิดซ้ำ/เปิดลูกเดียวกัน ใช้ดัชนี unique ของฐานข้อมูลเป็นตัวตัดสินสุดท้าย
   ============================================================ */

import * as sdk from 'node-appwrite';
import { signal } from './signal.js';

const ENDPOINT = process.env.APPWRITE_FUNCTION_API_ENDPOINT || 'https://sgp.cloud.appwrite.io/v1';
const PROJECT_ID = process.env.APPWRITE_FUNCTION_PROJECT_ID || '6b18192ed4df28375534';
const DB = 'hr_star_gift';
function getHeader(req, name) {
  try { return req.headers?.[name] || req.raw?.headers?.get?.(name) || ''; } catch { return ''; }
}


function serverClient(req) {
  const apiKey = getHeader(req, 'x-appwrite-key') || process.env.APPWRITE_API_KEY || process.env.APPWRITE_FUNCTION_API_KEY || '';
  return new sdk.Client().setEndpoint(ENDPOINT).setProject(PROJECT_ID).setKey(apiKey);
}

function serverTables(req) {
  const TablesDB = sdk.TablesDB || sdk.Databases;
  return new TablesDB(serverClient(req));
}

function fail(res, status, code, message) {
  return res.json({ error: { code, message } }, status);
}

async function increment(tdb, tableId, rowId, column) {
  if (typeof tdb.incrementRowColumn === 'function') {
    return tdb.incrementRowColumn(DB, tableId, rowId, column, 1);
  }
  const row = await tdb.getRow(DB, tableId, rowId);
  return tdb.updateRow(DB, tableId, rowId, { [column]: (Number(row[column]) || 0) + 1 });
}

export default async function ({ req, res, log, error }) {
  try {
    /* ---------- ผู้ใช้: จากส่วนหัวที่ระบบแนบให้ (ไว้ใจได้ ส่งปลอมจากไคลเอนต์ไม่ได้) หรือ JWT ---------- */
    let me = null;
    const headerUserId = getHeader(req, 'x-appwrite-user-id') || '';
    if (headerUserId && sdk.Users) {
      try { me = await new sdk.Users(serverClient(req)).get(headerUserId); }
      catch (e) { log('users.get failed: ' + (e?.message || e)); }
    }
    if (!me) {
      const jwt = getHeader(req, 'x-appwrite-jwt') || '';
      if (!jwt) return fail(res, 401, 'AUTH_REQUIRED', 'กรุณาเข้าสู่ระบบก่อนเปิดลูกบอล');
      const userClient = new sdk.Client().setEndpoint(ENDPOINT).setProject(PROJECT_ID).setJWT(jwt);
      me = await new sdk.Account(userClient).get();
    }
    const userId = me.$id;
    const email = String(me.email || '').toLowerCase();
    const userName = me.name || email.split('@')[0];
    const avatarUrl = me.prefs?.picture || me.prefs?.avatarUrl || '';

    const tdb = serverTables(req);

    /* ---------- การตั้งค่าสิทธิ์เข้าเล่น + เช็กแอดมิน ---------- */
    let settings = { accessMode: 'kku', allowlist: [] };
    try {
      const s = await tdb.getRow(DB, 'system_settings', 'main');
      settings = { accessMode: s.accessMode || 'kku', allowlist: s.allowlist || [] };
    } catch { /* ใช้ค่าเริ่มต้น */ }

    let isAdmin = false;
    try {
      const admins = await tdb.listRows(DB, 'admins', [sdk.Query.equal('email', email), sdk.Query.limit(1)]);
      isAdmin = (admins.rows || []).length > 0;
    } catch { /* ไม่ใช่แอดมิน */ }

    if (!isAdmin) {
      const mode = settings.accessMode || 'kku';
      const allowed =
        mode === 'all' ? true :
        mode === 'kku' ? email.endsWith('@kku.ac.th') :
        (settings.allowlist || []).map((e) => String(e).toLowerCase()).includes(email);
      if (!allowed) {
        const message = mode === 'allowlist'
          ? 'อีเมลของคุณยังไม่อยู่ในรายการอนุญาตสำหรับกิจกรรมนี้ กรุณาติดต่อผู้ดูแลระบบ'
          : mode === 'kku'
            ? 'ระบบอนุญาตเฉพาะบัญชีอีเมล @kku.ac.th เท่านั้น หากคุณเป็นบุคลากร มหาวิทยาลัยขอนแก่น กรุณาเข้าสู่ระบบด้วยบัญชีอีเมลมหาวิทยาลัย'
            : 'คุณไม่มีสิทธิ์เข้าร่วมกิจกรรมนี้';
        return fail(res, 403, 'ACCESS_DENIED', message);
      }
    }

    /* ---------- รอบที่เปิดอยู่ ---------- */
    const activeRes = await tdb.listRows(DB, 'rounds', [
      sdk.Query.equal('status', 'ACTIVE'),
      sdk.Query.orderDesc('$createdAt'),
      sdk.Query.limit(1)
    ]);
    let round = (activeRes.rows || [])[0] || null;
    if (!round) {
      const pausedRes = await tdb.listRows(DB, 'rounds', [
        sdk.Query.equal('status', 'PAUSED'),
        sdk.Query.orderDesc('$createdAt'),
        sdk.Query.limit(1)
      ]);
      if ((pausedRes.rows || []).length) {
        return fail(res, 409, 'ROUND_PAUSED', 'กิจกรรมถูกหยุดชั่วคราว ผู้ดูแลระบบกำลังแก้ไขข้อมูล กรุณารอสักครู่แล้วลองใหม่อีกครั้ง');
      }
      const exhaustedRes = await tdb.listRows(DB, 'rounds', [sdk.Query.equal('status', 'PRIZES_EXHAUSTED'), sdk.Query.limit(1)]);
      if ((exhaustedRes.rows || []).length) {
        return fail(res, 409, 'PRIZES_EXHAUSTED', 'รางวัลทั้งหมดถูกแจกเรียบร้อยแล้ว');
      }
      return fail(res, 404, 'NO_ACTIVE_ROUND', 'ยังไม่มีรอบกิจกรรมที่เปิดอยู่');
    }

    /* ---------- ใช้สิทธิ์ไปแล้วหรือยัง ---------- */
    const existing = await tdb.listRows(DB, 'plays', [
      sdk.Query.equal('roundId', round.$id),
      sdk.Query.equal('userId', userId),
      sdk.Query.limit(1)
    ]);
    if ((existing.rows || []).length) {
      return fail(res, 409, 'ALREADY_PLAYED', 'คุณได้ใช้สิทธิ์เปิดลูกบอลในรอบนี้แล้ว');
    }

    /* ---------- ลูกบอลที่เลือก ---------- */
    const body = req.bodyJson || {};
    const ballId = body.ballId || body.ball_id || '';
    if (!ballId) return fail(res, 400, 'VALIDATION', 'กรุณาระบุลูกบอลที่ต้องการเปิด');
    let ball;
    try {
      ball = await tdb.getRow(DB, 'balls', ballId);
    } catch {
      return fail(res, 404, 'BALL_NOT_FOUND', 'ไม่พบลูกบอลนี้ในรอบกิจกรรม');
    }
    if (ball.roundId !== round.$id) return fail(res, 404, 'BALL_NOT_FOUND', 'ไม่พบลูกบอลนี้ในรอบกิจกรรม');
    if (ball.status !== 'available') return fail(res, 409, 'BALL_TAKEN', 'ลูกบอลนี้ถูกเปิดไปแล้ว กรุณาเลือกลูกบอลใหม่');

    let prize = null;
    if (ball.prizeId) {
      try {
        const p = await tdb.getRow(DB, 'prizes', ball.prizeId);
        if (p.roundId === round.$id) prize = p;
      } catch { prize = null; }
    }

    const now = new Date().toISOString();

    /* ---------- ซิงก์โปรไฟล์ผู้ใช้ ---------- */
    try {
      const profile = { googleId: userId, name: userName, email, avatarUrl: avatarUrl || null, lastLoginAt: now };
      if (typeof tdb.upsertRow === 'function') {
        await tdb.upsertRow(DB, 'users', userId, profile);
      } else {
        try { await tdb.createRow(DB, 'users', userId, profile); }
        catch { await tdb.updateRow(DB, 'users', userId, profile); }
      }
    } catch { /* ไม่กระทบการเปิดลูก */ }

    /* ---------- จองลูกด้วยการสร้างประวัติการเล่น (unique กันชนทุกระดับ) ---------- */
    try {
      await tdb.createRow(DB, 'plays', sdk.ID.unique(), {
        roundId: round.$id,
        userId,
        userName,
        userEmail: email,
        avatarUrl: avatarUrl || null,
        ballId: ball.$id,
        ballNumber: ball.number,
        prizeId: prize ? prize.$id : null,
        prizeTitle: prize ? prize.title : null,
        prizeImageUrl: prize ? (prize.imageUrl || null) : null,
        playedAt: now
      });
    } catch (err) {
      const mine = await tdb.listRows(DB, 'plays', [
        sdk.Query.equal('roundId', round.$id),
        sdk.Query.equal('userId', userId),
        sdk.Query.limit(1)
      ]).catch(() => ({ rows: [] }));
      if ((mine.rows || []).length) {
        return fail(res, 409, 'ALREADY_PLAYED', 'คุณได้ใช้สิทธิ์เปิดลูกบอลในรอบนี้แล้ว');
      }
      return fail(res, 409, 'BALL_TAKEN', 'ลูกบอลนี้ถูกเปิดไปแล้ว กรุณาเลือกลูกบอลใหม่');
    }

    /* ---------- บันทึกลูกถูกเปิด + นับรางวัล/รอบ ---------- */
    await tdb.updateRow(DB, 'balls', ball.$id, { status: 'opened', openedBy: userId, openedAt: now });

    if (prize) {
      await increment(tdb, 'prizes', prize.$id, 'awarded');
      try {
        await tdb.createRow(DB, 'winners', sdk.ID.unique(), {
          roundId: round.$id,
          roundName: round.name,
          userId,
          userName,
          userEmail: email,
          avatarUrl: avatarUrl || null,
          prizeId: prize.$id,
          prizeTitle: prize.title,
          prizeImageUrl: prize.imageUrl || null,
          ballNumber: ball.number,
          wonAt: now
        }, ['read("any")']);
      } catch { /* ไม่กระทบผลรางวัล */ }
      await increment(tdb, 'rounds', round.$id, 'awardedPrizes');
    }
    await increment(tdb, 'rounds', round.$id, 'openedBalls');

    let fresh = round;
    try { fresh = await tdb.getRow(DB, 'rounds', round.$id); } catch { /* ใช้ค่าเดิม */ }
    if (fresh.status === 'ACTIVE' && fresh.totalPrizes > 0 && fresh.awardedPrizes >= fresh.totalPrizes) {
      try {
        fresh = await tdb.updateRow(DB, 'rounds', round.$id, { status: 'PRIZES_EXHAUSTED', completedAt: now });
      } catch { /* รอบถัดไปจะปิดเองเมื่ออ่านครั้งถัดไป */ }
    }

    try {
      await tdb.createRow(DB, 'audit_logs', sdk.ID.unique(), {
        action: 'BALL_OPENED',
        actorEmail: email,
        detail: `เปิดลูกบอลหมายเลข ${ball.number} รอบ "${round.name}"${prize ? ` ได้รางวัล "${prize.title}"` : ''}`,
        at: now
      });
    } catch { /* audit เป็นงานเสริม */ }

    await signal(tdb, 'ball-opened', round.$id);

    log(`open-ball user=${userId} ball=${ball.number} prize=${prize ? prize.title : '-'}`);

    return res.json({
      ballNumber: ball.number,
      hasPrize: !!prize,
      prize: prize ? {
        id: prize.$id,
        title: prize.title,
        description: prize.description || '',
        imageUrl: prize.imageUrl || ''
      } : null,
      roundStatus: fresh.status,
      remainingBalls: Math.max(0, fresh.totalBalls - fresh.openedBalls),
      remainingPrizes: Math.max(0, fresh.totalPrizes - fresh.awardedPrizes),
      playerName: userName
    });
  } catch (err) {
    error('open-ball error: ' + (err?.message || err));
    return res.json({ error: { code: 'INTERNAL_ERROR', message: 'เกิดข้อผิดพลาดภายในระบบ กรุณาลองใหม่อีกครั้ง' } }, 500);
  }
};
