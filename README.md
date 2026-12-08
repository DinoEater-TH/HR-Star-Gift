# HR DRAGON BALL

**ระบบสุ่มของรางวัล กองทรัพยากรบุคคล มหาวิทยาลัยขอนแก่น**
KU Human Resources Lucky Draw

---

## สถานะปัจจุบัน: PHASE 1 — เผยแพร่บน GitHub Pages แล้ว (ยังไม่เชื่อม Appwrite)

Phase 1 สร้างหน้าจอและโครงสร้างทั้งหมดเสร็จแล้ว และเผยแพร่ที่
https://dinoeater-th.github.io/HR-Dragon-Ball/ โดยยัง **ไม่เชื่อมต่อ Appwrite**

> ⚠️ ระบบเบื้องหลังยังจัดเก็บข้อมูลและสุ่มผลในเบราว์เซอร์ของผู้เปิดเว็บแต่ละคน
> **ห้ามใช้จับรางวัลจริง** จนกว่าจะเชื่อม Appwrite ใน Phase 2 (การสุ่มจริงต้องเกิดที่ Appwrite Functions)

---

## สิ่งที่ทำเสร็จใน Phase 1

| หน้า | ไฟล์ | รายละเอียด |
|---|---|---|
| หน้าแรก | `index.html` | โลโก้ แนะนำระบบ ปุ่ม Login ข้อมูลรอบที่เปิดอยู่ ของรางวัล และวิธีเล่น |
| เข้าสู่ระบบ | `login.html` | หน้าต่าง Login (เดโม), บัญชีทดลองผู้เล่น/แอดมิน, ทดสอบสิทธิ์ถูกปฏิเสธ |
| ผู้เล่น | `player.html` | สถิติส่วนตัว กริดลูกบอล 60 ลูก อนิเมชันเปิดลูก ผลรางวัล ประวัติส่วนตัว |
| ผู้ดูแล | `admin.html` | แดชบอร์ด รอบกิจกรรม ของรางวัล ผู้โชคดี ผู้เล่น ตั้งค่า และ Audit Log |
| กระดาน LIVE | `board.html` | จอใหญ่สำหรับโปรเจกเตอร์ อัปเดตเรียลไทม์ผ่าน BroadcastChannel |
| PWA | `manifest.webmanifest`, `sw.js` | ติดตั้งบนมือถือและแคชไฟล์พื้นฐาน |

### ฟังก์ชันที่ใช้งานได้ในเวอร์ชันเผยแพร่ปัจจุบัน

- สร้างรอบกิจกรรมใหม่ (เมื่อรางวัลรอบปัจจุบันหมดแล้ว) กำหนดจำนวนลูกบอล และเพิ่ม/แก้ไข/ลบของรางวัล (เฉพาะรอบ DRAFT)
- ตรวจสอบเงื่อนไข “จำนวนลูกบอล ≥ จำนวนรางวัล” ทั้งตอนแก้ไขรอบและก่อนเริ่มเกม
- เริ่มเกม → สุ่มตำแหน่งรางวัล (Fisher–Yates + `crypto.getRandomValues`) และล็อกข้อมูล
- เปิดลูกบอล 1 ครั้ง/บัญชี/รอบ พร้อมป้องกันการเปิดลูกซ้ำ
- ลูกบอลที่ถูกเปิดจะหายไปจากผู้เล่นทุกคนและกระดานผู้โชคดีแบบเรียลไทม์ (ทดสอบได้หลายแท็บ)
- เมื่อรางวัลหมด สถานะเปลี่ยนเป็น `PRIZES_EXHAUSTED` และปิดการเปิดลูกเพิ่ม
- สร้างรอบใหม่ได้เฉพาะเมื่อรางวัลในรอบปัจจุบันหมดแล้ว และเก็บประวัติรอบเก่าไว้
- ค้นหา/ส่งออก CSV ผู้โชคดีและผู้เล่น
- ตั้งค่าสิทธิ์การเข้าเล่น: ทุกบัญชี / เฉพาะ `@kku.ac.th` / เฉพาะอีเมลในรายการ

### ยังไม่ทำใน Phase 1 (ตามแผน)

- Appwrite Cloud, ฐานข้อมูลจริง, Google OAuth จริง, Realtime ของ Appwrite
- Appwrite Functions สำหรับสุ่ม/เปิดลูกบอลฝั่งเซิร์ฟเวอร์
- GitHub Actions + GitHub Pages deployment
- การทดสอบพร้อมผู้เล่น 50–60 คนบนระบบจริง

---

## วิธีเปิดทดสอบบนเครื่อง

ต้องมี **Node.js 18 ขึ้นไป** (เครื่องนี้มีแล้ว) แล้วเปิด PowerShell ในโฟลเดอร์โปรเจกต์:

```powershell
npm run dev
```

จากนั้นเปิดเบราว์เซอร์ที่ **http://localhost:5173**

> ต้องเปิดผ่าน `http://` ไม่ใช่ดับเบิลคลิกไฟล์ `index.html` เพราะระบบใช้ ES Modules และ Service Worker

### บัญชีทดลอง

| บทบาท | อีเมล | วิธีเข้า |
|---|---|---|
| ผู้เล่น | `nattapon.j@kku.ac.th` | ปุ่ม “เข้าสู่ระบบด้วย Google” ในหน้าเข้าสู่ระบบ |
| ผู้ดูแลระบบ | `pongka@kku.ac.th` | บัญชีทดลอง “ผู้ดูแลระบบ (Admin)” |

ทดสอบสิทธิ์ถูกปฏิเสธได้ที่หัวข้อ “ทดสอบบัญชีที่ไม่ได้รับอนุญาต” แล้วลองอีเมล `somchai@gmail.com`

### ทดสอบ Realtime

เปิด `board.html` อีกแท็บ (หรืออีกเบราว์เซอร์) แล้วเปิดลูกบอลในหน้า `player.html`
ลูกบอลจะหายจากทุกแท็บ และชื่อผู้โชคดีจะขึ้นบนกระดานภายในไม่กี่วินาที

### ตรวจสอบโค้ดและรันชุดทดสอบ

```powershell
npm run check   # ตรวจ syntax, ไฟล์ที่อ้างอิง, import, และข้อมูลลับ
npm test        # ชุดทดสอบหน่วยของฟังก์ชันกลาง (ui.js)
```

---

## โครงสร้างโปรเจกต์

```
hr-dragon-ball/
├── index.html                 หน้าแรก
├── login.html                 เข้าสู่ระบบ
├── player.html                หน้าเล่นเกม
├── admin.html                 คอนโซลผู้ดูแล
├── board.html                 กระดานผู้โชคดี (Live Board)
├── manifest.webmanifest       PWA manifest
├── sw.js                      Service Worker
├── css/
│   ├── main.css               ระบบดีไซน์หลัก + หน้าแรก + Login
│   ├── animation.css          อนิเมชันและเอฟเฟกต์
│   ├── player.css             หน้าผู้เล่น
│   ├── admin.css              หน้าผู้ดูแล
│   └── board.css              กระดาน LIVE
├── js/
│   ├── config.js              ค่าตั้งต้น (ไม่มี secret)
│   ├── app.js                 งานกลางของทุกหน้า
│   ├── ui.js                  ไอคอน ลูกบอล SVG Toast Modal
│   ├── audio.js               เสียงสังเคราะห์ด้วย Web Audio
│   ├── starfield.js           พื้นหลังอวกาศ
│   ├── data.js                Data Layer (สลับ Demo → Appwrite ใน Phase 2)
│   ├── auth.js                Session + ป้องกันหน้า
│   ├── demo/demo-backend.js   Backend จำลอง (ใช้เฉพาะเดโม)
│   ├── home.js / login.js / player.js / admin.js / board.js
│   └── realtime.js            (จะเพิ่มใน Phase 4 — ปัจจุบันใช้ subscribe ใน data layer)
├── assets/
│   ├── images/                โลโก้ อวตาร และรูปของรางวัล (ออกแบบใหม่ทั้งหมด)
│   ├── icons/
│   ├── sounds/                (เสียงสร้างด้วย Web Audio จึงยังไม่มีไฟล์เสียง)
│   └── fonts/                 (ใช้ Google Fonts: Prompt + Sarabun)
├── appwrite-functions/        (Phase 2–4)
├── docs/
│   ├── USER_MANUAL_TH.md
│   └── ...                    (คู่มือเต็มจะเพิ่มใน Phase 6)
├── scripts/                   dev server + ตัวตรวจโค้ด
└── tests/                     ชุดทดสอบ (Phase 6)
```

---

## หมายเหตุด้านความปลอดภัยของเวอร์ชันปัจจุบัน (ก่อนเชื่อม Appwrite)

- ข้อมูลทั้งหมดอยู่ใน `localStorage` ของเบราว์เซอร์ และซิงก์ข้ามแท็บด้วย `BroadcastChannel`
- การตรวจสิทธิ์ Admin ในเดโมทำที่ชั้นข้อมูล (`demo-backend.js`) ทุกครั้ง แต่ยังไม่ใช่การตรวจฝั่งเซิร์ฟเวอร์จริง
- ตำแหน่งรางวัลถูกเก็บในข้อมูลเดโมและไม่ถูกส่งออกผ่าน API สาธารณะ (`getPublicGameState` ตัด `prizeId` ออก) แต่ยังสามารถเข้าถึงได้จากเครื่องผู้ใช้
- **ค่าลับทุกชนิด (API Key, Server Secret) จะอยู่ใน Appwrite Environment Variables เท่านั้น และจะไม่ถูก commit ลง GitHub**

---

## แผนดำเนินการถัดไป

- **Phase 2** — Appwrite Cloud, Database Schema, Google OAuth, Admin จาก Backend, Permissions
- **Phase 3** — Round & Prize Management จริงผ่าน Functions
- **Phase 4** — Lucky Draw Engine (Secure Random ฝั่งเซิร์ฟเวอร์), Atomic open-ball, Realtime
- **Phase 5** — Live Board, Winners History, Export, Reset รอบใหม่
- **Phase 6** — Security Review, ทดสอบ 50–60 คน, PWA, คู่มือครบชุด, Deploy GitHub Pages

---

© กองทรัพยากรบุคคล มหาวิทยาลัยขอนแก่น
กราฟิก ตัวละคร ลูกบอล และเสียงทั้งหมดในโปรเจกต์นี้สร้างขึ้นใหม่ ไม่ได้นำภาพ โลโก้ หรือเพลงที่มีลิขสิทธิ์จาก Dragon Ball มาใช้
