---
name: hr-star-gift-system
description: Playbook for building a secure lucky-draw/gift web app like HR Star Gift (static PWA + Appwrite + server-side random draw). Use when creating a similar event-draw system with Google login, admin panel, realtime board, and no prize mapping exposed to client.
---

# HR Star Gift System Playbook

Use this when building a similar system: งานสุ่มของรางวัล/จับรางวัลออนไลน์ แบบปลอดภัยสำหรับองค์กร (ผู้ใช้ล็อกอิน Google, เปิดลูก/สุ่ม 1 สิทธิ์ต่อรอบ, แอดมินจัดการรอบ/รางวัล, กระดานผู้โชคดี realtime).

## Non-negotiable rules
- Frontend is static (HTML/CSS/JS ES modules, no build). Never put secrets/API keys in frontend.
- All draw decisions are server-side only (Appwrite Functions + API key). Never expose prize-to-ball mapping to client.
- 1 Google account = 1 play per round (enforce with DB unique index on plays: roundId+userId; also unique roundId+ballNumber).
- Race conditions handled by atomic/unique constraints + server checks; verify with concurrent load test.
- Admin permission checked server-side on every admin action (admins table / primary admin email). Primary-admin-only for sensitive settings/admin management.
- Round states: DRAFT -> READY/ACTIVE -> PAUSED/PRIZES_EXHAUSTED -> COMPLETED. Keep history; destructive reset requires explicit confirmation (type round name).
- Realtime signals carry no sensitive data (only kind/roundId/at). Client refetches sanitized state.

## Stack (this project)
- Hosting: GitHub Pages (repo root). PWA: `manifest.webmanifest` + `sw.js` (bump CACHE_VERSION on every frontend deploy).
- Backend: Appwrite Cloud (Auth Google OAuth, TablesDB, Functions, Storage, Realtime).
- Appwrite Web SDK via CDN ESM (`appwrite@17+` style used here: `Client/Account/Functions/Realtime/Channel`).
- Functions runtime: Node (node-appwrite). Plan limit 2 functions => use a router function.

## Data model (tables)
- `users` (email, name, avatarUrl, lastLoginAt)
- `admins` (email, name, isPrimary) — primary `pongka@kku.ac.th` pattern
- `rounds` (name, description, status, totalBalls, openedBalls, totalPrizes, awardedPrizes, startsAt, endsAt, startedAt, completedAt)
- `prizes` (roundId, title, description, imageUrl, quantity, awarded, sortOrder)
- `balls` (roundId, number, prizeId nullable, status available/opened) — prizeId NEVER sent to client
- `plays` (roundId, ballId, userId, userEmail, userName, prizeId, prizeTitle, prizeImageUrl, ballNumber, playedAt) unique (roundId,userId) and (roundId,ballNumber)
- `winners` (roundId, roundName, userId, userName, userEmail, avatarUrl, prizeId, prizeTitle, prizeImageUrl, ballNumber, wonAt)
- `system_settings` (singleton `main`: accessMode kku|all|allowlist, allowlist[])
- `audit_logs` (action, actorEmail, detail, at)
- `live_signals` (kind, roundId, at) — public read, no sensitive payload, short retention (~6h cleanup)

## Function architecture (2-function limit)
- `get-game-state` (execute: any): returns sanitized public state (available balls as {id,number} only, prize summaries, winners without email, myPlay/myHistory for logged-in user). Computes remaining stats.
- `open-ball` (execute: users): router by `req.path`
  - `/` open ball (atomic claim via unique constraints)
  - `/create-round` create DRAFT
  - `/start-round` assign prizes to random balls server-side (crypto random shuffle) and create ball rows
  - `/admin-actions` body.action switch: update/delete/complete/pause/resume/cancel/reset round, save/delete prize, upload/delete prize image, list winners/players/audit, settings, admin add/remove, overview
- Shared helper: `src/signal.js` writes `live_signals` row (kind, roundId, at) and periodically garbage-collects old signals.

## Realtime pattern
- Server emits signal row after every mutation (round-created/started/updated/completed/deleted, ball-opened, prize-saved/deleted, settings-updated).
- Frontend subscribes to `Channel.tablesdb(dbId).table('live_signals').row()`; on event, debounce refetch of state. Fallback polling ~15s when realtime unavailable. Do NOT trust signal payload for data; refetch sanitized state.

## Frontend pages
- `index.html` landing/status; `login.html` Google sign-in only; `player.html` ball grid + open; `board.html` public live winners board (export CSV/JSON) + realtime; `admin.html` round/prize/winner/player/settings/audit management.
- `js/data.js` selects backend (`DEMO_MODE` => demo localStorage backend, else Appwrite backend) so UI stays unchanged.
- Keep Thai UI, mobile-first, clear errors.

## Security checklist
- [ ] No secret in git/frontend; only endpoint/projectId/dbId in config.
- [ ] Tables/rows: no client permissions (server key only). Storage: public read for prize images only.
- [ ] get-game-state never returns prizeId/ball-prize mapping.
- [ ] Admin actions verify admin server-side; primary-only for settings/admin mgmt.
- [ ] Unique indexes enforce 1 play/user/round and 1 play/ball/round.
- [ ] Prize image upload validated (type/size) server-side.
- [ ] Reset is explicit (type round name) and audited.
- [ ] Realtime payload contains no PII/prize mapping.

## Deploy checklist (manual)
1. `npm run check` + `npm test`
2. `npx appwrite-cli push table --all --force` (when schema changes)
3. `npx appwrite-cli push function --function-id open-ball --force --no-logs` (and get-game-state if changed)
4. Bump `CACHE_VERSION` in `sw.js`, commit, push to `main` (GitHub Pages)
5. Verify live SW version + key page loads + one real smoke flow

## Pitfalls learned
- Free plan function count limit (2): consolidate admin actions behind one router function.
- Appwrite TablesDB SDK naming/CLI commands differ (`tablesdb` vs legacy collections) — follow installed CLI help.
- Realtime channel format: `tablesdb.<dbId>.tables.<tableId>.rows`.
- Do not delete historical audit/winner data except explicit admin reset (and clean up test data before go-live).
- Always clean temp test users/rounds after load tests. Verify DB is empty of test artifacts before handoff.
- GitHub Pages caches aggressively; SW cache bump is required for frontend updates.
