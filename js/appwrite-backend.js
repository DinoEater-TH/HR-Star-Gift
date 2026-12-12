/* ============================================================
   HR Star Gift — appwrite-backend.js (Phase 2)
   ตัวเชื่อมข้อมูลจริง: ทุกการตัดสินผลเกิดที่ Appwrite Functions
   รูปแบบข้อมูลขาออกทำให้ตรงกับ DemoBackend เดิม หน้าเว็บจึงแทบไม่ต้องแก้
   ============================================================ */

import { Client, Account, Functions, Realtime, Channel } from 'https://cdn.jsdelivr.net/npm/appwrite@30.0.0/+esm';
import { CONFIG } from './config.js';

const client = new Client()
  .setEndpoint(CONFIG.APPWRITE.endpoint)
  .setProject(CONFIG.APPWRITE.projectId);

const account = new Account(client);
const functions = new Functions(client);

let sessionCache = null;

function codedError(body, status) {
  const err = new Error(body?.error?.message || 'เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง');
  err.code = body?.error?.code || 'APPWRITE_ERROR';
  err.status = status || 500;
  return err;
}

async function exec(functionId, body = {}, path = '/') {
  const ex = await functions.createExecution(functionId, JSON.stringify(body), false, path, 'POST');
  let parsed = null;
  try { parsed = JSON.parse(ex.responseBody || 'null'); } catch { parsed = null; }
  if ((ex.responseStatusCode && ex.responseStatusCode >= 400) || parsed?.error) {
    throw codedError(parsed, ex.responseStatusCode);
  }
  return parsed;
}

async function adminAction(payload) {
  const res = await exec('open-ball', payload, '/admin-actions');
  return res.data;
}

function mapSession(user, isAdmin) {
  return {
    user: {
      id: user.$id,
      name: user.name || String(user.email || '').split('@')[0],
      email: user.email,
      avatarUrl: user.prefs?.picture || ''
    },
    isAdmin: !!isAdmin
  };
}

export const AppwriteBackend = {
  async getSession() {
    try {
      const user = await account.get();
      let isAdmin = String(user.email || '').toLowerCase() === CONFIG.PRIMARY_ADMIN;
      if (!isAdmin) {
        try {
          const s = await exec('get-game-state', {});
          isAdmin = !!s.isAdmin;
        } catch { /* ยังไม่ใช่แอดมิน */ }
      }
      sessionCache = mapSession(user, isAdmin);
      return sessionCache;
    } catch {
      sessionCache = null;
      return null;
    }
  },

  async signInGoogle(successUrl, failureUrl) {
    return account.createOAuth2Session('google', successUrl, failureUrl);
  },

  async signInDemo() {
    const err = new Error('โหมดใช้งานจริงไม่รองรับบัญชีสาธิต');
    err.code = 'UNSUPPORTED';
    throw err;
  },

  async signInEmailDemo() {
    const err = new Error('โหมดใช้งานจริงไม่รองรับบัญชีสาธิต');
    err.code = 'UNSUPPORTED';
    throw err;
  },

  async signOut() {
    try { await account.deleteSessions(); } catch { /* ไม่มีเซสชันอยู่แล้ว */ }
    sessionCache = null;
  },

  async getPublicGameState(roundId = null, joinToken = null) {
    const payload = {};
    if (roundId) payload.roundId = roundId;
    if (joinToken) payload.joinToken = joinToken;
    return exec('get-game-state', payload);
  },

  async getPlayerState(joinToken = null, guest = null) {
    const payload = {};
    if (joinToken) payload.joinToken = joinToken;
    /* ผู้เข้าร่วมผ่าน QR: บังคับโหมดแขก เพื่อไม่ให้ session เดิมของเบราว์เซอร์มาทับชื่อที่พิมพ์ */
    if (joinToken && guest?.mode) payload.guestMode = true;
    if (joinToken && guest?.id) payload.guestId = String(guest.id);
    const base = await exec('get-game-state', payload);
    const session = await this.getSession().catch(() => null);
    return { ...base, session };
  },

  async openBall(ballId, opts = {}) {
    const payload = { ballId };
    if (opts.joinToken) payload.joinToken = String(opts.joinToken);
    if (opts.guestMode) payload.guestMode = true;
    if (opts.guestId) payload.guestId = String(opts.guestId);
    if (opts.guestName) payload.guestName = String(opts.guestName);
    return exec('open-ball', payload);
  },

  /* ---------- ผู้ดูแล ---------- */

  async listRounds() {
    return adminAction({ action: 'listRounds' });
  },

  async getAdminOverview() {
    const ov = await adminAction({ action: 'getOverview' });
    const current = ov.activeRound || null;
    let currentPrizes = [];
    if (current) {
      try { currentPrizes = await this.listPrizes(current.id); } catch { /* ข้าม */ }
    }
    const auditLogs = await this.getAuditLogs(12).catch(() => []);
    const settings = await this.getSettings().catch(() => ({ accessMode: 'kku', allowlist: [], admins: [] }));
    return {
      totals: {
        rounds: ov.stats.rounds,
        players: ov.stats.players,
        balls: ov.stats.totalBalls,
        openedBalls: ov.stats.openedBalls,
        prizes: ov.stats.totalPrizes,
        awardedPrizes: ov.stats.awardedPrizes,
        remainingPrizes: ov.stats.remainingPrizes
      },
      currentRound: current,
      currentPrizes,
      recentWinners: ov.latestWinners || [],
      recentPlays: [],
      auditLogs,
      settings
    };
  },

  async createRound(input) {
    const res = await exec('open-ball', input, '/create-round');
    sessionCache = null;
    return res.data;
  },

  async updateRound(roundId, patch) {
    return adminAction({ action: 'updateRound', roundId, patch });
  },

  async deleteRound(roundId) {
    return adminAction({ action: 'deleteRound', roundId });
  },

  async completeRound(roundId) {
    return adminAction({ action: 'completeRound', roundId });
  },

  async pauseRound(roundId) {
    return adminAction({ action: 'pauseRound', roundId });
  },

  async resumeRound(roundId) {
    return adminAction({ action: 'resumeRound', roundId });
  },

  async cancelRound(roundId) {
    return adminAction({ action: 'cancelRound', roundId });
  },

  async resetRound(roundId, confirmName) {
    return adminAction({ action: 'resetRound', roundId, confirmName });
  },

  async enableRoundJoin(roundId) {
    return adminAction({ action: 'enableRoundJoin', roundId });
  },

  async disableRoundJoin(roundId) {
    return adminAction({ action: 'disableRoundJoin', roundId });
  },

  async listPrizes(roundId) {
    return adminAction({ action: 'listPrizes', roundId });
  },

  async savePrize(payload) {
    return adminAction({ action: 'savePrize', ...payload });
  },

  /* อัปโหลดรูปที่ย่อแล้วขึ้น Appwrite Storage -> คืน URL สาธารณะ (เก็บในตาราง prizes) */
  async uploadPrizeImage(dataUrl) {
    const data = await adminAction({ action: 'uploadPrizeImage', dataUrl });
    return data.url;
  },

  async deletePrizeImage(url) {
    return adminAction({ action: 'deletePrizeImage', url });
  },

  async deletePrize(prizeId) {
    return adminAction({ action: 'deletePrize', prizeId });
  },

  async startRound(roundId) {
    const res = await exec('open-ball', { roundId }, '/start-round');
    return res.data;
  },

  async listWinners({ roundId = null, search = '' } = {}) {
    return adminAction({ action: 'listWinners', roundId, search });
  },

  async listPlayers() {
    const rows = await adminAction({ action: 'listPlayers' });
    return rows.map((p) => ({
      id: p.id,
      name: p.name,
      email: p.email,
      avatarUrl: p.avatarUrl || '',
      plays: p.playsCount || 0,
      wins: p.winsCount || 0,
      lastLoginAt: p.lastLoginAt || null,
      createdAt: p.createdAt || null
    }));
  },

  async getSettings() {
    return adminAction({ action: 'getSettings' });
  },

  async updateSettings(patch) {
    return adminAction({ action: 'updateSettings', ...patch });
  },

  async addAdmin({ email, name = '' }) {
    return adminAction({ action: 'addAdmin', email, name });
  },

  async removeAdmin(adminId) {
    return adminAction({ action: 'removeAdmin', adminId });
  },

  async getAuditLogs(limit = 100) {
    return adminAction({ action: 'listAuditLogs', limit });
  },

  async resetDemoData() {
    const err = new Error('ระบบจริงไม่มีปุ่มรีเซ็ตข้อมูลสาธิต');
    err.code = 'UNSUPPORTED';
    throw err;
  },

  /* อัปเดตแบบเรียลไทม์ (Phase 4):
     1) รับสัญญาณจาก Appwrite Realtime (ตาราง live_signals ที่ส่งจาก server)
     2) safety-net polling ทุก ~60 วินาที (กรณี Realtime ตัดขาด)
        และ “ข้ามรอบ” เมื่อ Realtime เพิ่งส่งสัญญาณมา เพราะการ poll แต่ละครั้ง
        อ่านหลายตาราง (ลูกบอล/รางวัล/ผู้โชคดี/ประวัติเล่น/ผู้ใช้) ซึ่งกินโควตา
        การอ่านของ Appwrite อย่างรวดเร็วเมื่อมีหลายหน้าจอเปิดค้างไว้ */
  subscribe(callback) {
    let stopped = false;
    let lastSig = '';
    let lastEventAt = 0;
    let pollTimer = null;
    let pollActive = false;
    const POLL_MS = 60000;
    const REALTIME_GRACE_MS = 90000;

    const signature = (s) => [
      s?.round?.id, s?.round?.status, s?.round?.openedBalls,
      s?.round?.awardedPrizes, s?.winners?.length, s?.balls?.length
    ].join('|');
    const emitStateChanged = () => callback({ type: 'state-changed', at: Date.now() });

    const stopPolling = () => {
      if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    };

    const tick = async (initial = false) => {
      if (stopped || pollActive || document.hidden) return;
      /* Realtime ยังสดอยู่ — ไม่ต้อง poll ซ้ำ */
      if (!initial && lastEventAt && (Date.now() - lastEventAt) < REALTIME_GRACE_MS) return;
      pollActive = true;
      try {
        const s = await exec('get-game-state', {});
        const sig = signature(s);
        if (initial) { lastSig = sig; return; }
        if (lastSig && sig !== lastSig) emitStateChanged();
        lastSig = sig;
      } catch { /* เงียบไว้ รอบถัดไปลองใหม่ */ }
      finally { pollActive = false; }
    };

    /* ---------- ต่อ Realtime ---------- */
    const dbId = CONFIG.APPWRITE.databaseId || 'hr_star_gift';
    const tableId = CONFIG.APPWRITE.collections.liveSignals || 'live_signals';
    let realtimeUnsub = null;
    try {
      const rt = new Realtime(client);
      const channel = Channel.tablesdb(dbId).table(tableId).row();
      const sub = rt.subscribe(channel, (event) => {
        const kind = event?.payload?.kind;
        if (!kind) return;
        /* จำเวลาสัญญาณล่าสุด + ล้างค่าเดิมไว้ เพราะผู้เรียกจะโหลดสถานะใหม่ทันที
           (กันการ emit ซ้ำเมื่อ polling กลับมาทำงานหลังช่วงเงียบ) */
        lastEventAt = Date.now();
        lastSig = '';
        callback({ type: kind, at: Date.now() });
      });
      // rt.subscribe คืน Promise<subscription> — ตั้ง unsubscribe หลังได้
      Promise.resolve(sub).then((s) => {
        if (!s) return;
        if (typeof s === 'function') realtimeUnsub = s;
        else if (typeof s.unsubscribe === 'function') realtimeUnsub = s.unsubscribe.bind(s);
      }).catch(() => { /* ไม่เป็นไร */ });
    } catch { /* ถ้า Realtime ไม่รองรับแล้วใช้ polling */ }

    stopPolling();
    tick(true);
    pollTimer = setInterval(() => { void tick(false); }, POLL_MS);
    const onVis = () => { if (!document.hidden) { void tick(true); } };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      stopped = true;
      stopPolling();
      document.removeEventListener('visibilitychange', onVis);
      if (realtimeUnsub) { try { realtimeUnsub(); } catch { /* ignore */ } }
    };
  }
};

export default AppwriteBackend;
