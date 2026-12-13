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
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
PrivateDevices=yes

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

## Day to day

```sh
journalctl -u pillbell-push -f                  # live log: subscribed / updated / snooze / pushed 201 / gone 410 / push failed ...
sudo git -C /opt/pillbell pull && sudo systemctl restart pillbell-push   # update to the latest server code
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
- `push failed ... 429`: too many pushes; the push service is rate limiting.
- `push error abc123 timeout`: the push service did not answer within 15 s.
