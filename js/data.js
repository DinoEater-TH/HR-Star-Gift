/* ============================================================
   HR Star Gift — data.js
   ชั้นเชื่อมข้อมูล (Data Layer) ที่หน้าจอเรียกใช้
   DEMO_MODE=true ใช้ DemoBackend (จำลองในเบราว์เซอร์)
   DEMO_MODE=false ใช้ AppwriteBackend (ระบบจริง Phase 2) — หน้าจอไม่ต้องแก้
   ============================================================ */

import { CONFIG } from './config.js';

export const isDemo = CONFIG.DEMO_MODE;

/* โหลดเฉพาะ backend ที่ใช้จริง — โหมดจริงไม่ต้องดาวน์โหลดโค้ดสาธิต และโหมดสาธิตไม่ต้องโหลด SDK */
const backend = isDemo
  ? (await import('./demo/demo-backend.js')).default
  : (await import('./appwrite-backend.js')).default;

export const Data = backend;
export default Data;

export function subscribeRealtime(callback) {
  return Data.subscribe(callback);
}
