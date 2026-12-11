/* ============================================================
   HR Star Gift — get-game-state function
   อ่านสถานะเกมแบบกรองข้อมูลลับ: ส่งเฉพาะหมายเลขลูกที่ยังว่าง
   (ไม่มีตำแหน่งรางวัล) รายการรางวัลแบบสรุป และทำเนียบผู้โชคดี
   ============================================================ */

import * as sdk from 'node-appwrite';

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
    const body = req.bodyJson || {};
    const requestedRoundId = body.roundId || req.query?.roundId || null;
    const joinToken = String(body.joinToken || req.query?.joinToken || '').trim();
    const guestMode = body.guestMode === true;
    const guestId = String(body.guestId || req.query?.guestId || '').trim();

    /* ผู้ใช้ (ถ้ามี) สำหรับ myPlay/myHistory/isAdmin — ใช้รหัสจากส่วนหัวที่ระบบแนบให้ก่อน */
    let me = null;
    const headerUserId = guestMode ? '' : (getHeader(req, 'x-appwrite-user-id') || '');
    if (!guestMode) {
      if (headerUserId) {
        me = { $id: headerUserId };
      } else {
        const jwt = getHeader(req, 'x-appwrite-jwt') || '';
        if (jwt) {
          try {
            const userClient = new sdk.Client().setEndpoint(ENDPOINT).setProject(PROJECT_ID).setJWT(jwt);
            me = await new sdk.Account(userClient).get();
          } catch { me = null; }
        }
      }
    }
    /* ผู้เข้าร่วมผ่าน QR (ไม่ล็อกอิน): ใช้ guestId ที่ผูกกับเครื่อง — ยอมรับเฉพาะเมื่อมาพร้อมลิงก์ QR */
    if (!me && joinToken && /^[A-Za-z0-9_-]{16,64}$/.test(guestId)) {
      me = { $id: guestId, guest: true };
    }
    let isAdmin = false;
    if (me) {
      try {
        if (!me.email && headerUserId && sdk.Users) {
          me = await new sdk.Users(serverClient(req)).get(headerUserId);
        }
        const myEmail = String(me.email || '').toLowerCase();
        if (myEmail) {
          isAdmin = myEmail === 'pongka@kku.ac.th';
          if (!isAdmin) {
            const adm = await tdb.listRows(DB, 'admins', [sdk.Query.equal('email', myEmail), sdk.Query.limit(1)]);
            isAdmin = (adm.rows || []).length > 0;
          }
        }
      } catch { /* ไม่ทราบสิทธิ์ -> ถือว่าไม่ใช่แอดมินฝั่งแสดงผล (เซิร์ฟเวอร์ยังบังคับสิทธิ์อยู่ดี) */ }
    }

    /* เลือกรอบ: QR เข้าร่วม > ที่ระบุ > ACTIVE > รางวัลหมดล่าสุด > ล่าสุด */
    let round = null;
    let joinError = null;

    if (joinToken) {
      if (!/^[A-Za-z0-9_-]{16,64}$/.test(joinToken)) {
        joinError = { code: 'INVALID', message: 'ลิงก์ QR นี้ไม่ถูกต้อง กรุณาสแกนจากผู้ดูแลระบบอีกครั้ง' };
      } else {
        const found = await tdb.listRows(DB, 'rounds', [sdk.Query.equal('joinToken', joinToken), sdk.Query.limit(1)]);
        round = (found.rows || [])[0] || null;
        if (!round) {
          joinError = { code: 'INVALID', message: 'ลิงก์ QR นี้ถูกปิดใช้งานแล้ว กรุณาติดต่อผู้ดูแลระบบ' };
        } else if (round.status === 'COMPLETED') {
          joinError = {
            code: 'CLOSED',
            message: `กิจกรรม "${round.name}" ปิดแล้ว`,
            roundName: round.name
          };
          round = null;
        }
      }
    }

    if (!round && !joinError && requestedRoundId) {
      try { round = await tdb.getRow(DB, 'rounds', requestedRoundId); } catch { round = null; }
    }
    if (!round && !joinError) {
      const all = await listAll(tdb, 'rounds', [], 100);
      all.sort((a, b) => new Date(b.$createdAt) - new Date(a.$createdAt));
      round =
        all.find((r) => r.status === 'ACTIVE') ||
        all.find((r) => r.status === 'PAUSED') ||
        all.find((r) => r.status === 'PRIZES_EXHAUSTED') ||
        all.find((r) => r.status === 'READY') ||
        all.find((r) => r.status === 'DRAFT') ||
        all[0] ||
        null;
    }

    if (!round) {
      return res.json({
        round: null, balls: [], prizes: [], winners: [], players: [],
        myPlay: null, myHistory: [], stats: null, isAdmin,
        joinError,
        serverTime: new Date().toISOString()
      });
    }

    const [availableBalls, prizes, winners, plays, users] = await Promise.all([
      listAll(tdb, 'balls', [sdk.Query.equal('roundId', round.$id), sdk.Query.equal('status', 'available'), sdk.Query.orderAsc('number')]),
      listAll(tdb, 'prizes', [sdk.Query.equal('roundId', round.$id), sdk.Query.orderAsc('sortOrder')]),
      listAll(tdb, 'winners', [sdk.Query.equal('roundId', round.$id), sdk.Query.orderDesc('wonAt')], 200),
      listAll(tdb, 'plays', [sdk.Query.equal('roundId', round.$id)]),
      listAll(tdb, 'users', [], 500)
    ]);

    const userById = new Map(users.map((u) => [u.$id, u]));
    const players = plays.map((p) => {
      const u = userById.get(p.userId) || {};
      return {
        userId: p.userId,
        userName: p.userName || u.name || '',
        userEmail: u.email || p.userEmail || '',
        isGuest: !!p.isGuest,
        ballNumber: p.ballNumber,
        playedAt: p.playedAt || null
      };
    }).sort((a, b) => new Date(b.playedAt) - new Date(a.playedAt));

    const totalPrizes = prizes.reduce((s, p) => s + (Number(p.quantity) || 0), 0);
    const awardedPrizes = prizes.reduce((s, p) => s + (Number(p.awarded) || 0), 0);
    const exhausted = round.status === 'PRIZES_EXHAUSTED' || (totalPrizes > 0 && awardedPrizes >= totalPrizes);

    let myPlay = null;
    let myHistory = [];
    if (me) {
      const mine = plays.filter((p) => p.userId === me.$id);
      let roundNameById = {};
      try {
        (await listAll(tdb, 'rounds', [], 100)).forEach((r) => { roundNameById[r.$id] = r.name; });
      } catch { /* ข้ามชื่อรอบ */ }
      myHistory = mine
        .sort((a, b) => new Date(b.playedAt) - new Date(a.playedAt))
        .map((p) => ({
          id: p.$id,
          roundId: p.roundId,
          roundName: roundNameById[p.roundId] || '—',
          ballNumber: p.ballNumber,
          prizeTitle: p.prizeTitle,
          prizeImageUrl: p.prizeImageUrl,
          playedAt: p.playedAt
        }));
      const found = mine.find((p) => p.roundId === round.$id) || null;
      if (found) {
        myPlay = {
          id: found.$id,
          ballNumber: found.ballNumber,
          prizeTitle: found.prizeTitle,
          prizeImageUrl: found.prizeImageUrl,
          playedAt: found.playedAt
        };
      }
    }

    log(`get-game-state round=${round.$id} balls=${availableBalls.length}`);
    return res.json({
      round: {
        id: round.$id,
        name: round.name,
        description: round.description || '',
        status: exhausted && round.status === 'ACTIVE' ? 'PRIZES_EXHAUSTED' : round.status,
        startsAt: round.startsAt || null,
        endsAt: round.endsAt || null,
        totalBalls: round.totalBalls,
        openedBalls: round.openedBalls,
        remainingBalls: Math.max(0, round.totalBalls - round.openedBalls),
        totalPrizes,
        awardedPrizes,
        remainingPrizes: Math.max(0, totalPrizes - awardedPrizes)
      },
      balls: availableBalls.map((b) => ({ id: b.$id, number: b.number })),
      prizes: prizes.map((p) => ({
        id: p.$id,
        title: p.title,
        description: p.description || '',
        imageUrl: p.imageUrl || '',
        quantity: p.quantity,
        awarded: p.awarded,
        remaining: Math.max(0, p.quantity - p.awarded)
      })),
      winners: winners.map((w) => ({
        id: w.$id,
        userName: w.userName,
        userEmail: w.userEmail || '',
        avatarUrl: w.avatarUrl || '',
        prizeTitle: w.prizeTitle,
        prizeImageUrl: w.prizeImageUrl || '',
        ballNumber: w.ballNumber,
        isGuest: !!w.isGuest,
        wonAt: w.wonAt
      })),
      players,
      myPlay,
      myHistory,
      isAdmin,
      stats: {
        remainingBalls: Math.max(0, round.totalBalls - round.openedBalls),
        remainingPrizes: Math.max(0, totalPrizes - awardedPrizes),
        players: new Set(plays.map((p) => p.userId)).size,
        winners: winners.length
      },
      serverTime: new Date().toISOString()
    });
  } catch (err) {
    error('get-game-state error: ' + (err?.message || err));
    return res.json({ error: { code: 'INTERNAL_ERROR', message: 'เกิดข้อผิดพลาดภายในระบบ กรุณาลองใหม่อีกครั้ง' } }, 500);
  }
};
