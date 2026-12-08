/* ============================================================
   HR Star Gift — data.js
   ชั้นเชื่อมข้อมูล (Data Layer) ที่หน้าจอเรียกใช้
   DEMO_MODE=true ใช้ DemoBackend (จำลองในเบราว์เซอร์)
   DEMO_MODE=false ใช้ AppwriteBackend (ระบบจริง Phase 2) — หน้าจอไม่ต้องแก้
   ============================================================ */

import { CONFIG } from './config.js';
import DemoBackend from './demo/demo-backend.js';
import AppwriteBackend from './appwrite-backend.js';

export const isDemo = CONFIG.DEMO_MODE;

const backend = CONFIG.DEMO_MODE ? DemoBackend : AppwriteBackend;

export const Data = backend;
export default Data;

export function subscribeRealtime(callback) {
  return Data.subscribe(callback);
}
