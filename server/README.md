# Pillbell push server

A web app cannot ring on a locked phone: its JavaScript is frozen. The only thing that wakes it is a
**push message**, and push messages come from a server. This folder is that server: about 250 lines of
Node with no dependencies (only `node:crypto`, `node:https`, `node:http`, `node:fs`).

To install it on the droplet, see [DEPLOY.md](DEPLOY.md).

## The cast

| Who | What it does |
|---|---|
| **The app** (github.io) | Asks permission, subscribes, and sends this server the dose times. |
| **The browser's push service** | Google FCM (Chrome/Android), Apple (Safari/iOS), Mozilla (Firefox). The phone's OS keeps one connection open to it at all times, even when locked. |
| **This server** | Knows *when* to push, never *what*: no medication names leave the phone. |
| **The service worker** (`sw.js` on the phone) | Woken by the push, reads the medications from on-device storage, shows the notification, handles its buttons. |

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
   shows "Aspirin · 500 mg"
   [Gulped it] [Snooze]
 Snooze tapped: POST /snooze {id, at} ─▶ one extra push at `at`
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
  `exp` (at most 24 h) and `sub` (a contact address). It is signed with **ES256**: ECDSA on P-256 with SHA-256.
  See `token()` in [webpush.mjs](webpush.mjs).
- **Empty push**: the Web Push spec says a payload must be encrypted (aes128gcm, keys from `p256dh`/`auth`).
  An empty push skips all of that. The phone already knows the medications, so the push only
  has to say "wake up, it's time".
- **`TTL`**: how many seconds the push service keeps the message if the phone is off or offline. We
  use 7200 (2 h), the time a dose stays "due" in the app.
- **`Urgency: high`**: asks the push service and the phone to deliver it now, even in battery saving / Doze.
- **404 / 410** from the push service: the subscription is dead (the app was removed, permission revoked,
  browser data cleared). The server deletes that device.
- **CORS**: browsers only let `teddysabatier.github.io` read our answers because we name it in
  `Access-Control-Allow-Origin`. It is a browser rule, not a lock: curl ignores it. So every endpoint also
  checks its input, and endpoints are restricted to known push services, so nobody can use this server
  to make requests to other machines (SSRF).

## API

| | Body | |
|---|---|---|
| `GET /health` | | `{ ok, publicKey, time }` |
| `POST /subscribe` | `{ id, subscription, tz, slots: [{ t: '08:00', days: [0..6], end?: 'YYYY-MM-DD' }] }` | Creates or replaces the device. Sent again whenever the schedule changes. |
| `POST /snooze` | `{ id, at }` (ms since 1970, within 24 h) | One extra push at `at`. The app's test button uses `at = now`. |
| `POST /unsubscribe` | `{ id }` | Forgets the device. |

`id` is a random 16–64 character string the app makes once (`[A-Za-z0-9_-]`). `days` uses 0 = Sunday,
like JavaScript's `getDay()`.

## The scheduler

A timer fires one second after each minute starts. For every device it turns "now" into that device's
local time with `Intl.DateTimeFormat` (so daylight saving time is handled for us). If a slot matches
that time, weekday and end date, it pushes. Snoozes whose time has come are pushed and removed. A device
gets at most one push per tick. The server stores the last minute it handled, so after a restart or a
late timer it catches up on the minutes it missed, up to 10 minutes back.

Daylight saving edge cases: a slot at 02:30 is skipped on the spring-forward night and pushed twice in
autumn. The service worker only shows doses that are really due, so the second push shows nothing new.

## Files

- `server.mjs`: HTTP endpoints, JSON store, scheduler loop
- `webpush.mjs`: VAPID JWT and the POST to the push service
- `schedule.mjs`: local time per time zone, slot cleaning
- `vapid-keys.mjs`: prints a new key pair
- `pillbell-push.env.example`: the settings file to copy to the server

## Run it locally

```sh
node vapid-keys.mjs > local.env           # *.env is git-ignored
echo VAPID_SUBJECT=mailto:you@example.com >> local.env
set -a; . ./local.env; set +a              # bash: load the file into the environment
PORT=8787 node server.mjs
curl http://127.0.0.1:8787/health
```
