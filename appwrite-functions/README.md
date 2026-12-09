# Appwrite Functions — HR Star Gift

โฟลเดอร์นี้เก็บ Server-side Functions ที่ตัดสินผลและตรวจสิทธิ์ทั้งหมดของระบบ
เบราว์เซอร์ไม่เคยได้รับตำแหน่งรางวัลของลูกที่ยังไม่เปิด และไม่ถือ API key ใด ๆ

> เวอร์ชันปัจจุบันคือ **Phase 2** — ทำงานกับ Appwrite Cloud จริงแล้ว
> แพ็กเกจฟรีสร้างได้ 2 ฟังก์ชัน จึงรวมงานฝั่งแอดมินไว้ใน router ของ `open-ball`

## ฟังก์ชันที่ใช้งานจริง

| Function | Execute | Entrypoint | หน้าที่ |
|---|---|---|---|
| `open-ball` | users | `open-ball/src/main.js` | router หลัก (ดูเส้นทางด้านล่าง) |
| `get-game-state` | any | `get-game-state/src/main.js` | อ่านสถานะเกมแบบปลอดภัย (ไม่เปิดเผย `prizeId` ของลูกที่ยังไม่เปิด) |

### เส้นทางของ `open-ball`

| Path | ไฟล์ | หน้าที่ |
|---|---|---|
| `/` | `src/open-ball.js` | เปิดลูกบอล 1 ครั้ง/บัญชี/รอบ |
| `/create-round` | `src/create-round.js` | สร้างรอบกิจกรรม (เฉพาะแอดมิน) |
| `/start-round` | `src/start-round.js` | ตรวจเงื่อนไข สุ่มตำแหน่งรางวัลด้วย `crypto.randomInt` และล็อกรอบ |
| `/admin-actions` | `src/admin-actions.js` | คำสั่งจัดการทั้งหมดผ่าน `body.action` (เฉพาะแอดมิน) |

### คำสั่งใน `/admin-actions`

`listRounds`, `getRound`, `updateRound`, `deleteRound`, `completeRound`,
`pauseRound`, `resumeRound`, `cancelRound`, `listPrizes`, `savePrize`,
`deletePrize`, `listWinners`, `listPlayers`, `getSettings`, `updateSettings`,
`listAuditLogs`, `getOverview`

## การหยุด / เล่นต่อ / ยกเลิกรอบ

| Action | เงื่อนไข | ผลลัพธ์ |
|---|---|---|
| `pauseRound` | รอบต้องเป็น `ACTIVE` | เปลี่ยนเป็น `PAUSED` + audit `ROUND_PAUSED` |
| `resumeRound` | รอบต้องเป็น `PAUSED` และไม่มีรอบ `ACTIVE` อื่น | กลับเป็น `ACTIVE` + audit `ROUND_RESUMED` |
| `cancelRound` | รอบต้องไม่ใช่ `COMPLETED` | เปลี่ยนเป็น `COMPLETED` + audit `ROUND_CANCELLED` |
| `updateRound` | รอบต้องเป็น `DRAFT` หรือ `PAUSED` | แก้ชื่อ/รายละเอียด/ช่วงเวลาได้ แต่ถ้า `PAUSED` ห้ามเปลี่ยน `ballCount` |

`updateRound` ตรวจเพิ่มเติมว่า `ballCount` ต้องไม่น้อยกว่าจำนวนรางวัลทั้งหมด
และทุกคำสั่งเขียน Audit Log ผ่าน helper `audit()`

## กติกาความถูกต้อง (server-side)

- ตรวจสิทธิ์แอดมินทุกครั้งจากอีเมลผู้ใช้เทียบกับตาราง `admins` หรือ `pongka@kku.ac.th`
  (ไม่เชื่อ role ที่ส่งมาจาก client)
- กันเปิดซ้ำด้วย unique index ของฐานข้อมูล ไม่ใช่การเช็กจาก client:
  `plays(roundId, userId)`, `plays(ballId)`, `balls(roundId, number)`
- การเปิดลูกที่ชนกัน: การสร้างแถว `plays` จะล้มเหลวถ้าชน unique index แล้วฟังก์ชันคืน
  `ALREADY_PLAYED` หรือ `BALL_TAKEN` ตามสถานการณ์
- ตำแหน่งรางวัลถูกสุ่มใน `start-round` และเก็บใน `balls` เท่านั้น
  `get-game-state` ส่งเฉพาะ `{ id, number }` ของลูกที่ยังไม่เปิด
- เริ่มเกม/เล่นต่อถูกบล็อกถ้ามีรอบ `ACTIVE`/`PAUSED` อื่นที่ยังเหลือรางวัล

## Environment Variables

ตั้งใน Appwrite Console → Functions → Settings → Environment variables

| ตัวแปร | จำเป็น | หมายเหตุ |
|---|---|---|
| `APPWRITE_API_KEY` | ใช่ | key ที่มีสิทธิ์อ่าน/เขียน TablesDB ของโปรเจกต์ (ห้าม commit) |
| `APPWRITE_FUNCTION_API_ENDPOINT` | ไม่ | ค่าเริ่มต้น `https://sgp.cloud.appwrite.io/v1` |
| `APPWRITE_FUNCTION_PROJECT_ID` | ไม่ | ค่าเริ่มต้น `6b18192ed4df28375534` |

โค้ดอ่าน key จาก header `x-appwrite-key` ก่อน แล้วจึง fallback ไปที่ environment variable
จึงไม่ต้องฝัง key ลงในโค้ด

## Deploy

```powershell
cd "D:\github\HR STAR GIFT"
appwrite.cmd login
appwrite.cmd push tables      # ต้องมี PAUSED ใน enum ของ rounds.status
appwrite.cmd push functions   # build + deploy ทั้งสองฟังก์ชัน
```

ข้อควรระวัง

- **ห้ามใช้ `appwrite push tables --prune`** เพราะอาจลบตาราง/คอลัมน์ที่ไม่มีใน config
- หลัง push tables ให้ตรวจใน Console ว่าคอลัมน์ `rounds.status` มีค่า
  `DRAFT, READY, ACTIVE, PAUSED, PRIZES_EXHAUSTED, COMPLETED`
- `appwrite push functions` ต้องมี `APPWRITE_API_KEY` ใน environment ของแต่ละฟังก์ชัน
- runtime ที่ใช้คือ `node-22` และ dependency ถูก pin ไว้ที่ `node-appwrite@33.0.0`

## โครงสร้างไฟล์

```
appwrite-functions/
├── open-ball/
│   ├── package.json
│   └── src/
│       ├── main.js           router ตาม path
│       ├── open-ball.js      เปิดลูก + ตัดสินรางวัล
│       ├── create-round.js   สร้างรอบ
│       ├── start-round.js    เริ่มเกม + สุ่มตำแหน่ง
│       └── admin-actions.js  คำสั่งแอดมินทั้งหมด
└── get-game-state/
    ├── package.json
    └── src/main.js           อ่านสถานะเกมแบบปลอดภัย
```

## ทดสอบและตรวจสอบ

```powershell
node scripts/check.mjs        # ตรวจ syntax/import ของ frontend + functions
node --test tests/*.test.mjs  # ชุดทดสอบหน่วย
```

การทดสอบ end-to-end ให้ทำบนระบบจริง: เริ่มรอบ → เปิดลูก → หยุด → ยืนยันว่าเปิดลูกไม่ได้
→ แก้ชื่อ/เวลา → เล่นต่อ → ยกเลิก แล้วตรวจ Audit Log และตาราง `rounds`

## หลักการสำคัญ

- ใช้ Appwrite API Key เฉพาะใน Environment Variables ของ Function เท่านั้น
- ห้ามส่ง `prizeId` ของลูกบอลที่ยังไม่ถูกเปิดไปยัง Browser
- การจองลูกบอลต้องพึ่ง unique constraint ของฐานข้อมูลเป็นตัวตัดสินสุดท้าย
- ทุกคำสั่งของแอดมินต้องตรวจสิทธิ์ที่เซิร์ฟเวอร์ทุกครั้ง
