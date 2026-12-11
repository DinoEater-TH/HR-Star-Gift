/* ============================================================
   HR Star Gift — demo-backend.js  (ใช้เฉพาะโหมดสาธิต)
   ------------------------------------------------------------
   ⚠️ นี่คือ "ตัวจำลอง Backend" สำหรับโหมดสาธิต เพื่อทดสอบหน้าจอ
      ข้อมูลเก็บใน localStorage ของเบราว์เซอร์ และซิงก์ข้ามแท็บ
      ด้วย BroadcastChannel — ไม่ใช่ฐานข้อมูลจริงและห้ามใช้ในที่ทำงานจริง

   ใน Phase 2 ไฟล์นี้จะถูกแทนที่ด้วย data layer ที่เรียก Appwrite
   ผ่าน Appwrite Functions (การสุ่ม/ตรวจสิทธิ์เกิดขึ้นบนเซิร์ฟเวอร์เท่านั้น)
   ============================================================ */

import { CONFIG } from '../config.js';

const KEY = CONFIG.DEMO_STORAGE_KEY;
const SESSION_KEY = CONFIG.DEMO_SESSION_KEY;
const LOCK_KEY = 'hrsg.demo.lock.v1';
const SCHEMA_VERSION = 1;

/* ---------------------- Helpers ---------------------- */
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
const nowISO = () => new Date().toISOString();
const clone = (v) => JSON.parse(JSON.stringify(v));

function uid(prefix = 'id') {
  if (globalThis.crypto?.randomUUID) return `${prefix}_${crypto.randomUUID().replaceAll('-', '').slice(0, 20)}`;
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

function secureShuffle(array) {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    const j = buf[0] % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function error(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

/* ชื่อผู้เข้าร่วมผ่าน QR: ตัดอักขระควบคุม/ซ่อน ปรับช่องว่างให้เหลือช่องเดียว */
function normalizeGuestName(value) {
  return String(value || '')
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028\u2029]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
function nameKeyOf(name) {
  return normalizeGuestName(name).toLowerCase();
}
function nameLength(name) {
  return [...normalizeGuestName(name)].length;
}

function safeRead() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/* ---------------------- Seed data ---------------------- */
const AVATARS = [
  'assets/images/avatars/avatar-1.svg',
  'assets/images/avatars/avatar-2.svg',
  'assets/images/avatars/avatar-3.svg',
  'assets/images/avatars/avatar-4.svg',
  'assets/images/avatars/avatar-5.svg',
  'assets/images/avatars/avatar-6.svg'
];

const PRIZE_IMAGES = {
  phone: 'assets/images/prizes/phone.svg',
  giftcard: 'assets/images/prizes/giftcard.svg',
  bottle: 'assets/images/prizes/bottle.svg',
  shirt: 'assets/images/prizes/shirt.svg',
  special: 'assets/images/prizes/special.svg',
  voucher: 'assets/images/prizes/voucher.svg'
};

function seedUsers() {
  const people = [
    ['pongka@kku.ac.th', 'ปองกา แสงทอง', 0],
    ['somchai.j@kku.ac.th', 'สมชาย ใจดี', 1],
    ['siriporn.w@kku.ac.th', 'ศิริพร วงศ์ทอง', 2],
    ['anan.s@kku.ac.th', 'อนันต์ สุขสันต์', 3],
    ['kanyarat.p@kku.ac.th', 'กัญญารัตน์ พรหมมา', 4],
    ['thanakorn.r@kku.ac.th', 'ธนกร รัตนโชติ', 5],
    ['nattaporn.l@kku.ac.th', 'ณัฐพร เลิศวิไล', 0],
    ['wachirawit.k@kku.ac.th', 'วชิรวิทย์ ขันธ์ทอง', 2],
    ['pimchanok.t@kku.ac.th', 'พิมพ์ชนก ธีรวัฒน์', 3],
    ['nattapon.j@kku.ac.th', 'ณัฐพล ใจดี', 4],
    ['chayanon.m@kku.ac.th', 'ชญานนท์ มั่นคง', 5],
    ['ratchanee.s@kku.ac.th', 'รัชนี สุวรรณ', 1],
    ['kittisak.p@kku.ac.th', 'กิตติศักดิ์ ปิ่นทอง', 2],
    ['araya.n@kku.ac.th', 'อารยา นาคเกษม', 0]
  ];
  return people.map(([email, name, av], i) => ({
    id: `usr_${i + 1}`,
    googleId: `demo-google-${1000 + i}`,
    name,
    email,
    avatarUrl: AVATARS[av % AVATARS.length],
    createdAt: nowISO(),
    lastLoginAt: null
  }));
}

function buildBalls(roundId, count) {
  return Array.from({ length: count }, (_, i) => ({
    id: `ball_${roundId}_${i + 1}`,
    roundId,
    number: i + 1,
    status: 'available',
    prizeId: null,
    openedBy: null,
    openedAt: null
  }));
}

function assignPrizes(balls, prizes, roundId) {
  const units = [];
  for (const prize of prizes) {
    for (let i = 0; i < Number(prize.quantity); i++) units.push(prize.id);
  }
  const shuffledBalls = secureShuffle(balls.map((b) => b.id));
  const assignments = new Map();
  units.forEach((prizeId, i) => assignments.set(shuffledBalls[i], prizeId));
  return balls.map((b) => ({ ...b, prizeId: assignments.get(b.id) || null }));
}

function syncRoundCounters(state, round) {
  const balls = state.balls.filter((b) => b.roundId === round.id);
  const prizes = state.prizes.filter((p) => p.roundId === round.id);
  round.totalBalls = balls.length || round.totalBalls;
  round.openedBalls = balls.filter((b) => b.status === 'opened').length;
  round.totalPrizes = prizes.reduce((sum, p) => sum + Number(p.quantity), 0);
  round.awardedPrizes = prizes.reduce((sum, p) => sum + Number(p.awarded), 0);
  round.updatedAt = nowISO();
  if (round.status === 'ACTIVE' && round.totalPrizes > 0 && round.awardedPrizes >= round.totalPrizes) {
    round.status = 'PRIZES_EXHAUSTED';
    round.completedAt = nowISO();
  }
  return round;
}

function seedState() {
  const state = {
    version: SCHEMA_VERSION,
    users: seedUsers(),
    admins: [
      { id: 'adm_1', email: CONFIG.PRIMARY_ADMIN, name: 'ปองกา แสงทอง', createdAt: nowISO(), isPrimary: true }
    ],
    rounds: [],
    prizes: [],
    balls: [],
    plays: [],
    winners: [],
    settings: {
      accessMode: CONFIG.ACCESS_MODE,
      allowlist: [],
      soundDefault: true,
      boardShowEmails: false,
      updatedAt: nowISO()
    },
    auditLogs: []
  };

  const day = 24 * 60 * 60 * 1000;
  const now = Date.now();

  /* ---------- รอบที่ 1: รอบที่จบแล้ว (เก็บประวัติ) ---------- */
  const r1 = {
    id: 'rnd_newyear_2569',
    name: 'HR Star Gift ปีใหม่ 2569',
    description: 'กิจกรรมสุ่มของขวัญปีใหม่สำหรับบุคลากร กองทรัพยากรบุคคล',
    status: 'COMPLETED',
    totalBalls: 40,
    openedBalls: 40,
    totalPrizes: 8,
    awardedPrizes: 8,
    startsAt: new Date(now - 60 * day).toISOString(),
    endsAt: new Date(now - 59 * day).toISOString(),
    startedAt: new Date(now - 60 * day).toISOString(),
    completedAt: new Date(now - 59 * day).toISOString(),
    createdAt: new Date(now - 64 * day).toISOString(),
    updatedAt: new Date(now - 59 * day).toISOString(),
    createdBy: CONFIG.PRIMARY_ADMIN,
    isDemoSeed: true
  };
  state.rounds.push(r1);
  const r1Prizes = [
    ['หูฟังไร้สาย', 'หูฟัง Bluetooth รุ่นใหม่', PRIZE_IMAGES.phone, 1],
    ['บัตรของขวัญ 500 บาท', 'บัตรของขวัญร้านค้าออนไลน์', PRIZE_IMAGES.giftcard, 3],
    ['แก้วน้ำ HR', 'แก้วน้ำเก็บอุณหภูมิ สกรีนโลโก้ HR', PRIZE_IMAGES.bottle, 4]
  ].map(([title, description, imageUrl, quantity], i) => ({
    id: `prz_newyear_${i + 1}`,
    roundId: r1.id,
    title, description, imageUrl, quantity, awarded: quantity,
    sortOrder: i, createdAt: r1.createdAt, updatedAt: r1.createdAt
  }));
  state.prizes.push(...r1Prizes);

  const r1Balls = buildBalls(r1.id, 40);
  const r1Assigned = assignPrizes(r1Balls, r1Prizes, r1.id);
  state.balls.push(...r1Assigned);
  const r1Winners = [
    ['usr_2', 0], ['usr_3', 0], ['usr_4', 1], ['usr_5', 1], ['usr_6', 2], ['usr_7', 2], ['usr_8', 1], ['usr_9', 2]
  ];
  r1Winners.forEach(([userId, prizeIdx], i) => {
    const user = state.users.find((u) => u.id === userId);
    const prize = r1Prizes[prizeIdx];
    const ball = r1Assigned[(i * 5 + 2) % 40];
    const wonAt = new Date(now - (59 * day) + i * 60000 * 7).toISOString();
    state.winners.push({
      id: uid('win'),
      roundId: r1.id,
      roundName: r1.name,
      userId,
      userName: user.name,
      userEmail: user.email,
      avatarUrl: user.avatarUrl,
      prizeId: prize.id,
      prizeTitle: prize.title,
      prizeImageUrl: prize.imageUrl,
      ballNumber: ball.number,
      wonAt
    });
  });

  /* ---------- รอบที่ 2: รอบปัจจุบัน (กำลังเปิด) ---------- */
  const r2 = {
    id: 'rnd_hrday_2569',
    name: 'HR Star Gift งานกองทรัพยากรบุคคล 2569',
    description: 'กิจกรรมสุ่มรางวัลสำหรับผู้เข้าร่วมงาน กองทรัพยากรบุคคล มหาวิทยาลัยขอนแก่น',
    status: 'ACTIVE',
    totalBalls: 60,
    openedBalls: 0,
    totalPrizes: 0,
    awardedPrizes: 0,
    startsAt: new Date(now - 3 * 60 * 60 * 1000).toISOString(),
    endsAt: new Date(now + 5 * 60 * 60 * 1000).toISOString(),
    startedAt: new Date(now - 3 * 60 * 60 * 1000).toISOString(),
    completedAt: null,
    createdAt: new Date(now - day).toISOString(),
    updatedAt: nowISO(),
    createdBy: CONFIG.PRIMARY_ADMIN,
    isDemoSeed: true
  };
  state.rounds.push(r2);
  const r2Prizes = [
    ['สมาร์ทโฟน iPhone 17 Pro Max', 'ของรางวัลใหญ่ประจำกิจกรรม', PRIZE_IMAGES.phone, 1],
    ['บัตรของขวัญ 1,000 บาท', 'บัตรของขวัญสำหรับช้อปปิ้งออนไลน์', PRIZE_IMAGES.giftcard, 5],
    ['กระบอกน้ำสแตนเลส HR', 'กระบอกน้ำเก็บอุณหภูมิ สกรีนโลโก้ HR', PRIZE_IMAGES.bottle, 12],
    ['เสื้อ HR Star Gift', 'เสื้อที่ระลึก Limited Edition', PRIZE_IMAGES.shirt, 15],
    ['รางวัลพิเศษ', 'ของที่ระลึกพิเศษจากกองทรัพยากรบุคคล', PRIZE_IMAGES.special, 2]
  ].map(([title, description, imageUrl, quantity], i) => ({
    id: `prz_hrday_${i + 1}`,
    roundId: r2.id,
    title, description, imageUrl, quantity, awarded: 0,
    sortOrder: i, createdAt: r2.createdAt, updatedAt: r2.createdAt
  }));
  state.prizes.push(...r2Prizes);

  let r2Balls = buildBalls(r2.id, 60);
  r2Balls = assignPrizes(r2Balls, r2Prizes, r2.id);
  state.balls.push(...r2Balls);

  // จำลองผู้เล่นที่เล่นไปแล้ว 10 คน (ให้กระดานมีข้อมูลน่าสนใจ)
  const alreadyPlayed = [1, 2, 3, 4, 5, 6, 7, 8, 10, 11];
  const playTimes = [190, 165, 140, 122, 101, 84, 63, 41, 26, 9];
  alreadyPlayed.forEach((userIdx, i) => {
    const user = state.users[userIdx];
    const prizeBall = r2Balls.find((b) => b.prizeId && b.status === 'available' && (i < 4 || i % 2 === 0));
    const emptyBall = r2Balls.find((b) => !b.prizeId && b.status === 'available');
    const ball = i < 5 ? (prizeBall || emptyBall) : (i % 2 === 0 ? prizeBall : emptyBall) || emptyBall;
    if (!ball) return;
    ball.status = 'opened';
    ball.openedBy = user.id;
    ball.openedAt = new Date(now - playTimes[i] * 60000).toISOString();
    const prize = ball.prizeId ? state.prizes.find((p) => p.id === ball.prizeId) : null;
    if (prize) prize.awarded += 1;
    state.plays.push({
      id: uid('play'),
      roundId: r2.id,
      userId: user.id,
      userName: user.name,
      userEmail: user.email,
      avatarUrl: user.avatarUrl,
      ballId: ball.id,
      ballNumber: ball.number,
      prizeId: prize?.id || null,
      prizeTitle: prize?.title || null,
      prizeImageUrl: prize?.imageUrl || null,
      playedAt: ball.openedAt
    });
    if (prize) {
      state.winners.push({
        id: uid('win'),
        roundId: r2.id,
        roundName: r2.name,
        userId: user.id,
        userName: user.name,
        userEmail: user.email,
        avatarUrl: user.avatarUrl,
        prizeId: prize.id,
        prizeTitle: prize.title,
        prizeImageUrl: prize.imageUrl,
        ballNumber: ball.number,
        wonAt: ball.openedAt
      });
    }
  });
  syncRoundCounters(state, r2);

  /* ---------- รอบที่ 3: ฉบับร่าง ---------- */
  const r3 = {
    id: 'rnd_special_draft',
    name: 'HR Star Gift กิจกรรมพิเศษ',
    description: 'รอบสำหรับกิจกรรมพิเศษภายในหน่วยงาน (ฉบับร่าง)',
    status: 'DRAFT',
    totalBalls: 30,
    openedBalls: 0,
    totalPrizes: 3,
    awardedPrizes: 0,
    startsAt: null,
    endsAt: null,
    startedAt: null,
    completedAt: null,
    createdAt: new Date(now - 2 * day).toISOString(),
    updatedAt: new Date(now - 2 * day).toISOString(),
    createdBy: CONFIG.PRIMARY_ADMIN,
    isDemoSeed: true
  };
  state.rounds.push(r3);
  const r3Prizes = [
    ['บัตรกำนัลร้านกาแฟ', 'บัตรกำนัลมูลค่า 300 บาท', PRIZE_IMAGES.voucher, 2],
    ['ของที่ระลึก HR', 'ของที่ระลึกสำหรับผู้โชคดี', PRIZE_IMAGES.special, 1]
  ].map(([title, description, imageUrl, quantity], i) => ({
    id: `prz_special_${i + 1}`,
    roundId: r3.id,
    title, description, imageUrl, quantity, awarded: 0,
    sortOrder: i, createdAt: r3.createdAt, updatedAt: r3.createdAt
  }));
  state.prizes.push(...r3Prizes);

  state.auditLogs.push(
    { id: uid('log'), action: 'ROUND_CREATED', actorEmail: CONFIG.PRIMARY_ADMIN, detail: `สร้างรอบ "${r3.name}"`, at: r3.createdAt },
    { id: uid('log'), action: 'ROUND_STARTED', actorEmail: CONFIG.PRIMARY_ADMIN, detail: `เริ่มรอบ "${r2.name}" พร้อมลูกบอล 60 ลูก`, at: r2.startedAt },
    { id: uid('log'), action: 'ROUND_COMPLETED', actorEmail: CONFIG.PRIMARY_ADMIN, detail: `รอบ "${r1.name}" แจกรางวัลครบแล้ว`, at: r1.completedAt }
  );

  return state;
}

/* ---------------------- State / events ---------------------- */
function readState() {
  const s = safeRead();
  if (!s || s.version !== SCHEMA_VERSION) {
    const fresh = seedState();
    writeState(fresh);
    return fresh;
  }
  return s;
}

let channel = null;
function getChannel() {
  if (channel !== null) return channel;
  if (typeof BroadcastChannel === 'undefined') { channel = false; return channel; }
  channel = new BroadcastChannel('hrsg-demo-events');
  return channel;
}

function writeState(state, event = null) {
  localStorage.setItem(KEY, JSON.stringify(state));
  if (event) emit(event.type, event.detail);
}

function emit(type, detail = {}) {
  const payload = { type, detail, at: Date.now() };
  try { getChannel()?.postMessage(payload); } catch { /* ignore */ }
  window.dispatchEvent(new CustomEvent('hrsg:realtime', { detail: payload }));
}

/* ---------------------- Auth / session ---------------------- */
function readSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

function writeSession(session) {
  if (!session) localStorage.removeItem(SESSION_KEY);
  else localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

function getSessionSync() {
  const session = readSession();
  if (!session) return null;
  const state = readState();
  const user = state.users.find((u) => u.id === session.userId);
  if (!user) return null;
  const isAdmin = state.admins.some((a) => a.email.toLowerCase() === user.email.toLowerCase());
  return { user: clone(user), isAdmin };
}

function isPrimaryAdmin(state, email) {
  const lower = String(email || '').toLowerCase();
  if (CONFIG.PRIMARY_ADMIN && String(CONFIG.PRIMARY_ADMIN).toLowerCase() === lower) return true;
  return (state.admins || []).some((a) => String(a.email).toLowerCase() === lower && a.isPrimary);
}

function hasAccess(state, email) {
  const lower = String(email).toLowerCase();
  // ผู้ดูแลระบบต้องเข้าได้เสมอ แม้ตั้งค่า allowlist ผิดพลาด เพื่อไม่ให้ล็อกตัวเองออกจากระบบ
  if ((state.admins || []).some((a) => String(a.email).toLowerCase() === lower)) return true;
  if (CONFIG.PRIMARY_ADMIN && String(CONFIG.PRIMARY_ADMIN).toLowerCase() === lower) return true;
  const mode = state.settings.accessMode || 'kku';
  if (mode === 'all') return true;
  if (mode === 'kku') return lower.endsWith('@kku.ac.th');
  return (state.settings.allowlist || []).map((e) => e.toLowerCase()).includes(lower);
}

function accessDeniedMessage(state) {
  if (state.settings.accessMode === 'kku') {
    return 'ระบบอนุญาตเฉพาะบัญชีอีเมล @kku.ac.th เท่านั้น หากคุณเป็นบุคลากร มหาวิทยาลัยขอนแก่น กรุณาเข้าสู่ระบบด้วยบัญชีอีเมลมหาวิทยาลัย';
  }
  if (state.settings.accessMode === 'allowlist') {
    return 'อีเมลของคุณยังไม่อยู่ในรายการอนุญาตสำหรับกิจกรรมนี้ กรุณาติดต่อผู้ดูแลระบบ';
  }
  return 'คุณไม่มีสิทธิ์เข้าร่วมกิจกรรมนี้';
}

function audit(state, action, detail) {
  const session = getSessionSync();
  state.auditLogs.unshift({
    id: uid('log'),
    action,
    actorEmail: session?.user?.email || 'system',
    detail,
    at: nowISO()
  });
  state.auditLogs = state.auditLogs.slice(0, 300);
}

/* ---------------------- Public API ---------------------- */
export const DemoBackend = {
  /* ---------- session ---------- */
  async getSession() {
    await delay(60);
    return getSessionSync();
  },

  async signInDemo(accountKey) {
    await delay(420);
    const state = readState();
    const isAdminLogin = accountKey === 'admin';
    const email = isAdminLogin ? CONFIG.PRIMARY_ADMIN : 'nattapon.j@kku.ac.th';
    const user = state.users.find((u) => u.email === email);
    if (!user) throw error('USER_NOT_FOUND', 'ไม่พบบัญชีทดลอง');

    if (!hasAccess(state, user.email)) {
      throw error('ACCESS_DENIED', accessDeniedMessage(state));
    }
    user.lastLoginAt = nowISO();
    writeSession({ userId: user.id, provider: 'google-demo', signedInAt: nowISO() });
    writeState(state, { type: 'session', detail: { userId: user.id } });
    return getSessionSync();
  },

  async signInEmailDemo(email) {
    await delay(420);
    const state = readState();
    let user = state.users.find((u) => u.email.toLowerCase() === String(email).toLowerCase());
    if (!user) {
      user = {
        id: uid('usr'),
        googleId: `demo-google-${Date.now()}`,
        name: email.split('@')[0],
        email,
        avatarUrl: '',
        createdAt: nowISO(),
        lastLoginAt: nowISO()
      };
      state.users.push(user);
    }
    if (!hasAccess(state, user.email)) {
      writeState(state);
      throw error('ACCESS_DENIED', accessDeniedMessage(state));
    }
    user.lastLoginAt = nowISO();
    writeSession({ userId: user.id, provider: 'google-demo', signedInAt: nowISO() });
    writeState(state, { type: 'session', detail: { userId: user.id } });
    return getSessionSync();
  },

  async signOut() {
    await delay(120);
    writeSession(null);
    emit('session', { userId: null });
    return true;
  },

  /* ---------- player ---------- */
  async getPublicGameState(roundId = null, joinToken = null) {
    await delay(160);
    const state = readState();
    let round = null;
    let joinError = null;

    if (joinToken) {
      round = state.rounds.find((r) => r.joinToken && r.joinToken === joinToken) || null;
      if (!round) {
        joinError = { code: 'INVALID', message: 'ลิงก์ QR นี้ถูกปิดใช้งานแล้ว กรุณาติดต่อผู้ดูแลระบบ' };
      } else if (round.status === 'COMPLETED') {
        joinError = { code: 'CLOSED', message: `กิจกรรม "${round.name}" ปิดแล้ว`, roundName: round.name };
        round = null;
      }
    }
    if (!round && !joinError) {
      round = roundId
        ? state.rounds.find((r) => r.id === roundId)
        : [...state.rounds].reverse().find((r) => r.status === 'ACTIVE' || r.status === 'PAUSED')
          || [...state.rounds].reverse().find((r) => r.status === 'PRIZES_EXHAUSTED')
          || [...state.rounds].reverse().find((r) => r.status === 'READY' || r.status === 'DRAFT');
    }

    if (!round) {
      return { round: null, balls: [], prizes: [], winners: [], players: [], stats: null, joinError, serverTime: nowISO() };
    }
    syncRoundCounters(state, round);

    const balls = state.balls
      .filter((b) => b.roundId === round.id && b.status === 'available')
      .map((b) => ({ id: b.id, number: b.number })) // ไม่ส่ง prizeId ไป frontend เด็ดขาด
      .sort((a, b) => a.number - b.number);

    const prizes = state.prizes
      .filter((p) => p.roundId === round.id)
      .map((p) => ({
        id: p.id,
        title: p.title,
        description: p.description,
        imageUrl: p.imageUrl,
        quantity: p.quantity,
        awarded: p.awarded,
        remaining: Math.max(0, p.quantity - p.awarded)
      }));

    const winners = state.winners
      .filter((w) => w.roundId === round.id)
      .sort((a, b) => new Date(b.wonAt) - new Date(a.wonAt))
      .map((w) => ({
        id: w.id,
        userName: w.userName,
        userEmail: w.userEmail || '',
        avatarUrl: w.avatarUrl,
        prizeTitle: w.prizeTitle,
        prizeImageUrl: w.prizeImageUrl,
        ballNumber: w.ballNumber,
        isGuest: !!w.isGuest,
        wonAt: w.wonAt
      }));

    const players = state.plays
      .filter((p) => p.roundId === round.id)
      .map((p) => {
        const u = state.users.find((x) => x.id === p.userId) || {};
        return {
          userId: p.userId,
          userName: p.userName || u.name || '',
          userEmail: u.email || p.userEmail || '',
          isGuest: !!p.isGuest,
          ballNumber: p.ballNumber,
          playedAt: p.playedAt || null
        };
      })
      .sort((a, b) => new Date(b.playedAt) - new Date(a.playedAt));

    return {
      round: {
        id: round.id,
        name: round.name,
        description: round.description,
        status: round.status,
        startsAt: round.startsAt,
        endsAt: round.endsAt,
        totalBalls: round.totalBalls,
        openedBalls: round.openedBalls,
        remainingBalls: Math.max(0, round.totalBalls - round.openedBalls),
        totalPrizes: round.totalPrizes,
        awardedPrizes: round.awardedPrizes,
        remainingPrizes: Math.max(0, round.totalPrizes - round.awardedPrizes)
      },
      balls,
      prizes,
      winners,
      players,
      stats: {
        remainingBalls: Math.max(0, round.totalBalls - round.openedBalls),
        remainingPrizes: Math.max(0, round.totalPrizes - round.awardedPrizes),
        players: new Set(state.plays.filter((p) => p.roundId === round.id).map((p) => p.userId)).size,
        winners: state.winners.filter((w) => w.roundId === round.id).length
      },
      serverTime: nowISO()
    };
  },

  async getPlayerState(joinToken = null, guest = null) {
    await delay(140);
    const guestMode = !!joinToken && !!guest?.mode;
    const session = guestMode ? null : getSessionSync();
    const state = readState();
    const base = await this.getPublicGameState(null, joinToken);
    /* ผู้เล่น = บัญชี Google หรือผู้เข้าร่วมผ่าน QR (guestId ที่ผูกกับเครื่อง)
       guestMode บังคับให้ใช้ชื่อที่พิมพ์ แม้เบราว์เซอร์จะมี session ค้างอยู่ */
    const identity = session
      ? { id: session.user.id }
      : (joinToken && guest?.id ? { id: String(guest.id) } : null);
    if (!base.round) return { ...base, session: session ? { user: clone(session.user), isAdmin: session.isAdmin } : null, myPlay: null, myHistory: [] };
    const myPlay = identity
      ? state.plays.find((p) => p.roundId === base.round.id && p.userId === identity.id)
      : null;
    const myHistory = identity
      ? state.plays
        .filter((p) => p.userId === identity.id)
        .sort((a, b) => new Date(b.playedAt) - new Date(a.playedAt))
        .map((p) => ({
          id: p.id,
          roundId: p.roundId,
          roundName: state.rounds.find((r) => r.id === p.roundId)?.name || '—',
          ballNumber: p.ballNumber,
          prizeTitle: p.prizeTitle,
          prizeImageUrl: p.prizeImageUrl,
          playedAt: p.playedAt
        }))
      : [];
    return {
      ...base,
      session: session ? { user: clone(session.user), isAdmin: session.isAdmin } : null,
      myPlay: myPlay ? {
        id: myPlay.id,
        ballNumber: myPlay.ballNumber,
        prizeTitle: myPlay.prizeTitle,
        prizeImageUrl: myPlay.prizeImageUrl,
        playedAt: myPlay.playedAt,
        isGuest: !!myPlay.isGuest
      } : null,
      myHistory
    };
  },

  async openBall(ballId, opts = {}) {
    await delay(360);
    const state = readState();
    const session = getSessionSync();

    /* ผู้เข้าร่วมผ่าน QR: ไม่ต้องล็อกอิน ใช้ guestId + ชื่อที่พิมพ์ (บังคับโหมดแขกเมื่อมาจาก QR) */
    const joinToken = String(opts.joinToken || '').trim();
    const guestMode = opts.guestMode === true;
    const guestId = String(opts.guestId || '').trim();
    const guestName = normalizeGuestName(opts.guestName);
    const isGuest = guestMode
      ? (!!joinToken && !!guestId && !!guestName)
      : (!session && !!joinToken && !!guestId && !!guestName);

    if (guestMode && !isGuest) {
      throw error('JOIN_INCOMPLETE', 'ข้อมูลเข้าร่วมกิจกรรมไม่ครบ กรุณาเปิดลิงก์ QR ใหม่อีกครั้ง');
    }
    if (!session && !isGuest) {
      throw error('AUTH_REQUIRED', 'กรุณาเข้าสู่ระบบก่อนเปิดลูกบอล');
    }

    let round;
    if (isGuest) {
      if (nameLength(guestName) < 2 || nameLength(guestName) > 60) {
        throw error('VALIDATION', 'กรุณากรอกชื่อ–นามสกุล 2–60 ตัวอักษร');
      }
      round = state.rounds.find((r) => r.joinToken && r.joinToken === joinToken) || null;
      if (!round) throw error('JOIN_INVALID', 'ลิงก์ QR นี้ถูกปิดใช้งานแล้ว กรุณาติดต่อผู้ดูแลระบบ');
      if (round.status === 'DRAFT' || round.status === 'READY') throw error('ROUND_NOT_STARTED', 'กิจกรรมนี้ยังไม่เริ่ม กรุณารอผู้ดูแลระบบเริ่มเกม');
      if (round.status === 'PAUSED') throw error('ROUND_PAUSED', 'กิจกรรมถูกหยุดชั่วคราว ผู้ดูแลระบบกำลังแก้ไขข้อมูล กรุณารอสักครู่แล้วลองใหม่อีกครั้ง');
      if (round.status === 'PRIZES_EXHAUSTED') throw error('PRIZES_EXHAUSTED', 'รางวัลทั้งหมดถูกแจกเรียบร้อยแล้ว');
      if (round.status !== 'ACTIVE') throw error('ROUND_CLOSED', 'กิจกรรมนี้ปิดแล้ว');
    } else {
      if (!hasAccess(state, session.user.email)) {
        throw error('ACCESS_DENIED', accessDeniedMessage(state));
      }
      round = [...state.rounds].reverse().find((r) => r.status === 'ACTIVE' && state.balls.some((b) => b.roundId === r.id));
      if (!round) {
        const paused = [...state.rounds].reverse().find((r) => r.status === 'PAUSED');
        if (paused) throw error('ROUND_PAUSED', 'กิจกรรมถูกหยุดชั่วคราว ผู้ดูแลระบบกำลังแก้ไขข้อมูล กรุณารอสักครู่แล้วลองใหม่อีกครั้ง');
        const exhausted = [...state.rounds].reverse().find((r) => r.status === 'PRIZES_EXHAUSTED');
        if (exhausted) throw error('PRIZES_EXHAUSTED', 'รางวัลทั้งหมดถูกแจกเรียบร้อยแล้ว');
        throw error('NO_ACTIVE_ROUND', 'ยังไม่มีรอบกิจกรรมที่เปิดอยู่');
      }
    }

    const identity = isGuest
      ? { id: guestId, name: guestName, email: '', avatarUrl: '', isGuest: true }
      : { id: session.user.id, name: session.user.name, email: session.user.email, avatarUrl: session.user.avatarUrl, isGuest: false };

    const existing = state.plays.find((p) => p.roundId === round.id && p.userId === identity.id);
    if (existing) throw error('ALREADY_PLAYED', 'คุณได้ใช้สิทธิ์เปิดลูกบอลในรอบนี้แล้ว');

    const nameKey = isGuest ? nameKeyOf(guestName) : null;
    if (isGuest) {
      const sameName = state.plays.find((p) => p.roundId === round.id && p.nameKey && p.nameKey === nameKey);
      if (sameName) throw error('NAME_TAKEN', 'ชื่อนี้ได้ใช้สิทธิ์เปิดลูกบอลในรอบนี้แล้ว หากเป็นคนละคน กรุณาเติมนามสกุลหรือชื่อเล่นให้ต่างกัน');
    }

    const ball = state.balls.find((b) => b.id === ballId && b.roundId === round.id);
    if (!ball) throw error('BALL_NOT_FOUND', 'ไม่พบลูกบอลนี้ในรอบกิจกรรม');
    if (ball.status !== 'available') {
      throw error('BALL_TAKEN', 'ลูกบอลนี้ถูกเปิดไปแล้ว กรุณาเลือกลูกบอลใหม่');
    }

    const startedAt = nowISO();
    ball.status = 'opened';
    ball.openedBy = identity.id;
    ball.openedAt = startedAt;

    const prize = ball.prizeId ? state.prizes.find((p) => p.id === ball.prizeId && p.roundId === round.id) : null;
    if (prize) prize.awarded = Number(prize.awarded) + 1;

    const play = {
      id: uid('play'),
      roundId: round.id,
      userId: identity.id,
      userName: identity.name,
      userEmail: identity.email,
      avatarUrl: identity.avatarUrl,
      ballId: ball.id,
      ballNumber: ball.number,
      prizeId: prize?.id || null,
      prizeTitle: prize?.title || null,
      prizeImageUrl: prize?.imageUrl || null,
      playedAt: startedAt,
      nameKey: nameKey || null,
      isGuest: !!identity.isGuest
    };
    state.plays.push(play);

    if (prize) {
      state.winners.push({
        id: uid('win'),
        roundId: round.id,
        roundName: round.name,
        userId: identity.id,
        userName: identity.name,
        userEmail: identity.email,
        avatarUrl: identity.avatarUrl,
        prizeId: prize.id,
        prizeTitle: prize.title,
        prizeImageUrl: prize.imageUrl,
        ballNumber: ball.number,
        wonAt: startedAt,
        isGuest: !!identity.isGuest
      });
    }

    syncRoundCounters(state, round);
    writeState(state, {
      type: 'ball-opened',
      detail: { roundId: round.id, ballNumber: ball.number, winner: !!prize, prizeTitle: prize?.title || null }
    });

    return {
      ballNumber: ball.number,
      hasPrize: !!prize,
      prize: prize ? {
        id: prize.id,
        title: prize.title,
        description: prize.description,
        imageUrl: prize.imageUrl
      } : null,
      roundStatus: round.status,
      remainingBalls: Math.max(0, round.totalBalls - round.openedBalls),
      remainingPrizes: Math.max(0, round.totalPrizes - round.awardedPrizes),
      playerName: identity.name
    };
  },

  /* ---------- admin ---------- */
  async listRounds() {
    await delay(120);
    const session = getSessionSync();
    if (!session?.isAdmin) throw error('FORBIDDEN', 'เฉพาะผู้ดูแลระบบเท่านั้น');
    const state = readState();
    state.rounds.forEach((r) => syncRoundCounters(state, r));
    return clone([...state.rounds].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)));
  },

  async getAdminOverview() {
    await delay(160);
    const session = getSessionSync();
    if (!session?.isAdmin) throw error('FORBIDDEN', 'เฉพาะผู้ดูแลระบบเท่านั้น');
    const state = readState();
    state.rounds.forEach((r) => syncRoundCounters(state, r));
    const current = [...state.rounds].reverse().find((r) => r.status === 'ACTIVE' || r.status === 'PAUSED' || r.status === 'PRIZES_EXHAUSTED');
    const currentPrizes = current ? state.prizes.filter((p) => p.roundId === current.id) : [];
    return {
      totals: {
        rounds: state.rounds.length,
        players: state.users.filter((u) => state.plays.some((p) => p.userId === u.id)).length,
        balls: state.balls.length,
        openedBalls: state.balls.filter((b) => b.status === 'opened').length,
        prizes: state.prizes.reduce((s, p) => s + Number(p.quantity), 0),
        awardedPrizes: state.prizes.reduce((s, p) => s + Number(p.awarded), 0),
        remainingPrizes: state.prizes.reduce((s, p) => s + Math.max(0, p.quantity - p.awarded), 0)
      },
      currentRound: current ? clone(current) : null,
      currentPrizes: clone(currentPrizes),
      recentWinners: clone(state.winners.slice(-6).reverse()),
      recentPlays: clone([...state.plays].sort((a, b) => new Date(b.playedAt) - new Date(a.playedAt)).slice(0, 8)),
      auditLogs: clone(state.auditLogs.slice(0, 12)),
      settings: clone(state.settings)
    };
  },

  async createRound({ name, description = '', ballCount, startsAt = null, endsAt = null }) {
    await delay(320);
    const session = getSessionSync();
    if (!session?.isAdmin) throw error('FORBIDDEN', 'เฉพาะผู้ดูแลระบบเท่านั้น');
    const state = readState();

    const title = String(name || '').trim();
    if (title.length < 3) throw error('VALIDATION', 'กรุณากรอกชื่อรอบกิจกรรมอย่างน้อย 3 ตัวอักษร');
    if (title.length > 255) throw error('VALIDATION', 'ชื่อรอบยาวเกินไป (สูงสุด 255 ตัวอักษร)');
    const desc = String(description || '').trim();
    if (desc.length > 2000) throw error('VALIDATION', 'รายละเอียดรอบยาวเกินไป (สูงสุด 2,000 ตัวอักษร)');
    const start = startsAt ? new Date(startsAt) : null;
    const end = endsAt ? new Date(endsAt) : null;
    if (start && Number.isNaN(start.getTime())) throw error('VALIDATION', 'วันเวลาเริ่มไม่ถูกต้อง');
    if (end && Number.isNaN(end.getTime())) throw error('VALIDATION', 'วันเวลาสิ้นสุดไม่ถูกต้อง');
    if (start && start.getTime() < Date.now() - 60 * 1000) throw error('VALIDATION', 'เวลาเริ่มกิจกรรมต้องเป็นเวลาในอนาคต');
    if (start && end && end.getTime() <= start.getTime()) throw error('VALIDATION', 'เวลาสิ้นสุดต้องอยู่หลังเวลาเริ่มกิจกรรม');
    const balls = Number(ballCount);
    if (!Number.isInteger(balls) || balls < CONFIG.MIN_BALLS || balls > CONFIG.MAX_BALLS) {
      throw error('VALIDATION', `จำนวนลูกบอลต้องอยู่ระหว่าง ${CONFIG.MIN_BALLS} - ${CONFIG.MAX_BALLS} ลูก`);
    }

    const blocking = state.rounds.find((r) => (r.status === 'ACTIVE' || r.status === 'PAUSED' || r.status === 'READY'));
    if (blocking) {
      const remaining = Math.max(0, blocking.totalPrizes - blocking.awardedPrizes);
      throw error(
        'ROUND_LOCKED',
        `ยังมีรอบ "${blocking.name}" ที่ยังไม่จบและเหลือรางวัล ${remaining} ชิ้น จึงยังสร้างรอบใหม่ไม่ได้`
      );
    }
    const exhausted = state.rounds.find((r) => r.status === 'PRIZES_EXHAUSTED');
    if (exhausted) {
      exhausted.status = 'COMPLETED';
      exhausted.completedAt = nowISO();
    }

    const round = {
      id: uid('rnd'),
      name: title,
      description: String(description || '').trim(),
      status: 'DRAFT',
      totalBalls: balls,
      openedBalls: 0,
      totalPrizes: 0,
      awardedPrizes: 0,
      startsAt,
      endsAt,
      startedAt: null,
      completedAt: null,
      createdAt: nowISO(),
      updatedAt: nowISO(),
      createdBy: session.user.email
    };
    state.rounds.push(round);
    audit(state, 'ROUND_CREATED', `สร้างรอบ "${round.name}" จำนวน ${balls} ลูก`);
    writeState(state, { type: 'round-created', detail: { roundId: round.id } });
    return clone(round);
  },

  async updateRound(roundId, patch) {
    await delay(220);
    const session = getSessionSync();
    if (!session?.isAdmin) throw error('FORBIDDEN', 'เฉพาะผู้ดูแลระบบเท่านั้น');
    const state = readState();
    const round = state.rounds.find((r) => r.id === roundId);
    if (!round) throw error('NOT_FOUND', 'ไม่พบรอบกิจกรรม');
    if (!['DRAFT', 'PAUSED'].includes(round.status)) {
      throw error('ROUND_LOCKED', 'แก้ไขได้เฉพาะรอบฉบับร่างหรือรอบที่หยุดชั่วคราวเท่านั้น');
    }

    if (patch.name !== undefined) {
      const title = String(patch.name).trim();
      if (title.length < 3) throw error('VALIDATION', 'ชื่อรอบต้องมีอย่างน้อย 3 ตัวอักษร');
      round.name = title;
    }
    if (patch.description !== undefined) {
      const desc = String(patch.description || '').trim();
      if (desc.length > 2000) throw error('VALIDATION', 'รายละเอียดรอบยาวเกินไป (สูงสุด 2,000 ตัวอักษร)');
      round.description = desc;
    }
    if (patch.ballCount !== undefined) {
      const balls = Number(patch.ballCount);
      if (!Number.isInteger(balls) || balls < CONFIG.MIN_BALLS || balls > CONFIG.MAX_BALLS) {
        throw error('VALIDATION', `จำนวนลูกบอลต้องอยู่ระหว่าง ${CONFIG.MIN_BALLS} - ${CONFIG.MAX_BALLS} ลูก`);
      }
      if (round.status === 'PAUSED' && balls !== Number(round.totalBalls)) {
        throw error('VALIDATION', 'เปลี่ยนจำนวนลูกบอลไม่ได้หลังเริ่มเกมแล้ว');
      }
      if (balls < round.totalPrizes) {
        throw error('VALIDATION', `จำนวนลูกบอล (${balls}) ต้องไม่น้อยกว่าจำนวนรางวัลทั้งหมด (${round.totalPrizes})`);
      }
      round.totalBalls = balls;
    }
    if (patch.startsAt !== undefined || patch.endsAt !== undefined) {
      const nextStart = patch.startsAt !== undefined ? (patch.startsAt || null) : (round.startsAt || null);
      const nextEnd = patch.endsAt !== undefined ? (patch.endsAt || null) : (round.endsAt || null);
      const s = nextStart ? new Date(nextStart) : null;
      const e = nextEnd ? new Date(nextEnd) : null;
      if (s && Number.isNaN(s.getTime())) throw error('VALIDATION', 'วันเวลาเริ่มไม่ถูกต้อง');
      if (e && Number.isNaN(e.getTime())) throw error('VALIDATION', 'วันเวลาสิ้นสุดไม่ถูกต้อง');
      if (s && e && e.getTime() <= s.getTime()) throw error('VALIDATION', 'เวลาสิ้นสุดต้องอยู่หลังเวลาเริ่มกิจกรรม');
      if (patch.startsAt !== undefined) round.startsAt = nextStart;
      if (patch.endsAt !== undefined) round.endsAt = nextEnd;
    }
    round.updatedAt = nowISO();
    audit(state, 'ROUND_UPDATED', `แก้ไขข้อมูลรอบ "${round.name}"`);
    writeState(state, { type: 'round-updated', detail: { roundId } });
    return clone(round);
  },

  async deleteRound(roundId) {
    await delay(220);
    const session = getSessionSync();
    if (!session?.isAdmin) throw error('FORBIDDEN', 'เฉพาะผู้ดูแลระบบเท่านั้น');
    const state = readState();
    const round = state.rounds.find((r) => r.id === roundId);
    if (!round) throw error('NOT_FOUND', 'ไม่พบรอบกิจกรรม');
    if (round.status !== 'DRAFT') throw error('ROUND_LOCKED', 'ลบได้เฉพาะรอบฉบับร่างที่ยังไม่เริ่มเกม');
    if (state.plays.some((p) => p.roundId === roundId)) throw error('ROUND_LOCKED', 'รอบนี้มีประวัติการเล่นแล้ว จึงลบไม่ได้');
    state.rounds = state.rounds.filter((r) => r.id !== roundId);
    state.prizes = state.prizes.filter((p) => p.roundId !== roundId);
    state.balls = state.balls.filter((b) => b.roundId !== roundId);
    audit(state, 'ROUND_DELETED', `ลบรอบฉบับร่าง "${round.name}"`);
    writeState(state, { type: 'round-deleted', detail: { roundId } });
    return true;
  },

  async listPrizes(roundId) {
    await delay(120);
    const session = getSessionSync();
    if (!session?.isAdmin) throw error('FORBIDDEN', 'เฉพาะผู้ดูแลระบบเท่านั้น');
    const state = readState();
    return clone(
      state.prizes
        .filter((p) => p.roundId === roundId)
        .sort((a, b) => a.sortOrder - b.sortOrder)
    );
  },

  /* โหมดจำลองเก็บรูปเป็น data URL ในเบราว์เซอร์โดยตรง */
  async uploadPrizeImage(dataUrl) {
    await delay(80);
    return String(dataUrl || '');
  },

  async deletePrizeImage() {
    return true;
  },

  async savePrize({ id = null, roundId, title, description = '', imageUrl = '', quantity }) {
    await delay(260);
    const session = getSessionSync();
    if (!session?.isAdmin) throw error('FORBIDDEN', 'เฉพาะผู้ดูแลระบบเท่านั้น');
    const state = readState();
    const round = state.rounds.find((r) => r.id === roundId);
    if (!round) throw error('NOT_FOUND', 'ไม่พบรอบกิจกรรม');
    const isPaused = round.status === 'PAUSED';
    if (round.status !== 'DRAFT' && !isPaused) {
      throw error('ROUND_LOCKED', 'เพิ่ม/แก้ไขรางวัลได้เฉพาะรอบฉบับร่าง (DRAFT) หรือระหว่างหยุดชั่วคราว (PAUSED) เท่านั้น');
    }
    if (isPaused && !id) {
      throw error('ROUND_LOCKED', 'ระหว่างกิจกรรมแก้ไขได้เฉพาะรางวัลที่มีอยู่แล้ว ไม่สามารถเพิ่มรางวัลใหม่ได้');
    }

    const name = String(title || '').trim();
    if (name.length < 2) throw error('VALIDATION', 'กรุณากรอกชื่อรางวัลอย่างน้อย 2 ตัวอักษร');
    if (name.length > 120) throw error('VALIDATION', 'ชื่อรางวัลยาวเกินไป (สูงสุด 120 ตัวอักษร)');
    const desc = String(description || '').trim();
    if (desc.length > 500) throw error('VALIDATION', 'รายละเอียดรางวัลยาวเกินไป (สูงสุด 500 ตัวอักษร)');
    const qty = Number(quantity);
    if (!Number.isInteger(qty) || qty < 1) throw error('VALIDATION', 'จำนวนรางวัลต้องเป็นจำนวนเต็มตั้งแต่ 1 ชิ้นขึ้นไป');
    if (qty > 1000) throw error('VALIDATION', 'จำนวนรางวัลต่อรายการต้องไม่เกิน 1,000 ชิ้น');
    const otherTotal = state.prizes
      .filter((p) => p.roundId === roundId && p.id !== id)
      .reduce((s, p) => s + Number(p.quantity || 0), 0);
    if (otherTotal + qty > Number(round.totalBalls)) {
      throw error(
        'VALIDATION',
        `รางวัลรวม ${otherTotal + qty} ชิ้น เกินจำนวนลูกบอล ${round.totalBalls} ลูก — กรุณาลดจำนวนรางวัลหรือเพิ่มลูกบอลก่อน`
      );
    }

    if (id) {
      const prize = state.prizes.find((p) => p.id === id && p.roundId === roundId);
      if (!prize) throw error('NOT_FOUND', 'ไม่พบของรางวัล');
      if (prize.awarded > qty) throw error('VALIDATION', 'จำนวนรางวัลต้องไม่น้อยกว่าจำนวนที่แจกไปแล้ว');

      /* โหมดฉุกเฉิน: ขยับลูกบอลที่ยังไม่เปิดให้ตรงกับจำนวนใหม่ (เหมือนฝั่งเซิร์ฟเวอร์) */
      if (isPaused && qty !== Number(prize.quantity)) {
        const delta = qty - Number(prize.quantity);
        const available = state.balls.filter((b) => b.roundId === roundId && b.status === 'available');
        if (delta > 0) {
          const empty = available.filter((b) => !b.prizeId);
          if (empty.length < delta) {
            throw error('ROUND_LOCKED', `เพิ่มจำนวนได้อีกไม่เกิน ${empty.length} ชิ้น เพราะเหลือลูกบอลว่างที่ยังไม่เปิดเพียง ${empty.length} ลูก`);
          }
          empty.slice(0, delta).forEach((b) => { b.prizeId = prize.id; });
        } else {
          const assigned = available.filter((b) => b.prizeId === prize.id);
          if (assigned.length < -delta) {
            throw error('ROUND_LOCKED', 'ไม่สามารถลดจำนวนได้ เพราะลูกบอลที่ผูกกับรางวัลนี้ถูกเปิดไปแล้ว');
          }
          assigned.slice(0, -delta).forEach((b) => { b.prizeId = null; });
        }
      }

      Object.assign(prize, {
        title: name,
        description: String(description || '').trim(),
        imageUrl: String(imageUrl || '').trim(),
        quantity: qty,
        updatedAt: nowISO()
      });
      audit(state, isPaused ? 'PRIZE_EMERGENCY_UPDATED' : 'PRIZE_UPDATED',
        isPaused
          ? `[แก้ไขฉุกเฉินระหว่างกิจกรรม] แก้ไขรางวัล "${name}" จำนวน ${qty} ชิ้น`
          : `แก้ไขรางวัล "${name}" จำนวน ${qty} ชิ้น`);
    } else {
      const maxOrder = state.prizes.filter((p) => p.roundId === roundId).reduce((m, p) => Math.max(m, p.sortOrder), -1);
      state.prizes.push({
        id: uid('prz'),
        roundId,
        title: name,
        description: String(description || '').trim(),
        imageUrl: String(imageUrl || '').trim(),
        quantity: qty,
        awarded: 0,
        sortOrder: maxOrder + 1,
        createdAt: nowISO(),
        updatedAt: nowISO()
      });
      audit(state, 'PRIZE_CREATED', `เพิ่มรางวัล "${name}" จำนวน ${qty} ชิ้น`);
    }
    syncRoundCounters(state, round);
    writeState(state, { type: 'prize-saved', detail: { roundId } });
    return true;
  },

  async deletePrize(prizeId) {
    await delay(200);
    const session = getSessionSync();
    if (!session?.isAdmin) throw error('FORBIDDEN', 'เฉพาะผู้ดูแลระบบเท่านั้น');
    const state = readState();
    const prize = state.prizes.find((p) => p.id === prizeId);
    if (!prize) throw error('NOT_FOUND', 'ไม่พบของรางวัล');
    const round = state.rounds.find((r) => r.id === prize.roundId);
    if (!round || round.status !== 'DRAFT') throw error('ROUND_LOCKED', 'ลบรางวัลได้เฉพาะรอบฉบับร่างเท่านั้น');
    if (prize.awarded > 0) throw error('ROUND_LOCKED', 'รางวัลนี้ถูกแจกไปแล้ว จึงลบไม่ได้');
    state.prizes = state.prizes.filter((p) => p.id !== prizeId);
    syncRoundCounters(state, round);
    audit(state, 'PRIZE_DELETED', `ลบรางวัล "${prize.title}"`);
    writeState(state, { type: 'prize-deleted', detail: { roundId: round.id } });
    return true;
  },

  async startRound(roundId) {
    await delay(700);
    const session = getSessionSync();
    if (!session?.isAdmin) throw error('FORBIDDEN', 'เฉพาะผู้ดูแลระบบเท่านั้น');
    const state = readState();
    const round = state.rounds.find((r) => r.id === roundId);
    if (!round) throw error('NOT_FOUND', 'ไม่พบรอบกิจกรรม');
    if (round.status !== 'DRAFT' && round.status !== 'READY') {
      throw error('ROUND_LOCKED', 'รอบนี้เริ่มเกมไปแล้ว');
    }
    if (round.endsAt) {
      const endsAt = new Date(round.endsAt);
      if (!Number.isNaN(endsAt.getTime()) && endsAt.getTime() <= Date.now()) {
        throw error('VALIDATION', 'เวลาสิ้นสุดของรอบนี้ผ่านไปแล้ว กรุณาแก้ไขช่วงเวลาให้เป็นอนาคตก่อนเริ่มเกม');
      }
    }

    // ต้องมีรอบที่เปิดอยู่ได้ทีละรอบเท่านั้น
    const otherActive = state.rounds.find(
      (r) => r.id !== round.id && (r.status === 'ACTIVE' || r.status === 'PAUSED' || r.status === 'READY')
    );
    if (otherActive) {
      const remaining = Math.max(0, otherActive.totalPrizes - otherActive.awardedPrizes);
      throw error(
        'ROUND_LOCKED',
        `ยังมีรอบ "${otherActive.name}" ที่เปิดอยู่และเหลือรางวัล ${remaining} ชิ้น จึงยังเริ่มรอบใหม่ไม่ได้`
      );
    }

    const prizes = state.prizes.filter((p) => p.roundId === round.id);
    const totalPrizes = prizes.reduce((s, p) => s + Number(p.quantity), 0);
    if (totalPrizes < 1) throw error('VALIDATION', 'กรุณาเพิ่มของรางวัลอย่างน้อย 1 ชิ้นก่อนเริ่มเกม');
    if (Number(round.totalBalls) < totalPrizes) {
      throw error('VALIDATION', `จำนวนลูกบอล (${round.totalBalls}) น้อยกว่าจำนวนรางวัล (${totalPrizes}) กรุณาเพิ่มลูกบอลก่อนเริ่มเกม`);
    }

    let balls = state.balls.filter((b) => b.roundId === round.id);
    if (balls.length !== Number(round.totalBalls)) {
      balls = buildBalls(round.id, Number(round.totalBalls));
    } else {
      balls = balls.map((b) => ({ ...b, status: 'available', prizeId: null, openedBy: null, openedAt: null }));
    }
    balls = assignPrizes(balls, prizes, round.id);
    state.balls = state.balls.filter((b) => b.roundId !== round.id).concat(balls);

    round.status = 'ACTIVE';
    round.startedAt = nowISO();
    round.completedAt = null;
    round.openedBalls = 0;
    round.awardedPrizes = 0;
    prizes.forEach((p) => { p.awarded = 0; });
    syncRoundCounters(state, round);
    audit(state, 'ROUND_STARTED', `เริ่มรอบ "${round.name}" ลูกบอล ${round.totalBalls} ลูก รางวัล ${totalPrizes} ชิ้น`);
    writeState(state, { type: 'round-started', detail: { roundId } });
    return clone(round);
  },

  async completeRound(roundId) {
    await delay(260);
    const session = getSessionSync();
    if (!session?.isAdmin) throw error('FORBIDDEN', 'เฉพาะผู้ดูแลระบบเท่านั้น');
    const state = readState();
    const round = state.rounds.find((r) => r.id === roundId);
    if (!round) throw error('NOT_FOUND', 'ไม่พบรอบกิจกรรม');
    if (round.status !== 'PRIZES_EXHAUSTED') {
      throw error('ROUND_LOCKED', 'ปิดรอบได้เมื่อรางวัลถูกแจกครบแล้วเท่านั้น');
    }
    round.status = 'COMPLETED';
    round.completedAt = nowISO();
    audit(state, 'ROUND_COMPLETED', `ปิดรอบ "${round.name}"`);
    writeState(state, { type: 'round-completed', detail: { roundId } });
    return true;
  },

  async pauseRound(roundId) {
    await delay(220);
    const session = getSessionSync();
    if (!session?.isAdmin) throw error('FORBIDDEN', 'เฉพาะผู้ดูแลระบบเท่านั้น');
    const state = readState();
    const round = state.rounds.find((r) => r.id === roundId);
    if (!round) throw error('NOT_FOUND', 'ไม่พบรอบกิจกรรม');
    if (round.status !== 'ACTIVE') throw error('ROUND_LOCKED', 'หยุดได้เฉพาะรอบที่กำลังเปิดอยู่เท่านั้น');
    round.status = 'PAUSED';
    round.updatedAt = nowISO();
    audit(state, 'ROUND_PAUSED', `หยุดรอบ "${round.name}" ชั่วคราว`);
    writeState(state, { type: 'round-updated', detail: { roundId } });
    return clone(round);
  },

  async resumeRound(roundId) {
    await delay(220);
    const session = getSessionSync();
    if (!session?.isAdmin) throw error('FORBIDDEN', 'เฉพาะผู้ดูแลระบบเท่านั้น');
    const state = readState();
    const round = state.rounds.find((r) => r.id === roundId);
    if (!round) throw error('NOT_FOUND', 'ไม่พบรอบกิจกรรม');
    if (round.status !== 'PAUSED') throw error('ROUND_LOCKED', 'กลับมาเล่นต่อได้เฉพาะรอบที่หยุดชั่วคราวเท่านั้น');
    const other = state.rounds.find((r) => r.id !== round.id && r.status === 'ACTIVE');
    if (other) throw error('ROUND_LOCKED', `ยังมีรอบ "${other.name}" เปิดอยู่ กรุณาหยุดหรือปิดรอบนั้นก่อน`);
    round.status = 'ACTIVE';
    round.updatedAt = nowISO();
    audit(state, 'ROUND_RESUMED', `กลับมาเล่นต่อรอบ "${round.name}"`);
    writeState(state, { type: 'round-updated', detail: { roundId } });
    return clone(round);
  },

  async cancelRound(roundId) {
    await delay(260);
    const session = getSessionSync();
    if (!session?.isAdmin) throw error('FORBIDDEN', 'เฉพาะผู้ดูแลระบบเท่านั้น');
    const state = readState();
    const round = state.rounds.find((r) => r.id === roundId);
    if (!round) throw error('NOT_FOUND', 'ไม่พบรอบกิจกรรม');
    if (round.status === 'DRAFT') throw error('ROUND_LOCKED', 'รอบฉบับร่างที่ยังไม่เริ่มเกมไม่ต้องยกเลิก — ให้ลบรอบแทน');
    if (round.status === 'COMPLETED') throw error('ROUND_LOCKED', 'รอบนี้ปิดหรือถูกยกเลิกไปแล้ว');
    round.status = 'COMPLETED';
    round.completedAt = nowISO();
    audit(state, 'ROUND_CANCELLED', `ยกเลิกกิจกรรมรอบ "${round.name}"`);
    writeState(state, { type: 'round-completed', detail: { roundId } });
    return clone(round);
  },

  async resetRound(roundId, confirmName) {
    await delay(260);
    const session = getSessionSync();
    if (!session?.isAdmin) throw error('FORBIDDEN', 'เฉพาะผู้ดูแลระบบเท่านั้น');
    const state = readState();
    const round = state.rounds.find((r) => r.id === roundId);
    if (!round) throw error('NOT_FOUND', 'ไม่พบรอบกิจกรรม');
    if (round.status === 'DRAFT') throw error('ROUND_LOCKED', 'รอบนี้ยังเป็นฉบับร่างอยู่แล้ว ไม่มีผลการเล่นให้รีเซ็ต');
    if (String(confirmName || '').trim() !== round.name) {
      throw error('VALIDATION', 'กรุณาพิมพ์ชื่อรอบให้ตรงเพื่อยืนยันการรีเซ็ต');
    }
    state.winners = state.winners.filter((w) => w.roundId !== roundId);
    state.plays = state.plays.filter((p) => p.roundId !== roundId);
    state.balls = state.balls.filter((b) => b.roundId !== roundId);
    state.prizes.forEach((p) => { if (p.roundId === roundId) p.awarded = 0; });
    round.status = 'DRAFT';
    round.openedBalls = 0;
    round.awardedPrizes = 0;
    round.startedAt = null;
    round.completedAt = null;
    round.updatedAt = nowISO();
    audit(state, 'ROUND_RESET', `รีเซ็ตรอบ "${round.name}" (ล้างผลการเล่นและผู้โชคดีแล้วกลับเป็นฉบับร่าง)`);
    writeState(state, { type: 'round-updated', detail: { roundId } });
    return clone(round);
  },

  async enableRoundJoin(roundId) {
    await delay(220);
    const session = getSessionSync();
    if (!session?.isAdmin) throw error('FORBIDDEN', 'เฉพาะผู้ดูแลระบบเท่านั้น');
    const state = readState();
    const round = state.rounds.find((r) => r.id === roundId);
    if (!round) throw error('NOT_FOUND', 'ไม่พบรอบกิจกรรม');
    if (round.status === 'COMPLETED') throw error('ROUND_LOCKED', 'รอบนี้ปิดแล้ว ไม่สามารถสร้าง QR เข้าร่วมได้');
    round.joinToken = uid('join');
    round.updatedAt = nowISO();
    audit(state, 'ROUND_QR_ENABLED', `สร้าง QR เข้าร่วมกิจกรรมรอบ "${round.name}"`);
    writeState(state, { type: 'round-updated', detail: { roundId } });
    return clone(round);
  },

  async disableRoundJoin(roundId) {
    await delay(220);
    const session = getSessionSync();
    if (!session?.isAdmin) throw error('FORBIDDEN', 'เฉพาะผู้ดูแลระบบเท่านั้น');
    const state = readState();
    const round = state.rounds.find((r) => r.id === roundId);
    if (!round) throw error('NOT_FOUND', 'ไม่พบรอบกิจกรรม');
    round.joinToken = null;
    round.updatedAt = nowISO();
    audit(state, 'ROUND_QR_DISABLED', `ปิด QR เข้าร่วมกิจกรรมรอบ "${round.name}"`);
    writeState(state, { type: 'round-updated', detail: { roundId } });
    return clone(round);
  },

  async listWinners({ roundId = null, search = '' } = {}) {
    await delay(140);
    const session = getSessionSync();
    if (!session?.isAdmin) throw error('FORBIDDEN', 'เฉพาะผู้ดูแลระบบเท่านั้น');
    const state = readState();
    const q = String(search || '').trim().toLowerCase();
    return clone(
      state.winners
        .filter((w) => (!roundId || w.roundId === roundId))
        .filter((w) => !q || [w.userName, w.userEmail, w.prizeTitle, w.roundName].some((v) => String(v).toLowerCase().includes(q)))
        .sort((a, b) => new Date(b.wonAt) - new Date(a.wonAt))
    );
  },

  async listPlayers() {
    await delay(140);
    const session = getSessionSync();
    if (!session?.isAdmin) throw error('FORBIDDEN', 'เฉพาะผู้ดูแลระบบเท่านั้น');
    const state = readState();
    const known = new Set(state.users.map((u) => u.id));

    /* ผู้เล่นที่มีบัญชี Google */
    const rows = state.users.map((u) => {
      const plays = state.plays.filter((p) => p.userId === u.id);
      return {
        id: u.id,
        name: u.name,
        email: u.email,
        avatarUrl: u.avatarUrl,
        lastLoginAt: u.lastLoginAt,
        isGuest: false,
        plays: plays.length,
        wins: state.winners.filter((w) => w.userId === u.id).length
      };
    });

    /* ผู้เข้าร่วมผ่าน QR: ไม่มีบัญชี Google แต่มีประวัติเล่น/ถูกรางวัล */
    const guestIds = [...new Set(
      [...state.plays, ...state.winners]
        .map((r) => r.userId)
        .filter((id) => id && !known.has(id))
    )];
    for (const gid of guestIds) {
      const gPlays = state.plays.filter((p) => p.userId === gid);
      const lastPlay = gPlays[gPlays.length - 1];
      const lastWin = [...state.winners].reverse().find((w) => w.userId === gid);
      rows.push({
        id: gid,
        name: lastPlay?.userName || lastWin?.userName || 'ผู้เข้าร่วมผ่าน QR',
        email: '',
        avatarUrl: '',
        lastLoginAt: lastPlay?.playedAt || lastWin?.wonAt || null,
        isGuest: true,
        plays: gPlays.length,
        wins: state.winners.filter((w) => w.userId === gid).length
      });
    }

    return clone(rows.sort((a, b) => b.plays - a.plays || b.wins - a.wins));
  },

  async getSettings() {
    await delay(100);
    const session = getSessionSync();
    if (!session?.isAdmin) throw error('FORBIDDEN', 'เฉพาะผู้ดูแลระบบเท่านั้น');
    const state = readState();
    const primary = isPrimaryAdmin(state, session.user.email);
    return clone({
      ...state.settings,
      isPrimary: primary,
      you: { email: session.user.email, isPrimary: primary },
      admins: state.admins
    });
  },

  async updateSettings(patch) {
    await delay(240);
    const session = getSessionSync();
    if (!session?.isAdmin) throw error('FORBIDDEN', 'เฉพาะผู้ดูแลระบบเท่านั้น');
    const state = readState();
    if (!isPrimaryAdmin(state, session.user.email)) {
      throw error('PRIMARY_ONLY', 'เฉพาะผู้ดูแลหลัก (pongka@kku.ac.th) เท่านั้นที่ทำรายการนี้ได้');
    }
    if (patch.accessMode !== undefined) {
      if (!['all', 'kku', 'allowlist'].includes(patch.accessMode)) throw error('VALIDATION', 'รูปแบบการอนุญาตไม่ถูกต้อง');
      state.settings.accessMode = patch.accessMode;
    }
    if (patch.allowlist !== undefined) {
      const emails = String(patch.allowlist || '')
        .split(/[\s,;]+/)
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean);
      if (emails.length > 1000) throw error('VALIDATION', 'รายชื่ออีเมลอนุญาตมากเกินไป (สูงสุด 1,000 รายการ)');
      for (const email of emails) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw error('VALIDATION', `อีเมลไม่ถูกต้อง: ${email}`);
      }
      state.settings.allowlist = [...new Set(emails)];
    }
    state.settings.updatedAt = nowISO();
    audit(state, 'SETTINGS_UPDATED', 'แก้ไขการตั้งค่าการเข้าเล่น');
    writeState(state, { type: 'settings-updated', detail: {} });
    return clone(state.settings);
  },

  async addAdmin({ email, name = '' }) {
    await delay(220);
    const session = getSessionSync();
    if (!session?.isAdmin) throw error('FORBIDDEN', 'เฉพาะผู้ดูแลระบบเท่านั้น');
    const state = readState();
    if (!isPrimaryAdmin(state, session.user.email)) {
      throw error('PRIMARY_ONLY', 'เฉพาะผู้ดูแลหลัก (pongka@kku.ac.th) เท่านั้นที่เพิ่มผู้ดูแลได้');
    }
    const target = String(email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(target)) throw error('VALIDATION', 'กรุณากรอกอีเมลผู้ดูแลให้ถูกต้อง');
    if (target === String(CONFIG.PRIMARY_ADMIN || '').toLowerCase()) {
      throw error('ALREADY_ADMIN', 'อีเมลนี้เป็นผู้ดูแลหลักของระบบอยู่แล้ว');
    }
    if (state.admins.some((a) => String(a.email).toLowerCase() === target)) {
      throw error('ALREADY_ADMIN', 'อีเมลนี้เป็นผู้ดูแลระบบอยู่แล้ว');
    }
    const row = {
      id: uid('adm'),
      email: target,
      name: String(name || '').trim().slice(0, 255),
      isPrimary: false,
      createdAt: nowISO()
    };
    state.admins.push(row);
    audit(state, 'ADMIN_ADDED', `เพิ่มผู้ดูแลระบบ ${target}`);
    writeState(state, { type: 'settings-updated', detail: {} });
    return clone(row);
  },

  async removeAdmin(adminId) {
    await delay(200);
    const session = getSessionSync();
    if (!session?.isAdmin) throw error('FORBIDDEN', 'เฉพาะผู้ดูแลระบบเท่านั้น');
    const state = readState();
    if (!isPrimaryAdmin(state, session.user.email)) {
      throw error('PRIMARY_ONLY', 'เฉพาะผู้ดูแลหลัก (pongka@kku.ac.th) เท่านั้นที่ถอดผู้ดูแลได้');
    }
    const row = state.admins.find((a) => a.id === adminId);
    if (!row) throw error('NOT_FOUND', 'ไม่พบผู้ดูแลรายนี้');
    if (row.isPrimary || String(row.email).toLowerCase() === String(CONFIG.PRIMARY_ADMIN || '').toLowerCase()) {
      throw error('PROTECTED_ADMIN', 'ถอดผู้ดูแลหลักออกจากระบบไม่ได้');
    }
    if (String(row.email).toLowerCase() === String(session.user.email).toLowerCase()) {
      throw error('PROTECTED_ADMIN', 'ถอดตัวเองออกจากรายชื่อผู้ดูแลไม่ได้');
    }
    state.admins = state.admins.filter((a) => a.id !== adminId);
    audit(state, 'ADMIN_REMOVED', `ถอดผู้ดูแลระบบ ${row.email}`);
    writeState(state, { type: 'settings-updated', detail: {} });
    return true;
  },

  async getAuditLogs() {
    await delay(100);
    const session = getSessionSync();
    if (!session?.isAdmin) throw error('FORBIDDEN', 'เฉพาะผู้ดูแลระบบเท่านั้น');
    return clone(readState().auditLogs);
  },

  /** ใช้เฉพาะเครื่องมือพัฒนา: ล้างข้อมูลสาธิตกลับเป็นค่าเริ่มต้น */
  async resetDemoData() {
    await delay(200);
    const fresh = seedState();
    writeState(fresh, { type: 'demo-reset', detail: {} });
    return true;
  },

  /** ฟังเหตุการณ์เรียลไทม์ (เดโม) */
  subscribe(callback) {
    const bc = getChannel();
    const onMessage = (e) => callback(e.data);
    if (bc) bc.addEventListener('message', onMessage);
    const onLocal = (e) => callback(e.detail);
    const onStorage = (e) => {
      if (e.key === KEY) callback({ type: 'storage-sync', detail: {}, at: Date.now() });
    };
    window.addEventListener('hrsg:realtime', onLocal);
    window.addEventListener('storage', onStorage);
    return () => {
      if (bc) bc.removeEventListener('message', onMessage);
      window.removeEventListener('hrsg:realtime', onLocal);
      window.removeEventListener('storage', onStorage);
    };
  }
};

export default DemoBackend;
