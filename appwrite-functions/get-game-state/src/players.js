/* ============================================================
   HR Star Gift — get-game-state/players.js
   ตรรกะบริสุทธิ์สำหรับสร้างรายชื่อผู้เล่น (ใช้ทดสอบได้โดยไม่ต้องต่อ Appwrite)
   หลักการ: ประวัติการเล่น (plays) เก็บชื่อ/อีเมลไว้อยู่แล้ว จึงไม่ต้องอ่าน
   ตาราง users ทั้งตารางทุกครั้ง — อ่านเฉพาะเมื่อมีข้อมูลเก่าที่ไม่มีชื่อ
   ============================================================ */

/** ต้องอ่านตาราง users เพิ่มหรือไม่ (เฉพาะข้อมูลเก่าที่ไม่มีชื่อผู้เล่น) */
export function needsUserLookup(plays) {
  return (Array.isArray(plays) ? plays : []).some((p) => !p.userName);
}

/** รวมรายชื่อผู้เล่น โดยใช้ชื่อ/อีเมลจาก plays ก่อน แล้วค่อย fallback ไปที่ users */
export function buildPlayers(plays, users = []) {
  const userById = new Map((Array.isArray(users) ? users : []).map((u) => [u.$id, u]));
  return (Array.isArray(plays) ? plays : []).map((p) => {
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
}
