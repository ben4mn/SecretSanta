# Foreman Secret Santa (2026)

A small, installable web app for the Foreman family gift exchange at <https://4manss.com>.
Sign-in is Face ID (passkeys). Everyone fills in a gift tag; names are drawn into sealed
pairings; you unwrap your person on your phone; on Christmas the whole circle is revealed.

- Server: Node 22, Express 5, SQLite (better-sqlite3), sharp, @simplewebauthn/server, web-push
- Client: Preact + Vite, no UI kit. Fonts are bundled (Fraunces, Alegreya Sans, Reenie Beanie).
- One container. Data lives in `/data` (`santa.db` and `uploads/`).

## Run it locally

```bash
cd app
npm install
cp .env.example .env          # then edit: see "Local .env" below
npm run build                 # builds the client into dist/
npm run seed                  # adds the 2025 groups (safe to re-run)
npm run dev                   # http://localhost:3000, restarts on server changes
```

Local `.env`:

```
NODE_ENV=development
ORIGIN=http://localhost:3000
RP_ID=localhost
ADMIN_BOOTSTRAP_TOKEN=dev-setup-token
DATA_DIR=./data
```

Passkeys work on `localhost` in Safari and Chrome. Open
`http://localhost:3000/setup/dev-setup-token` to make yourself admin.

For client work with hot reload, run `npm run dev` and `npm run dev:client` side by side and
use <http://localhost:5173> (it proxies `/api` to :3000). Passkeys are tied to the origin, so set
`ORIGIN=http://localhost:5173` while you do that.

### Testing without Face ID (development only)

`DEV_VIRTUAL_AUTHENTICATOR=1` makes the server hand the browser a software passkey
(`shared/soft-authenticator.js`). It produces real WebAuthn responses, so the normal server
verification runs unchanged; it just stores keys in `localStorage` instead of the Secure Enclave.
The server refuses to start if this flag is set with `NODE_ENV=production`, and never serves the
file otherwise. `node --env-file=.env scripts/dev-family.js` fills a dev server with family members
who joined this way (profiles, photos, ideas).

### Tests

```bash
npm test
```

Covers the draw (exclusions, impossible draws, no self-matches, thousands of random runs),
the passkey flow end to end (bootstrap, invite, join, sign out, sign in, re-issue, revoke) using
the software authenticator, permissions (non-admins, non-members), and that giver-only data
stays private (pairings sealed in the db, anonymous questions, "got it" marks, the circle).
`test/members.test.js` covers browsing other members' tags, who can see a shipping address
(the person, their Santa, admins), wishlist link validation, and that no pairing leaks through
the members endpoints.

## Deploy (Debian box)

```bash
# on the server, in a checkout of this repo
cd app
cp .env.example .env
#   PAIRING_KEY=$(openssl rand -hex 32)          never change after the draw
#   ADMIN_BOOTSTRAP_TOKEN=$(openssl rand -base64 24 | tr '+/' '-_' | tr -d '=')
#   TUNNEL_CREDENTIALS_FILE=/home/ben/.cloudflared/da96336d-22a7-4133-9c89-2e84035d77f5.json
mkdir -p data && sudo chown 1000:1000 data      # the container runs as uid 1000 (node)
docker compose up -d --build
docker compose exec app node server/seed.js     # once
```

- The app listens on `127.0.0.1:3120` only. `cloudflared` (tunnel
  `da96336d-22a7-4133-9c89-2e84035d77f5`) carries `4manss.com` and `www.4manss.com` to
  `http://app:3000`; the app redirects `www` to the apex.
- DNS, once: `cloudflared tunnel route dns <tunnel-id> 4manss.com` and the same for `www.4manss.com`.
- Back up `app/data/` (the db and photos). Keep `PAIRING_KEY` with the backup: without it,
  drawn pairings can't be read.
- Logs: `docker compose logs -f app`. Health: `curl 127.0.0.1:3120/api/health`.

## Bootstrap the admin

Open `https://4manss.com/setup/<ADMIN_BOOTSTRAP_TOKEN>` on your iPhone and tap **Use Face ID**.
It claims the seeded "Ben" (or creates an admin if you didn't seed) and then the link is dead
for good. Lost your phone later? Any admin can make you a fresh invite link from the Workshop.

## How invites work

1. In **Workshop > People**, add someone (or open a seeded person) and make their link.
2. **Share link** opens the iPhone share sheet so you can text it. Links are single use and last
   14 days. Making a fresh one kills the old one.
3. They open it, see their name on a tag, tap **Use Face ID**, and land on their gift tag.
4. Returning: **Sign in with Face ID** on the sign-in page (works with iCloud Keychain passkeys).
5. New phone: make them a fresh link; it adds a passkey alongside the old ones. Old passkeys are
   listed on the person's page and can be removed.
6. If `SMTP_USER`/`SMTP_PASS` are set (Gmail app password), you can also email the link, and the
   sign-in page offers "Email me a sign-in link". Everything works without email.

## The draw and privacy

- Draw per group from the wax seal in the group's page, or set a draw date and time (read in
  `TZ`); a timer runs it.
- Everyone gives once and receives once, never themselves, never someone they're kept apart from.
  One big loop is preferred; if the exclusions make that impossible it falls back to smaller
  loops, and if no fair draw exists it says so plainly.
- Pairings are stored AES-256-GCM sealed with `PAIRING_KEY`. Admin screens show "drawn" and
  how many have unwrapped, never who has whom. **Break the seal** shows the list after you type
  the group's name, and it's written to Activity.
- Everyone in a group can browse every other member's tag (`/group/<id>`). Your own person is
  sealed "You're their Santa" and pinned first, but only once you've unwrapped them. A shipping
  address is only ever sent to the person, their Santa and admins.
- The circle opens for everyone on exchange day, or when you tick "Show everyone the whole circle".

## Notifications

Web Push works for people who have added the app to their Home Screen (iOS 16.4+). They're asked
once, after sign-in, with a reason. VAPID keys come from env or are generated once and kept in
the database. Notices: names drawn, your Santa asked something, your person answered, and
reminders 7 days and 1 day before the exchange.

## Environment

See `.env.example`; every variable is listed there with a note.
