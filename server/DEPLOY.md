# Putting the push server on the droplet

Ubuntu, nginx already serving other sites. None of these steps touch those sites: everything new gets
its own file (`push.coupabois.fr` in nginx, `pillbell-push` in systemd).

```
internet ──HTTPS 443──▶ nginx (push.coupabois.fr, certificate from certbot)
                          └─proxy──▶ node server.mjs on 127.0.0.1:8787 (systemd service, not reachable from outside)
```

Do one step at a time and check its result before moving on.

---

## Step 1: DNS name

Where the DNS for `coupabois.fr` is managed (DigitalOcean > Networking > Domains, or your registrar),
add a record:

| Type | Hostname | Value | TTL |
|---|---|---|---|
| A | `push` | the droplet's IPv4 address | 3600 |

(If the droplet has IPv6 and your other sites use AAAA records, add an AAAA for `push` too.)

Check, from any machine (it can take a few minutes):

```sh
dig +short push.coupabois.fr      # Windows: Resolve-DnsName push.coupabois.fr
```

It should print the droplet's IP.

While you wait, check Node and the port on the droplet:

```sh
node --version             # needs v18 or newer
which node                 # usually /usr/bin/node; the systemd unit needs this path
ss -ltn | grep ':8787 '    # should print nothing (port free); otherwise pick another PORT
```

If there is no Node, or it's older than 18: `sudo apt install nodejs` (Ubuntu 24.04 gives v18), or the NodeSource
packages for a newer one.

## Step 2: get the code with git, make the keys

The repo is public, so the droplet can clone it without credentials. A *sparse* checkout puts only
the `server/` folder on disk, not the app or the screenshots:

```sh
sudo git clone --filter=blob:none --sparse https://github.com/TeddySabatier/pillbell.git /opt/pillbell
sudo git -C /opt/pillbell sparse-checkout set server
ls /opt/pillbell/server            # server.mjs webpush.mjs schedule.mjs vapid-keys.mjs ...
```

(`--filter=blob:none` downloads file contents only for the files you check out; `sparse-checkout set`
says which folders those are.)

The settings file lives outside the repo, so a `git pull` can never overwrite it or commit it:

```sh
sudo cp /opt/pillbell/server/pillbell-push.env.example /etc/pillbell-push.env
sudo chmod 600 /etc/pillbell-push.env          # only root can read it: it will hold the private key
node /opt/pillbell/server/vapid-keys.mjs       # prints VAPID_PUBLIC=... and VAPID_PRIVATE=...
sudo nano /etc/pillbell-push.env               # paste the two lines, set VAPID_SUBJECT=mailto:<your email>
```

The private key now exists only in that file. Don't paste it anywhere else (chat included). The
public key is not secret: the app fetches it from `/health`.

## Step 3: systemd service

systemd starts the server at boot, restarts it if it crashes, and sends its output to the journal.

`sudo nano /etc/systemd/system/pillbell-push.service`:

```ini
[Unit]
Description=Pillbell push server
After=network-online.target
Wants=network-online.target
# give up after 5 crashes in 5 minutes instead of restarting for ever
StartLimitIntervalSec=300
StartLimitBurst=5

[Service]
ExecStart=/usr/bin/node /opt/pillbell/server/server.mjs
WorkingDirectory=/opt/pillbell/server
# Read by systemd (as root) before it starts the process: the file can stay root-only.
EnvironmentFile=/etc/pillbell-push.env
Restart=on-failure
RestartSec=5

# Runs as a throwaway user made up at start, with no access to the rest of the system,
# except its own data folder /var/lib/pillbell-push (StateDirectory creates it).
DynamicUser=yes
StateDirectory=pillbell-push
StateDirectoryMode=0700
UMask=0077
NoNewPrivileges=yes
CapabilityBoundingSet=
AmbientCapabilities=
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
PrivateDevices=yes
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectKernelLogs=yes
ProtectControlGroups=yes
ProtectClock=yes
ProtectHostname=yes
ProtectProc=invisible
RestrictNamespaces=yes
RestrictRealtime=yes
LockPersonality=yes
# TCP for the push services and nginx, AF_UNIX for name resolution
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX
SystemCallArchitectures=native
SystemCallFilter=@system-service
SystemCallErrorNumber=EPERM
# the cloud metadata service: never a push service, so never reachable from here
IPAddressDeny=169.254.169.254
# a leak or a flood can't starve your other services
MemoryMax=256M
TasksMax=64
# do NOT add MemoryDenyWriteExecute=yes: it breaks Node's JIT and the service won't start

[Install]
WantedBy=multi-user.target
```

(Use the path `which node` printed in `ExecStart`. If it is under `/root/.nvm/...`, the service cannot
see it: `ProtectHome=yes` hides `/root`, and a symlink would still point there. Copy the binary out
instead (Node is a single file) and use `ExecStart=/usr/local/bin/node ...`:
`sudo cp "$(which node)" /usr/local/bin/node && /usr/local/bin/node --version`.
That copy stays at this version when nvm upgrades; copy again if you ever want a newer one.) Then:

```sh
sudo systemctl daemon-reload
sudo systemctl enable --now pillbell-push
systemctl status pillbell-push                 # "active (running)"
journalctl -u pillbell-push -n 20              # "pillbell push listening on 127.0.0.1:8787, 0 devices, ..."
curl -s http://127.0.0.1:8787/health           # {"ok":true,"publicKey":"B...","time":"..."}
```

## Step 4: nginx site (HTTP first)

`sudo nano /etc/nginx/sites-available/push.coupabois.fr`:

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name push.coupabois.fr;

    location / {
        proxy_pass http://127.0.0.1:8787;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        client_max_body_size 64k;
    }
}
```

```sh
sudo ln -s /etc/nginx/sites-available/push.coupabois.fr /etc/nginx/sites-enabled/
sudo nginx -t                      # must say "syntax is ok" / "test is successful" before you reload
sudo systemctl reload nginx        # reload, not restart: the other sites keep serving
curl -s http://push.coupabois.fr/health
```

## Step 5: HTTPS with certbot

```sh
sudo certbot --nginx -d push.coupabois.fr
```

certbot gets a certificate for that name only, adds the `listen 443 ssl` lines to *this* file, and (if
you choose so) redirects HTTP to HTTPS. Renewal is already scheduled by the certbot timer your other
sites use. Then:

```sh
curl -s https://push.coupabois.fr/health
# CORS check: the browser's question before a POST. Expect 204 and an Access-Control-Allow-Origin line.
curl -si -X OPTIONS https://push.coupabois.fr/subscribe -H 'Origin: https://teddysabatier.github.io' | grep -iE '^(HTTP|access-control-allow-origin)'
# A foreign site gets 403.
curl -si -X OPTIONS https://push.coupabois.fr/subscribe -H 'Origin: https://example.com' | head -1
```

## Step 6: harden the nginx site

certbot added its HTTPS lines to the file from step 4. Replace that file with this version, which keeps
certbot's lines (check the four marked ones match what certbot wrote; they are the usual Ubuntu ones) and adds:

- a per-IP rate limit, so nobody can flood the server or fill its device list from one address;
- an access log **without IP addresses**, user agents or referers (the default log keeps those 14 days);
- only the four paths and the methods the app uses; everything else gets 404 from nginx itself;
- HTTPS only (HSTS), no nginx version in replies, short timeouts against slow clients.

`sudo nano /etc/nginx/sites-available/push.coupabois.fr`:

```nginx
limit_req_zone $binary_remote_addr zone=pillbell_rl:10m rate=30r/m;
limit_conn_zone $binary_remote_addr zone=pillbell_cn:10m;
log_format pillbell_noip '$time_iso8601 "$request_method $uri" $status $request_time';

server {
    listen 80;
    listen [::]:80;
    server_name push.coupabois.fr;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name push.coupabois.fr;

    ssl_certificate     /etc/letsencrypt/live/push.coupabois.fr/fullchain.pem;    # certbot
    ssl_certificate_key /etc/letsencrypt/live/push.coupabois.fr/privkey.pem;      # certbot
    include /etc/letsencrypt/options-ssl-nginx.conf;                              # certbot
    ssl_dhparam /etc/letsencrypt/ssl-dhparams.pem;                                # certbot

    server_tokens off;
    add_header Strict-Transport-Security "max-age=31536000" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "no-referrer" always;

    access_log /var/log/nginx/pillbell.access.log pillbell_noip;
    error_log  /var/log/nginx/pillbell.error.log error;

    client_max_body_size 32k;
    client_header_timeout 10s;
    client_body_timeout   10s;
    send_timeout          10s;
    keepalive_timeout     30s;
    limit_conn pillbell_cn 10;
    limit_req_status 429;

    location = /health {
        limit_except GET { deny all; }
        limit_req zone=pillbell_rl burst=10 nodelay;
        include /etc/nginx/snippets/pillbell-proxy.conf;
    }
    location ~ ^/(subscribe|snooze|unsubscribe)$ {
        limit_except POST OPTIONS { deny all; }
        limit_req zone=pillbell_rl burst=20 nodelay;
        include /etc/nginx/snippets/pillbell-proxy.conf;
    }
    location / { return 404; }
}
```

`sudo nano /etc/nginx/snippets/pillbell-proxy.conf`:

```nginx
proxy_pass http://127.0.0.1:8787;
proxy_http_version 1.1;
proxy_set_header Connection "";
proxy_set_header Host $host;
proxy_set_header X-Forwarded-For "";   # the server never needs the client's IP address
proxy_connect_timeout 5s;
proxy_send_timeout    15s;
proxy_read_timeout    15s;
```

If your other sites already use `http2 on;` (nginx 1.25.1 or newer), write `listen 443 ssl;` plus
`http2 on;` instead, like them. Then:

```sh
sudo nginx -t && sudo systemctl reload nginx
curl -s https://push.coupabois.fr/health; echo                     # still {"ok":true,...}
curl -si https://push.coupabois.fr/anything | head -1              # 404 from nginx
sudo tail -3 /var/log/nginx/pillbell.access.log                    # no IP addresses in there
```

**Check who answers unknown names.** nginx sends requests for names no site claims (or for the bare IP) to
the default site, and if none of your sites says `default_server`, that is the first file loaded, which
could now be this one. Run `sudo nginx -T | grep -n default_server`. If another site has it, nothing to do.
If nothing has it, add `/etc/nginx/sites-available/000-catchall`, link it into `sites-enabled` and reload:

```nginx
server {
    listen 80 default_server;  listen [::]:80 default_server;
    listen 443 ssl default_server;  listen [::]:443 ssl default_server;
    ssl_reject_handshake on;
    server_name _;
    return 444;
}
```

## If it doesn't answer

Work from the inside out; each line skips one more piece:

```sh
curl -s http://127.0.0.1:8787/health; echo                              # the Node service alone
curl -s -H 'Host: push.coupabois.fr' http://127.0.0.1/health; echo     # nginx, without DNS
curl -s https://push.coupabois.fr/health; echo                         # everything, from outside
```

- **An HTML "404 Not Found" page from nginx**: nginx did not pick our `server {}` block. It chooses the
  block whose `server_name` matches the request's `Host`, and falls back to the default site otherwise. Check
  that you ran `sudo systemctl reload nginx` (`nginx -t` only checks, it does not load), that
  the link exists in `/etc/nginx/sites-enabled/`, and that `nginx.conf` includes that folder
  (`grep -n include /etc/nginx/nginx.conf`). `sudo nginx -T | grep server_name` lists every
  name nginx knows.
- **502 Bad Gateway**: nginx found our block but nothing answers on 127.0.0.1:8787. Check
  `systemctl status pillbell-push` and `journalctl -u pillbell-push -n 50`.
- **JSON `{"error":"not found"}`**: that's our server answering a wrong path. Good news: everything up to it works.
- `conflicting server name "..." ignored` warnings from `nginx -t` about *other* names come from your other
  sites declaring the same name twice: harmless here, nothing to do with this service.

## Updating the server code

Read what changed before running it: whoever controls the GitHub repo controls what runs on your droplet.

```sh
sudo git -C /opt/pillbell fetch
git -C /opt/pillbell log --stat HEAD..origin/main -- server      # which commits, which files
git -C /opt/pillbell diff HEAD origin/main -- server | less       # the code itself
sudo git -C /opt/pillbell merge --ff-only origin/main
sudo systemctl restart pillbell-push
journalctl -u pillbell-push -n 5                                  # "pillbell push listening ..."
curl -s https://push.coupabois.fr/health; echo
```

### The December 2026 security update

Three reviews of the server found ways to crash it or fill its memory with crafted requests, and a few
smaller gaps. The fixed code is in the repo; on the droplet:

1. **Update the code** as above. Your devices file is kept; on start the server drops the old stored keys
   and removes dead entries (`purged N` in the log). Phones keep working: no need to turn notifications off and on.
2. **Replace the systemd unit** with the one in step 3 (keep your own `ExecStart` path, e.g.
   `/usr/local/bin/node`), then `sudo systemctl daemon-reload && sudo systemctl restart pillbell-push`.
   `systemd-analyze security pillbell-push` should now score about 2 (lower is safer).
3. **Replace the nginx site** with step 6, and do its default-site check.
4. **Optional: a Node that gets security fixes.** The nvm copy in `/usr/local/bin/node` never updates. The
   NodeSource packages do, through `apt upgrade` / unattended-upgrades:
   `curl -fsSL https://deb.nodesource.com/setup_22.x -o /tmp/ns.sh`, read it, `sudo bash /tmp/ns.sh`,
   `sudo apt install nodejs`, then use `ExecStart=/usr/bin/node ...` in the unit.

What changed in the code:

- Only plain JSON objects are accepted, every field is type-checked, and only the push endpoint is
  stored (pushes carry no data, so the subscription's keys are never needed). A deeply nested value can no
  longer crash a save; a failed save is logged instead of stopping the service.
- Time zones are reduced to their canonical name before anything is cached ("europe/PARIS" becomes
  "Europe/Paris"), so the cache can't grow past the ~430 real zones.
- Junk doesn't stay: 5 refused pushes in a row remove a device, and a device with nothing left to push
  that hasn't been updated in 7 days is removed (checked hourly, and before refusing a new device as "full").
  A phone whose doses keep arriving is never removed.
- Lookups can't be fooled by built-in names like `__defineGetter__`.
- The data file is flushed to disk before it replaces the old one; an unreadable file is set aside and
  the server starts empty instead of crash-looping (phones send their times again within a day).
- A stream of requests can't postpone writes any more.
- Each push has a 20 s deadline and an oversized answer is cut off, so one slow push service can't hold
  the others; a 429 pauses that push service for the time it asks; a late 410 no longer deletes a device
  that just re-subscribed; one broken record no longer stops everyone's pushes.
- At start, the server refuses a private key that doesn't match the public one, and a `VAPID_SUBJECT`
  that isn't `mailto:` or `https:`.
- The app only talks to `https://push.coupabois.fr` (other GitHub Pages sites of the account share its
  storage and could otherwise point it elsewhere).

## Day to day

```sh
journalctl -u pillbell-push -f                  # live log: subscribed / updated / snooze / pushed 201 / gone 410 / push failed ...
sudo cat /var/lib/pillbell-push/devices.json    # what the server knows (no medication names in there)
```

What the log lines mean:

- `subscribed abc123 Europe/Paris 3 slots fcm.googleapis.com`: a new device (`updated ...` when it sends its
  times again, `unsubscribed abc123` when it turns notifications off).
- `snooze abc123 2026-...`: one extra push asked for (a Snooze tap, or *Send a test*).
- `pushed abc123 201`: the push service accepted the push.
- `gone abc123 410`: that browser dropped the subscription; the device was forgotten.
- `push failed abc123 403`: the keys don't match the subscription (were the keys regenerated? the app then
  says notifications stopped; turning them off and on in Settings subscribes again with the new key).
- `push failed ... 429 pausing <host> for 120s`: the push service is rate limiting; pushes to it wait
  that long (`push skipped ...` meanwhile).
- `removed abc123 5 refused pushes in a row`, `purged 3`: junk or dead devices cleaned up.
- `push error abc123 timeout` / `deadline`: the push service went quiet for 15 s / took over 20 s in all.
- `bad device abc123 ...`, `save error ...`: something is wrong with one record or with the disk; the
  service keeps running. `DATA FILE UNREADABLE ...` at start: the file was set aside, see the path in the line.
