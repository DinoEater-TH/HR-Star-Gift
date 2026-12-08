/* ============================================================
   HR Star Gift — server function router
   แพ็กเกจฟรีสร้างได้ 2 ฟังก์ชัน จึงรวมงานฝั่งเซิร์ฟเวอร์ไว้ที่นี่
   เส้นทาง (ส่ง path ตอนเรียกใช้ฟังก์ชัน):
     /              เปิดลูกบอล (open-ball)
     /create-round  สร้างรอบใหม่ (แอดมิน)
     /start-round   เริ่มเกมและสุ่มตำแหน่งรางวัล (แอดมิน)
     /admin-actions คำสั่งจัดการอื่น ๆ (แอดมิน) ผ่าน body.action
   ทุกเส้นทางบังคับสิทธิ์ภายในฟังก์ชันเองเสมอ
   ============================================================ */

import openBall from './open-ball.js';
import createRound from './create-round.js';
import startRound from './start-round.js';
import adminActions from './admin-actions.js';

export default async function (context) {
  const path = context.req?.path || '/';
  if (path.startsWith('/create-round')) return createRound(context);
  if (path.startsWith('/start-round')) return startRound(context);
  if (path.startsWith('/admin-actions')) return adminActions(context);
  return openBall(context);
}
