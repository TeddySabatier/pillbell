# Pillbell push server

A web app cannot ring on a locked phone: its JavaScript is frozen. The only thing that wakes it is a
**push message**, and push messages come from a server. This folder is that server: about 300 lines of
Node 18+ with no dependencies (only `node:crypto`, `node:https`, `node:http`, `node:fs`, `node:path`).

To install it on the droplet, see [DEPLOY.md](DEPLOY.md).

## The cast

| Who | What it does |
|---|---|
| **The app** (github.io) | Asks permission, subscribes, and sends this server the dose times. |
| **The browser's push service** | Google FCM (Chrome/Android), Apple (Safari/iOS), Mozilla (Firefox), Microsoft (Edge on Windows). The phone's OS keeps one connection open to it at all times, even when locked. |
| **This server** | Knows *when* to push, never *what*: no medication names leave the phone. |
| **The service worker** (`sw.js` on the phone) | Woken by the push, reads the medications from on-device storage (IndexedDB), shows the notification in the app's language, handles its buttons. |

## The flow

```
 phone (app)                       this server                      push service (FCM / Apple)
 ───────────                       ───────────                      ──────────────────────────
 GET /health  ───────────────────▶ { publicKey }
 pushManager.subscribe(publicKey) ─────────────────────────────────▶ new subscription
                     ◀────────────────────────────────────────────── { endpoint: https://fcm…/abc, keys }
 POST /subscribe {id, subscription, tz, slots} ─▶ saved in devices.json

                                   every minute: is it 08:00 in
                                   Europe/Paris for this device?
                                   POST https://fcm…/abc  ─────────▶ 201 Created
                                     Authorization: vapid t=JWT, k=publicKey
                                     TTL: 7200, Urgency: high
                                     (empty body)
 sw.js 'push' event  ◀───────────────────────────────────────────── wakes the phone
   reads meds from IndexedDB,
   shows "Aspirin" / "500 mg · due 08:00"
   [Gulped it] [Snooze 10 min]
 Gulped it: checks the limits, logs the dose on the phone (no request)
 Snooze tapped: POST /snooze {id, at} ─▶ one extra push at `at` (now + 10 min)
```

## The words you will meet

- **Subscription**: what `pushManager.subscribe()` returns. Its `endpoint` is a URL on the push service,
  unique to this browser on this phone. POSTing to it is how you reach the phone. It also has `keys`
  (`p256dh`, `auth`) for encrypting a payload. We send no payload, so we never use them.
- **VAPID** (Voluntary Application Server Identification): a key pair that proves pushes come from *this* server.
  The app gives the public key to `subscribe()`; the push service remembers it and from then on
  only accepts pushes for that subscription when they are signed by the matching private key.
  `vapid-keys.mjs` makes the pair.
- **The JWT**: the signature travels as a JSON Web Token in the `Authorization` header:
  `base64url(header).base64url(claims).base64url(signature)`, with claims `aud` (the push service origin),
  `exp` (at most 24 h; we use 12 h and reuse a token per push service until it has under an hour left) and `sub` (`VAPID_SUBJECT`). It is signed with **ES256**: ECDSA on P-256 with SHA-256.
  See `token()` in [webpush.mjs](webpush.mjs).
- **Empty push**: the Web Push spec says a payload must be encrypted (aes128gcm, keys from `p256dh`/`auth`).
  An empty push skips all of that. The phone already knows the medications, so the push only
  has to say "wake up, it's time". The service worker shows every dose that is due (up to 4); if nothing
  is, it still has to show something (browsers require it), so it shows a silent notification and closes it at once.
- **`TTL`**: how many seconds the push service keeps the message if the phone is off or offline. We
  use 7200 (2 h), the time a dose stays "due" in the app.
- **`Urgency: high`**: asks the push service and the phone to deliver it now, even in battery saving / Doze.
- **404 / 410** from the push service: the subscription is dead (the app was removed, permission revoked,
  browser data cleared). The server deletes that device.
- **CORS**: browsers only let `teddysabatier.github.io` (or whatever `ALLOWED_ORIGINS` lists) read our answers
  because we name it in `Access-Control-Allow-Origin`; a request from any other site's page gets 403. It is a
  browser rule, not a lock: curl sends no `Origin` and is let through. So every endpoint also checks its input,
  and subscription endpoints must be `https://` URLs on a known push service (`fcm.googleapis.com`,
  `updates.push.services.mozilla.com`, `web.push.apple.com`, `*.notify.windows.com`), so nobody can use this
  server to make requests to other machines (SSRF).

## API

| | Body | |
|---|---|---|
| `GET /health` | | `{ ok, publicKey, time }` |
| `POST /subscribe` | `{ id, subscription, tz, slots: [{ t: '08:00', days: [0..6], end?: 'YYYY-MM-DD' }] }` | Creates or replaces the device; answers `{ ok, slots }` (how many slots were kept). Sent again when the dose times or time zone change, or when the app opens a day or more after the last one. |
| `POST /snooze` | `{ id, at }` (ms since 1970, from 5 min ago to 24 h ahead) | One extra push at `at` (at most 20 pending per device). The app's test button uses `at = now`. |
| `POST /unsubscribe` | `{ id }` | Forgets the device. |

`id` is a random 16–64 character string the app makes once (`[A-Za-z0-9_-]`; the app uses 32 hex
characters). `tz` is an IANA time zone (`Europe/Paris`). `days` uses 0 = Sunday, like JavaScript's
`getDay()`. One slot per distinct time/days/end combination, at most 400; malformed slots are dropped.

Only the subscription's `endpoint` is stored (a plain https string on a known push service, no
`user:password@`, at most 1 KB); its `keys` are ignored, since pushes carry no data. `tz` is stored under
its canonical name (`europe/paris` becomes `Europe/Paris`); offsets like `+05:30` are refused. The body
must be a JSON object.

Clean-up, since anyone can register a device: a 404/410 from the push service removes it at once; 5 other
refused pushes in a row remove it; a device with nothing left to push (every slot ended, no snooze) that
hasn't been updated for 7 days is removed (checked hourly, at start, and before answering `full`). A
phone whose pushes keep being accepted is never removed. In front of all this, nginx limits each IP
address to 30 requests a minute (see DEPLOY.md, step 6).

Errors are JSON `{ error }`: 400 for a bad field (`id`, `subscription`, `tz`, `slots`, `at`) or bad JSON,
403 for a foreign `Origin`, 404 `unknown id` on `/snooze` (the app then subscribes again) or an unknown
path, 413 for a body over 64 KB (behind nginx: its own limit, 32 KB), 503 `full` when `MAX_DEVICES` (default 200) devices are already known.

## The scheduler

A timer fires one second after each minute starts. For every device it turns "now" into that device's
local time with `Intl.DateTimeFormat` (so daylight saving time is handled for us). If a slot matches
that time, weekday and end date, it pushes. Snoozes whose time has come are pushed and removed. A device
gets at most one push per tick. The server stores the last minute it handled, so after a restart or a
late timer it catches up on the minutes it missed, up to 10 minutes back. Each push has a 20 s deadline; a 429 answer pauses
that push service for the `Retry-After` it gives (at most an hour).

Daylight saving edge cases: a slot at 02:30 is skipped on the spring-forward night and pushed twice in
autumn. The service worker only shows doses that are really due, one notification per dose, so the second
push at most brings the same unanswered dose back.

## Files

- `server.mjs`: HTTP endpoints, JSON store, scheduler loop
- `webpush.mjs`: VAPID JWT and the POST to the push service
- `schedule.mjs`: local time per time zone, slot cleaning
- `vapid-keys.mjs`: prints a new key pair
- `pillbell-push.env.example`: the settings file to copy to the server

## Settings

Environment variables (see `pillbell-push.env.example`):

| | Default | |
|---|---|---|
| `VAPID_PUBLIC`, `VAPID_PRIVATE` | (required) | from `vapid-keys.mjs` |
| `VAPID_SUBJECT` | (required) | `mailto:` or `https:` contact for the push services |
| `PORT` | `8787` | listens on 127.0.0.1 only |
| `DATA_FILE` | `./data/devices.json` | relative to the working directory |
| `ALLOWED_ORIGINS` | `https://teddysabatier.github.io` | comma-separated |
| `MAX_DEVICES` | `200` | new devices beyond this get 503 |

Without the three VAPID variables the server prints what is missing and exits.

## Run it locally

```sh
node vapid-keys.mjs > local.env           # *.env is git-ignored
echo VAPID_SUBJECT=mailto:you@example.com >> local.env
set -a; . ./local.env; set +a              # bash: load the file into the environment
PORT=8787 node server.mjs                  # data goes to ./data/devices.json (git-ignored)
curl http://127.0.0.1:8787/health
```

To point a local copy of the app at it, add its origin (e.g. `ALLOWED_ORIGINS=http://localhost:8000`) and
set `localStorage['pillbell.api'] = 'http://127.0.0.1:8787'` in the app's console.
