# CLAUDE.md

Foreman Secret Santa v2 (2026), a mobile-first PWA at https://4manss.com. Everything lives in `app/`.

## Commands (run in `app/`)

```bash
npm install
npm run build        # client -> dist/
npm run dev          # server on :3000 with --watch, reads .env
npm run dev:client   # Vite on :5173, proxies /api (set ORIGIN to match for passkeys)
npm test             # node:test suite, must stay green
npm run seed         # idempotent 2025 groups
npm run icons        # re-render PNG icons from client/public/icons/favicon.svg
docker compose up -d --build   # production (Debian), app on 127.0.0.1:3120 + cloudflared
```

## Layout

- `server/app.js` builds the Express app (`createApp(config)`); `server/index.js` starts it plus the scheduler.
- `server/config.js` reads env. Refuses to start in production without `PAIRING_KEY` or with `DEV_VIRTUAL_AUTHENTICATOR`.
- `server/db.js` holds append-only migrations (never edit a shipped one).
- `server/services.js` is the domain layer: invites, groups, sealed pairings, the draw, threads.
- `server/routes/`: `auth.js` (passkeys, invites, bootstrap), `me.js` (profile, photo, ideas, unfurl, push), `gift.js` (participant: my person, unwrap, ask/answer, got-it, circle), `admin.js`.
- `server/lib/`: `draw.js` (derangement, single loop preferred), `unfurl.js` (SSRF-guarded og fetch), `images.js` (sniff + sharp), `crypto.js` (AES-GCM seal), `time.js` (TZ helpers), `notify.js` (web-push, nodemailer).
- `shared/soft-authenticator.js`: DEV/TEST-only software passkey used by tests and by the browser when `DEV_VIRTUAL_AUTHENTICATOR=1`.
- `client/src/`: Preact screens (`Welcome`, `Home`, `MyTag`, `Gift`, `Circle`, `Workshop`), `styles.css` (tokens) + `screens.css`.

## Rules that matter

- The admin (Ben) is also a participant. Admin endpoints and UI must never expose pairings except the logged break-glass route. Pairings are sealed with `PAIRING_KEY`; never store recipient ids in plain text.
- Recipients must never learn who their Santa is: thread responses carry only `from: 'santa' | 'recipient'`.
- "Got it" marks are giver-only.
- Every mutation goes through the Origin check; keep new routes under `/api`.
- Design direction: paper and ink (kraft table, cream tags, twine, wax red, evergreen, a little gold). Fraunces display, Alegreya Sans body, Reenie Beanie only for tiny hand-written touches. No emoji icons, no purple, no glassy dashboards, no stat widgets. Copy is short, warm, plain.
- Never commit `.env`, `data/`, or tunnel credentials.
