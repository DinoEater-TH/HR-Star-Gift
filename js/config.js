/* ============================================================
   HR Star Gift — config.js
   ค่าตั้งต้นของระบบ (ค่าที่เปิดเผยได้บนเว็บ ไม่ใช่ความลับ)

   ⚠️ ใน Phase 1 ยังไม่เชื่อมต่อ Appwrite
      ระบบทำงานด้วย demo backend ที่เก็บข้อมูลในเบราว์เซอร์
      เพื่อ "สาธิตหน้าจอ" เท่านั้น — จะถูกแทนที่ใน Phase 2
   ============================================================ */

export const CONFIG = {
  APP_NAME: 'HR Star Gift',
  APP_NAME_TH: 'ระบบสุ่มของรางวัล กองทรัพยากรบุคคล มหาวิทยาลัยขอนแก่น',
  ORG_NAME: 'กองทรัพยากรบุคคล มหาวิทยาลัยขอนแก่น',

  /** true = ใช้ข้อมูลสาธิตในเบราว์เซอร์ / false = ใช้ Appwrite จริง (Phase 2) */
  DEMO_MODE: false,

  /** อีเมลผู้ดูแลระบบหลัก — การตรวจสิทธิ์จริงต้องทำที่ Backend เท่านั้น (Phase 2) */
  PRIMARY_ADMIN: 'pongka@kku.ac.th',

  /** ค่าเริ่มต้นการอนุญาตเข้าเล่น: all | kku | allowlist */
  ACCESS_MODE: 'kku',

  /** โควตาการเปิดลูกบอล: 1 บัญชี ต่อ 1 รอบ */
  BALLS_PER_PLAYER_PER_ROUND: 1,

  /** จำนวนลูกบอลขั้นต่ำ/สูงสุดที่ Admin ตั้งได้ */
  MIN_BALLS: 1,
  MAX_BALLS: 1000,

  /** เวอร์ชันของข้อมูลสาธิต (เปลี่ยนแล้ว seed ใหม่) */
  DEMO_STORAGE_KEY: 'hrsg.demo.v1',
  DEMO_SESSION_KEY: 'hrsg.demo.session.v1',

  /** ตั้งค่า Appwrite ใน Phase 2 (Endpoint และ Project ID เปิดเผยได้ ไม่ใช่ secret) */
  APPWRITE: {
    endpoint: 'https://sgp.cloud.appwrite.io/v1',
    projectId: '6b18192ed4df28375534',
    databaseId: 'hr_star_gift',
    collections: {
      users: 'users',
      admins: 'admins',
      rounds: 'rounds',
      prizes: 'prizes',
      balls: 'balls',
      plays: 'plays',
      winners: 'winners',
      settings: 'system_settings',
      auditLogs: 'audit_logs'
    },
    functions: {
      createRound: 'create-round',
      startRound: 'start-round',
      openBall: 'open-ball',
      getGameState: 'get-game-state',
      adminActions: 'admin-actions'
    }
  },

  /** ที่อยู่รูปภาพเริ่มต้น (ไม่ใช้ภาพที่มีลิขสิทธิ์) */
  ASSETS: {
    logoSvg: 'assets/images/logo.svg',
    iconSvg: 'assets/icons/icon.svg'
  }
};

export const ACCESS_MODES = [
  { value: 'all', label: 'อนุญาตทุกบัญชี Google', hint: 'ใครมีบัญชี Google ก็เข้าเล่นได้' },
  { value: 'kku', label: 'เฉพาะบัญชี @kku.ac.th', hint: 'เฉพาะอีเมลที่ลงท้ายด้วย @kku.ac.th' },
  { value: 'allowlist', label: 'เฉพาะอีเมลในรายการอนุญาต', hint: 'Admin ต้องเพิ่มอีเมลในรายการด้านล่าง' }
];
