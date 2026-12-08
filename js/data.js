/* ============================================================
   HR DRAGON BALL — data.js
   ชั้นเชื่อมข้อมูล (Data Layer) ที่หน้าจอเรียกใช้
   Phase 1: ใช้ DemoBackend (ข้อมูลสาธิตในเบราว์เซอร์)
   Phase 2: จะสลับไปใช้ AppwriteBackend โดยหน้าจอไม่ต้องแก้
   ============================================================ */

import { CONFIG } from './config.js';
import DemoBackend from './demo/demo-backend.js';

export const isDemo = CONFIG.DEMO_MODE;

/**
 * AppwriteBackend จะถูกเพิ่มใน Phase 2
 * (เรียก Appwrite Functions สำหรับการสุ่ม/เปิดลูกบอล เพื่อไม่ให้ความลับอยู่ใน Browser)
 */
const backend = DemoBackend;

export const Data = backend;
export default Data;

export function subscribeRealtime(callback) {
  return Data.subscribe(callback);
}
