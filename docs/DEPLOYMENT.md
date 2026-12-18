# Deployment guide

How to run the platform on a single Linux server (Ubuntu 22.04/24.04) with HTTPS. The commands assume a server called `vending.example.com`; replace it with yours.

```
Internet ──HTTPS──► Nginx (TLS, port 443) ──HTTP──► Node.js app (127.0.0.1:3000) ──► MySQL 8 (local)
```

## 1. Install the software

```bash
sudo apt update
sudo apt install -y mysql-server nginx git
# Node.js 24 (NodeSource)
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt install -y nodejs
```

## 2. Database: a dedicated user, not root

The app should never connect as MySQL `root`. Create a user that can only use its own database:

```sql
sudo mysql
CREATE DATABASE vending_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'vending_app'@'localhost' IDENTIFIED BY 'a-long-random-password';
GRANT SELECT, INSERT, UPDATE, DELETE ON vending_db.* TO 'vending_app'@'localhost';
FLUSH PRIVILEGES;
```

`npm run db:reset` drops and creates tables, so it needs more rights. Run it once, for the first set-up only, with an admin account (for example `DB_USER=root` set just for that command). Never run it again on production data.

## 3. Get the code and configure it

```bash
sudo useradd --system --create-home --shell /usr/sbin/nologin vending
sudo -u vending git clone https://github.com/kyathi-sravanam/smart-vending-machine.git /home/vending/app
cd /home/vending/app
sudo -u vending npm ci --omit=dev
sudo -u vending cp .env.example .env
sudo -u vending nano .env
```

Production `.env`:

```ini
PORT=3000
DB_HOST=localhost
DB_PORT=3306
DB_USER=vending_app
DB_PASSWORD=a-long-random-password
DB_NAME=vending_db
JWT_SECRET=<output of: node -e "console.log(require('crypto').randomBytes(48).toString('hex'))">
JWT_EXPIRES_IN=8h
NODE_ENV=production
TRUST_PROXY=true
```

- Run `chmod 600 .env` so that only the app user can read the secrets.
- The app checks these settings at start-up and refuses to run if one is missing or too weak.
- The demo users in `seed.sql` have publicly known passwords. Change them, or remove them and create real accounts, before going live.

## 4. Run as a service (systemd)

`/etc/systemd/system/vending.service`:

```ini
[Unit]
Description=Smart Vending Platform
After=network.target mysql.service

[Service]
User=vending
WorkingDirectory=/home/vending/app
ExecStart=/usr/bin/node server.js
Restart=on-failure
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now vending
sudo systemctl status vending
journalctl -u vending -f        # live logs (one JSON line per API request)
```

On `systemctl stop` or `restart`, the app shuts down gracefully: running requests finish before database connections close.

## 5. Nginx and HTTPS

`/etc/nginx/sites-available/vending`:

```nginx
server {
    listen 80;
    server_name vending.example.com;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/vending /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d vending.example.com    # free TLS certificate, renews automatically
```

`TRUST_PROXY=true` makes the app read the client IP from Nginx's `X-Forwarded-For` header, which the login rate limiter needs. Only set it when Nginx is actually in front of the app.

Firewall: allow only SSH and HTTPS. Port 3000 and MySQL (3306) must not be reachable from the internet.

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
```

## 6. Backups

Daily database dump, keeping 14 days (`crontab -e` as root):

```cron
30 3 * * * mysqldump --single-transaction vending_db | gzip > /var/backups/vending_$(date +\%F).sql.gz && find /var/backups -name 'vending_*.sql.gz' -mtime +14 -delete
```

Test a restore regularly. A backup that has never been restored is not a backup.

## 7. Updating

```bash
cd /home/vending/app
sudo -u vending git pull
sudo -u vending npm ci --omit=dev
sudo systemctl restart vending
```

Schema changes are currently applied by editing `schema.sql`. Before the first real production use, switch to numbered migration files (e.g. `database/migrations/002_add_column.sql`) applied in order, so that existing data is kept.

## Operational notes

- **Time zone.** The app sets every MySQL session to Japan time (`+09:00`), so the server's own time zone does not matter.
- **One instance.** The login rate limiter and the price-change job keep state in the process. Running several app instances would need a shared store (e.g. Redis) for the limiter, and a lock so that only one instance runs the job.
- **Health check.** `GET /api/health` returns 200 when the app and the database are up. Point an uptime monitor at it.
- **Errors.** A 500 response contains a `request_id`. Search for it in `journalctl -u vending` to find the full error.
