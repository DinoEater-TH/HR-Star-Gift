# HR Star Gift

**ระบบสุ่มของรางวัล กองทรัพยากรบุคคล มหาวิทยาลัยขอนแก่น**
KU Human Resources Lucky Draw

---

## สถานะปัจจุบัน: PHASE 2 — เชื่อมต่อ Appwrite Cloud จริงแล้ว

ระบบทำงานกับ Appwrite Cloud จริง (Google OAuth + ฐานข้อมูลกลาง + Server-side Functions)
ผลการสุ่มและตำแหน่งรางวัลถูกตัดสินที่เซิร์ฟเวอร์เท่านั้น — เบราว์เซอร์ไม่เคยได้รับตำแหน่งรางวัลของลูกที่ยังไม่เปิด

- เว็บไซต์: https://dinoeater-th.github.io/hr-star-gift/
  (หากเปิดแล้วขึ้น 404 ให้ตรวจ Settings → Pages ของ repository ว่าชี้ไปที่ branch `main` และโฟลเดอร์ `/` แล้ว)
- Appwrite endpoint: `https://sgp.cloud.appwrite.io/v1`
- Project ID: `6b18192ed4df28375534`
- Database: `hr_star_gift` (9 ตาราง)

> ⚠️ **ก่อนใช้งานจริงต้อง push schema และ functions ล่าสุดขึ้น cloud ก่อน** เพราะชุดนี้เพิ่มสถานะ `PAUSED`
> ในตาราง `rounds` และเพิ่มคำสั่งหยุด/เล่นต่อ/ยกเลิกรอบใน functions — ดูหัวข้อ “การติดตั้งและ deploy”

---

## ภาพรวมสถาปัตยกรรม

```
เบราว์เซอร์ (HTML + CSS + JS ไม่มี build step)
   │  Appwrite Web SDK (ไม่มี API key ฝั่ง client)
   ├── Appwrite Auth        Google OAuth
   ├── Appwrite Functions   ตัดสินผล/ตรวจสิทธิ์ทั้งหมด
   └── Appwrite TablesDB    ข้อมูลกลาง 9 ตาราง
             ▲
             │ ใช้ API key เฉพาะใน Environment Variables ของ Function
        open-ball / get-game-state
```

### ฟังก์ชันฝั่งเซิร์ฟเวอร์ (แพ็กเกจฟรีจำกัด 2 ฟังก์ชัน จึงรวมงานไว้ใน router)

| Function | สิทธิ์เรียก | เส้นทาง | หน้าที่ |
|---|---|---|---|
| `open-ball` | ผู้ใช้ที่ล็อกอิน | `/` | เปิดลูกบอล 1 ครั้ง/บัญชี/รอบ (Atomic ด้วย unique index) |
| | | `/create-round` | สร้างรอบกิจกรรม (เฉพาะแอดมิน) |
| | | `/start-round` | ตรวจเงื่อนไข + สุ่มตำแหน่งรางวัลด้วย `crypto.randomInt` + ล็อกรอบ |
| | | `/admin-actions` | คำสั่งจัดการทั้งหมดผ่าน `body.action` (เฉพาะแอดมิน) |
| `get-game-state` | ทุกคน (อ่านอย่างเดียว) | `/` | คืนสถานะเกมที่ปลอดภัย ไม่ส่ง `prizeId` ของลูกที่ยังไม่เปิด |

---

## สิ่งที่ทำเสร็จใน Phase 2

| หน้า | ไฟล์ | รายละเอียด |
|---|---|---|
| หน้าแรก | `index.html` | โลโก้ แนะนำระบบ ปุ่ม Login ข้อมูลรอบที่เปิดอยู่ ของรางวัล และวิธีเล่น |
| เข้าสู่ระบบ | `login.html` | Google OAuth จริงผ่าน Appwrite และรองรับ `?next=` หลังล็อกอิน |
| ผู้เล่น | `player.html` | สถิติส่วนตัว กริดลูกบอล อนิเมชันเปิดลูก ผลรางวัล ประวัติส่วนตัว และแบนเนอร์ตอนกิจกรรมหยุด |
| ผู้ดูแล | `admin.html` | แดชบอร์ด รอบกิจกรรม ของรางวัล ผู้โชคดี ผู้เล่น ตั้งค่า และ Audit Log |
| กระดาน LIVE | `board.html` | จอใหญ่สำหรับโปรเจกเตอร์ อัปเดตอัตโนมัติทุก ~4 วินาที |
| PWA | `manifest.webmanifest`, `sw.js` | ติดตั้งบนมือถือและแคชไฟล์พื้นฐาน (bump `CACHE_VERSION` เมื่อ deploy) |

### ฟังก์ชันที่ใช้งานได้

**ผู้เล่น**
- เข้าสู่ระบบด้วย Google บัญชีเดียวใช้ได้ทั้งเล่นและจัดการ (ถ้าเป็นแอดมิน)
- เปิดลูกบอลได้ **1 ลูกต่อ 1 รอบ** ต่อบัญชี ป้องกันซ้ำด้วย unique index ที่ฐานข้อมูล
- ลูกที่ถูกเปิดแล้วหายจากทุกหน้าจอ และกระดานผู้โชคดีอัปเดตตามสัญญาณ Realtime (มี polling safety-net ทุก ~15 วินาที)
- เมื่อกิจกรรมถูกหยุดชั่วคราว ผู้เล่นเห็นข้อความแจ้งและเปิดลูกไม่ได้ จนกว่าแอดมินจะกดเล่นต่อ
- เมื่อรางวัลหมด สถานะเปลี่ยนเป็น `PRIZES_EXHAUSTED` และปิดการเปิดลูกเพิ่ม

**ผู้ดูแล**
- สร้างรอบกิจกรรม กำหนดจำนวนลูกบอล และเพิ่ม/แก้ไข/ลบของรางวัล (เฉพาะรอบ `DRAFT`)
- ตรวจเงื่อนไข “จำนวนลูกบอล ≥ จำนวนรางวัล” ทั้งตอนแก้ไขและก่อนเริ่มเกม
- เริ่มเกม → สุ่มตำแหน่งรางวัลฝั่งเซิร์ฟเวอร์และล็อกข้อมูลทันที
- **หยุดชั่วคราว / เล่นต่อ / ยกเลิกกิจกรรม** ระหว่างรอบได้ (รายละเอียดในหัวข้อถัดไป)
- ปิดรอบเมื่อรางวัลหมด และสร้างรอบใหม่ได้เฉพาะเมื่อรอบปัจจุบันไม่มีรางวัลเหลือ
- ค้นหา/ส่งออก CSV ผู้โชคดีและผู้เล่น
- ตั้งค่าสิทธิ์การเข้าเล่น: ทุกบัญชี / เฉพาะ `@kku.ac.th` / เฉพาะอีเมลในรายการ
- ดูรายชื่อผู้ดูแลระบบ และดู Audit Log ทุกการกระทำสำคัญ (การเพิ่มผู้ดูแลทำในตาราง `admins` ผ่าน Appwrite Console)

---

## วงจรสถานะของรอบกิจกรรม

```
DRAFT ──เริ่มเกม──► ACTIVE ──หยุด──► PAUSED
                     │  ▲              │
                     │  └──เล่นต่อ─────┘
                     │
                     ├──รางวัลหมด──► PRIZES_EXHAUSTED ──ปิดรอบ──► COMPLETED
                     └──ยกเลิก──────────────────────────────────► COMPLETED
```

| สถานะ | ความหมาย | ผู้เล่นเปิดลูกได้ |
|---|---|---|
| `DRAFT` | ฉบับร่าง แก้ไขรางวัล/จำนวนลูกได้ | ไม่ได้ |
| `ACTIVE` | กำลังเปิดกิจกรรม | ได้ |
| `PAUSED` | หยุดชั่วคราวเพื่อแก้ไขข้อมูล | ไม่ได้ (`ROUND_PAUSED`) |
| `PRIZES_EXHAUSTED` | รางวัลแจกครบแล้ว | ไม่ได้ |
| `COMPLETED` | ปิดรอบหรือถูกยกเลิก (เก็บประวัติ) | ไม่ได้ |

### การหยุด / เล่นต่อ / ยกเลิก

| การกระทำ | ทำได้เมื่อ | ผลลัพธ์ |
|---|---|---|
| **หยุดชั่วคราว** | รอบเป็น `ACTIVE` | เปลี่ยนเป็น `PAUSED` ผู้เล่นเปิดลูกไม่ได้ แต่ลูกบอล/รางวัล/ผลที่แจกแล้วยังอยู่ครบ |
| **เล่นต่อ** | รอบเป็น `PAUSED` และไม่มีรอบ `ACTIVE` อื่น | กลับเป็น `ACTIVE` โดยใช้ลูกบอลและตำแหน่งรางวัลชุดเดิม |
| **ยกเลิกกิจกรรม** | รอบยังไม่ `COMPLETED` | เปลี่ยนเป็น `COMPLETED` ทันที ย้อนกลับไม่ได้ แต่ประวัติผู้โชคดีและ Audit Log ยังอยู่ |

**ระหว่าง `PAUSED` แก้ไขได้เฉพาะ:** ชื่อรอบ รายละเอียด ช่วงเวลาเริ่ม/สิ้นสุด
**ล็อกไว้ไม่ให้แก้:** จำนวนลูกบอล รายการของรางวัล จำนวนรางวัล และตำแหน่งรางวัลในลูกบอล

### กติกาการป้องกันรอบซ้อน

- ระบบอนุญาตให้มีรอบที่ยังเหลือรางวัลได้เพียงรอบเดียวในสถานะ `ACTIVE`/`PAUSED`
- ถ้ามีรอบดังกล่าวอยู่ การ **สร้างรอบใหม่ / เริ่มเกม / เล่นต่อ** จะถูกบล็อกจนกว่าจะแจกครบ หยุด หรือยกเลิกรอบนั้น
- ประวัติทุกรอบจะถูกเก็บไว้ ไม่ถูกลบเมื่อเริ่มรอบใหม่

---

## การติดตั้งและ deploy

### สิ่งที่ต้องมี

- Node.js 18 ขึ้นไป
- Appwrite CLI (ติดตั้งด้วย `npm install -g appwrite-cli`; บน Windows ที่บล็อกสคริปต์ `.ps1` ให้เรียก `npm.cmd` / `appwrite.cmd`)
- สิทธิ์เจ้าของโปรเจกต์ Appwrite `6b18192ed4df28375534`

### 1) Push schema (ตาราง) ขึ้น cloud

```powershell
cd "D:\github\HR STAR GIFT"
appwrite.cmd login
appwrite.cmd push tables
```

> - **ห้ามใช้ `--prune`** เพราะอาจลบตาราง/คอลัมน์ที่ไม่มีใน config
> - หลัง push ให้เปิด Appwrite Console → Database `hr_star_gift` → ตาราง `rounds` → คอลัมน์ `status`
>   แล้วตรวจว่ามีค่า `PAUSED` อยู่จริง (ถ้า CLI ไม่อัปเดต enum ให้เพิ่มเองใน Console)

### 2) Push functions

```powershell
appwrite.cmd push functions
```

ตรวจว่า Environment Variables ของทั้งสองฟังก์ชันมี `APPWRITE_API_KEY`
(ค่า key ต้องมีสิทธิ์อ่าน/เขียนตารางในฐานข้อมูลนี้) และใช้ runtime `node-22`

> ฟังก์ชัน `open-ball` ต้องมี scope `files.read` และ `files.write` สำหรับอัปโหลดรูปของรางวัล
> (กำหนดไว้ใน `appwrite.config.json` แล้ว — ตรวจใน Console → Functions → Open Ball → Settings → Scopes)

### 3) เตรียม Storage bucket สำหรับรูปของรางวัล

รูปที่แอดมินอัปโหลดจากมือถือ/คอมพิวเตอร์จะถูกย่อและบีบอัดในเบราว์เซอร์
(ด้านยาวสุด 640 px, WebP, เป้าหมายไม่เกิน ~200 KB) แล้วเก็บใน Appwrite Storage
bucket ชื่อ `prize_images` — ถ้ายังไม่มีให้สร้างครั้งเดียว:

```powershell
appwrite.cmd storage create-bucket --bucket-id prize_images --name "Prize Images" `
  --permissions 'read("any")' --maximum-file-size 2097152 `
  --allowed-file-extensions png --allowed-file-extensions jpg `
  --allowed-file-extensions jpeg --allowed-file-extensions webp `
  --compression none --antivirus --transformations --enabled
```

> - `read("any")` ทำให้ผู้เล่นและกระดาน LIVE ดูรูปได้โดยไม่ต้องล็อกอิน
> - การอัปโหลด/ลบไฟล์ทำผ่านฟังก์ชัน `open-ball` เท่านั้น (ตรวจสิทธิ์แอดมินที่เซิร์ฟเวอร์)
> - รูปเก่าจะถูกลบอัตโนมัติเมื่อเปลี่ยนรูปหรือลบรางวัล (เฉพาะรอบฉบับร่างที่ยังไม่มีผู้โชคดี)

### 4) ตั้งค่า OAuth และเว็บ

- Google Cloud Console → OAuth Client → Authorized JavaScript origins ต้องมีโดเมนที่ใช้งานจริง
  (เช่น `http://localhost:5173` และ `https://dinoeater-th.github.io`)
- Appwrite Console → Auth → Google เปิด provider และใส่ Client ID/Secret
- Deploy ไฟล์เว็บ (GitHub Pages หรือ hosting ใดก็ได้ที่เป็น HTTPS)
- เมื่อแก้ไฟล์ที่ถูกแคช ให้ bump `CACHE_VERSION` ใน `sw.js` ทุกครั้ง

---

## วิธีเปิดทดสอบบนเครื่อง

ต้องมี **Node.js 18 ขึ้นไป** แล้วเปิด PowerShell ในโฟลเดอร์โปรเจกต์:

```powershell
node scripts/serve.mjs
# หรือถ้า npm ใช้งานได้: npm run dev
```

เปิดเบราว์เซอร์ที่ **http://localhost:5173**

> ต้องเปิดผ่าน `http://` ไม่ใช่ดับเบิลคลิกไฟล์ `index.html` เพราะระบบใช้ ES Modules และ Service Worker

### บัญชีทดลอง

ในโหมดจริง (ค่าเริ่มต้น `DEMO_MODE: false` ใน `js/config.js`) ต้องเข้าสู่ระบบด้วย Google
บัญชีที่จะเห็นเมนูผู้ดูแลต้องเป็นอีเมลในตาราง `admins` หรืออีเมลผู้ดูแลหลัก `pongka@kku.ac.th`

### โหมดสาธิต (สำหรับพัฒนา UI โดยไม่ต่อเน็ต)

เปลี่ยน `DEMO_MODE: true` ใน `js/config.js` แล้วรีโหลด — ระบบจะใช้ `js/demo/demo-backend.js`
เก็บข้อมูลใน `localStorage` ของเบราว์เซอร์ และปุ่ม Google จะเข้าสู่ระบบเป็นบัญชีผู้ดูแลหลักทันที
**ห้ามใช้โหมดนี้จับรางวัลจริง**

### ตรวจสอบโค้ดและรันชุดทดสอบ

```powershell
node scripts/check.mjs        # syntax, ไฟล์ที่อ้างอิง, import, ข้อมูลลับ, functions
node --test tests/*.test.mjs  # ชุดทดสอบหน่วยของฟังก์ชันกลาง (ui.js)
```

---

## โครงสร้างโปรเจกต์

```
hr-star-gift/
├── index.html                 หน้าแรก
├── login.html                 เข้าสู่ระบบ (Google OAuth)
├── player.html                หน้าเล่นเกม
├── admin.html                 คอนโซลผู้ดูแล
├── board.html                 กระดานผู้โชคดี (Live Board)
├── manifest.webmanifest       PWA manifest
├── sw.js                      Service Worker (bump CACHE_VERSION เมื่อ deploy)
├── appwrite.config.json       schema 9 ตาราง + functions (ใช้กับ Appwrite CLI)
├── css/
│   ├── main.css               ระบบดีไซน์หลัก + หน้าแรก + Login
│   ├── animation.css          อนิเมชันและเอฟเฟกต์
│   ├── player.css             หน้าผู้เล่น
│   ├── admin.css              หน้าผู้ดูแล
│   └── board.css              กระดาน LIVE
├── js/
│   ├── config.js              ค่าตั้งต้น (ไม่มี secret)
│   ├── app.js                 งานกลางของทุกหน้า + แปลง error code
│   ├── ui.js                  ไอคอน ลูกบอล SVG Toast Modal สถานะรอบ
│   ├── audio.js               เสียงสังเคราะห์ด้วย Web Audio
│   ├── starfield.js           พื้นหลังอวกาศ
│   ├── data.js                Data Layer (เลือก Demo/Appwrite แบบ lazy-load)
│   ├── appwrite-backend.js    ตัวเชื่อม Appwrite จริง (Auth + Functions)
│   ├── image-utils.js         ย่อ/บีบอัดรูป (WebP ≤ 640px) ก่อนอัปโหลด
│   ├── auth.js                Session + ป้องกันหน้า
│   ├── demo/demo-backend.js   Backend จำลอง (ใช้เฉพาะโหมดสาธิต)
│   ├── home.js / login.js / player.js / admin.js / board.js
├── appwrite-functions/
│   ├── open-ball/             router: open-ball, create-round, start-round, admin-actions
│   └── get-game-state/        อ่านสถานะเกมแบบปลอดภัย
├── assets/
│   ├── images/                โลโก้ อวตาร และรูปของรางวัล
│   ├── icons/
│   ├── sounds/                (เสียงสร้างด้วย Web Audio จึงยังไม่มีไฟล์เสียง)
│   └── fonts/                 (ใช้ Google Fonts: Prompt + Sarabun)
├── docs/
│   └── USER_MANUAL_TH.md      คู่มือการใช้งาน
├── scripts/                   dev server + ตัวตรวจโค้ด
└── tests/                     ชุดทดสอบ
```

---

## หมายเหตุด้านความปลอดภัย

- **ค่าลับทุกชนิด (API Key, Server Secret) อยู่ใน Appwrite Environment Variables เท่านั้น** ไม่ถูก commit ลง GitHub
- ฝั่งเบราว์เซอร์ใช้ Appwrite Web SDK โดยไม่มี API key และเรียกข้อมูลผ่าน Functions เท่านั้น
- ทุกคำสั่งของผู้ดูแลถูกตรวจสิทธิ์ที่เซิร์ฟเวอร์อีกครั้ง (อีเมลต้องอยู่ในตาราง `admins` หรือเป็นผู้ดูแลหลัก)
- `get-game-state` ตัด `prizeId` ของลูกบอลที่ยังไม่เปิดออก จึงเดาตำแหน่งรางวัลจากหน้าเว็บไม่ได้
- ตำแหน่งรางวัลถูกสุ่มด้วย `crypto.randomInt` (Fisher–Yates) ฝั่งเซิร์ฟเวอร์ และเก็บในตาราง `balls`
- การกันเปิดซ้ำ/เปิดลูกเดียวกันอาศัย unique index ของฐานข้อมูล:
  `plays(roundId, userId)`, `plays(ballId)` และ `balls(roundId, number)` — ไม่ใช่การเช็กฝั่ง client
- Audit Log บันทึกการสร้าง/แก้ไข/เริ่ม/หยุด/เล่นต่อ/ยกเลิก/ปิดรอบ การเพิ่ม/ถอดผู้ดูแล และการเปิดลูกบอล
- การตั้งค่าสิทธิ์การเข้าเล่นและการเพิ่ม/ถอดผู้ดูแล จำกัดเฉพาะผู้ดูแลหลัก (`pongka@kku.ac.th`) และตรวจที่เซิร์ฟเวอร์
- ระบบไม่อนุญาตให้ถอดผู้ดูแลหลักหรือถอดตัวเองออกจากรายชื่อผู้ดูแล

---

## ข้อจำกัดของเวอร์ชันปัจจุบัน

- “เรียลไทม์” ใช้ Appwrite Realtime ผ่านตาราง `live_signals` (ตัวสัญญาณที่ส่งจาก server: ไม่มีข้อมูลรางวัล/ตำแหน่งลูก/อีเมลผู้เล่น) พร้อม polling safety-net ทุก ~15 วินาที
- ตาราง `live_signals` เก็บ max ~6 ชั่วโมง และถูกล้างเอง (สัญญาณ: `round-created`, `round-started`, `round-updated`, `round-completed`, `round-deleted`, `ball-opened`, `prize-saved`, `prize-deleted`, `settings-updated`)
- แพ็กเกจฟรีสร้างได้ 2 ฟังก์ชัน จึงรวม endpoint ฝั่งแอดมินไว้ใน `open-ball` router
- ยังไม่มี GitHub Actions — deploy เว็บเป็นขั้นตอน manual และต้อง bump `CACHE_VERSION` เอง
- ทดสอบโหลดจำลอง 60 บัญชีพร้อมกันผ่านแล้ว (ไม่มีลูกซ้ำ/สิทธิ์ซ้ำ/จำนวนรางวัลถูกต้อง) แต่ยังควรซักซ้อมกับอุปกรณ์จริงก่อนวันงาน

---

## แผนดำเนินการถัดไป

- ~~**Phase 3** — เก็บรายละเอียดการจัดการรอบ/รางวัล (validation, สิทธิ์, ประวัติ)~~ **เสร็จแล้ว**
  - ตรวจชื่อ/ช่วงเวลา/จำนวนรางวัลกับลูกบอลทั้งฝั่งเซิร์ฟเวอร์และหน้าจอ
  - จำกัดการตั้งค่าและจัดการผู้ดูแลเฉพาะผู้ดูแลหลัก
  - เพิ่มประวัติผู้โชคดีและส่งออก CSV รายรอบ
- ~~**Phase 4** — เสร็จแล้ว~~
  - เปลี่ยนจาก polling เป็น Appwrite Realtime ผ่านตาราง `live_signals` (ตัวสัญญาณไม่มีข้อมูลรางวัล/ตำแหน่งลูก/อีเมลผู้เล่น)
  - เหลือ polling safety-net ทุก ~15 วินาที
  - ตรวจ race condition ด้วยการทดสอบโหลด (ยังไม่ได้ทดสอบ 50–60 คนจริง)
- ~~**Phase 5** — เสร็จแล้ว~~
  - Live Board แสดงเวลาล่าสุดที่อัปเดต และปุ่มส่งออกผู้โชคดี (CSV/JSON)
  - ผู้ดูแลรีเซ็ตรอบที่เริ่มแล้วกลับเป็นฉบับร่างได้ (ล้างผลการเล่น/ลูกบอล/ผู้โชคดีของรอบนั้น แต่เก็บรางวัลและตั้งค่ารอบ) พร้อมยืนยันชื่อรอบ
- ~~**Phase 6** — เสร็จแล้ว~~
  - Security review: ไม่มี secret ใน frontend/repo, ตารางฐานข้อมูลเป็น server-only (ไม่มี client permission), get-game-state ส่งเฉพาะข้อมูลสาธารณะ (ไม่มี prizeId/ตำแหน่งรางวัล), action แอดมินตรวจสิทธิ์ฝั่งเซิร์ฟเวอร์ทุกครั้ง, bucket รูปเป็น public-read อย่างเดียว
  - ทดสอบโหลดจำลอง 60 ผู้เล่นเปิดลูกพร้อมกัน: 60/60 สำเร็จ ไม่ซ้ำลูก/ไม่ซ้ำสิทธิ์/รางวัลถูกต้อง (รวม ~5 วินาที)
  - PWA: manifest + service worker + precache ครบ (เพิ่ม `js/image-utils.js`, `404.html`) และลงทะเบียน SW
  - อัปเดตคู่มือ (`docs/USER_MANUAL_TH.md`) และ deploy GitHub Pages

---

© กองทรัพยากรบุคคล มหาวิทยาลัยขอนแก่น
กราฟิก ตัวละคร ลูกบอล และเสียงทั้งหมดในโปรเจกต์นี้สร้างขึ้นใหม่ ไม่ได้นำภาพ โลโก้ หรือเพลงที่มีลิขสิทธิ์จาก Star Gift มาใช้
