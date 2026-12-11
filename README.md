# Salva Project

claude code --dangerously-skip-permissions
Project with a Spring Boot backend (API + H2 + Liquibase) and a React frontend that is also the PWA.

## Structure

- backend: REST API, embedded H2 database, Liquibase migrations
- frontend: React + Vite application, now also the single PWA source
- agreement-generator: fills the "Termo de autorização" PDF (Termos page) and runs the Telegram bot.
  It starts with the rest of the stack, has no port of its own (only the backend talks to it), and reads
  the bot token from `agreement-generator/.env` (copy `.env.example`; without it the bot stays off but PDFs work).
  Don't also run its standalone `agreement-generator/docker-compose.yml`: two copies of the bot conflict on Telegram.
- frontend/pwa: legacy static PWA kept only as reference during migration

## Run on the office laptop (available to everyone on the Wi-Fi)

Double-click **`start-salva.bat`**. It:

1. starts Docker Desktop if needed,
2. checks `.env` (creates one with a new secret if missing),
3. finds the laptop's Wi-Fi IP and makes sure the HTTPS certificate covers it (mkcert if installed, otherwise self-signed),
4. opens ports 5443/5500 in the Windows firewall for private networks (asks for admin once),
5. starts the containers, waits until the app answers, and prints the address to share, e.g. `https://192.168.1.32:5443`.

Login links in emails use that address too. `stop-salva.bat` stops the app (data is kept).

Options (`start-salva.bat <option>`):

| Option | What it does |
|---|---|
| `-NoBuild` | Start without rebuilding (faster, used by autostart) |
| `-InstallAutostart` | Start Salva whenever this Windows user logs in |
| `-ImportBackup backups\salva-backup-....zip` | Load a backup into the database first (when moving to a new computer) |
| `-SkipFirewall` | Don't touch the firewall |

### First-time setup on a new laptop

1. Install Docker Desktop and Git, open Docker once; in its settings enable **Start Docker Desktop when you sign in**.
2. Optional but recommended: `winget install FiloSottile.mkcert` (trusted certificate, no browser warnings).
3. Clone the repository, then copy from the old computer: the `.env` file, `agreement-generator/.env` (Telegram bot) and the newest file in `backups/`.
4. Run `start-salva.bat -ImportBackup backups\<newest backup>.zip -InstallAutostart`.
5. In Windows: set the Wi-Fi network to **Private**, and set the laptop to never sleep while plugged in.
6. Ask for a fixed IP for the laptop on the router (DHCP reservation), so the address never changes.
7. On each phone, install the mkcert root certificate once (see below), or accept the warning if self-signed.

The containers restart by themselves after a reboot once Docker Desktop is running.

## Start full stack

In the project root:

```bash
docker compose up --build
```

Application URLs:

```text
http://localhost:5500
https://localhost:5443
http://localhost:8080/actuator/health
```

Notes:

- `http://localhost:5500` redirects to the HTTPS frontend on port `5443`
- the frontend proxies `/api/*` to the backend container, so the browser talks to the API through the same HTTPS origin

H2 remains embedded in the backend container and is persisted with the `h2-data` Docker volume.

## Start frontend in development mode

Before changing screens, read [frontend/UI.md](frontend/UI.md): the shared components and rules every page follows.

In the frontend directory:

```bash
npm install
npm run dev
```

Local access:

```text
http://localhost:5500
https://localhost:5443
```

The React app is also the PWA now. Using an iframe for the PWA was intentionally avoided, because it would keep two app shells, complicate install/offline behavior, and still duplicate responsibility across code paths.

## HTTPS for PWA installability

To get the app to behave like an installable PWA on a phone, use HTTPS with a locally trusted certificate.

1. Install `mkcert` on Windows.

```powershell
winget install FiloSottile.mkcert
```

2. Open a new PowerShell window and install the local CA:

```powershell
mkcert -install
```

3. Generate certificates for your machine IP and localhost from the project root. Example for Wi-Fi IP `192.168.1.100`:

```powershell
mkdir certs -Force
Set-Location certs
mkcert 192.168.1.100 localhost 127.0.0.1
Rename-Item (Get-ChildItem "*.pem" | Where-Object { $_.Name -notmatch "key" }).Name "cert.pem"
Rename-Item (Get-ChildItem "*-key.pem").Name "key.pem"
Set-Location ..
```

4. Start the stack again:

```bash
docker compose up --build
```

The frontend container mounts `./certs` and serves HTTPS from those files.

## Access from phone on the same network

1. Find the Wi-Fi IPv4 on Windows (example: `192.168.1.100`):

```powershell
ipconfig
```

2. Make sure the stack is running and the `certs/` folder contains `cert.pem` and `key.pem`.

3. Allow firewall rules on Windows (PowerShell as Administrator):

```powershell
New-NetFirewallRule -DisplayName "salva-backend-8080" -Direction Inbound -Protocol TCP -LocalPort 8080 -Action Allow -Profile Private
New-NetFirewallRule -DisplayName "salva-frontend-5500" -Direction Inbound -Protocol TCP -LocalPort 5500 -Action Allow -Profile Private
New-NetFirewallRule -DisplayName "salva-frontend-5443" -Direction Inbound -Protocol TCP -LocalPort 5443 -Action Allow -Profile Private
```

4. Install the mkcert root certificate on the phone.

Windows can show the CA folder with:

```powershell
mkcert -CAROOT
```

Copy `rootCA.pem` from that folder to the phone and install it as a trusted certificate.

For iPhone, also enable trust in `Settings > General > About > Certificate Trust Settings`.

5. Test on your phone:

```text
http://192.168.1.23:8080/actuator/health
http://192.168.1.23:5500
https://192.168.1.23:5443
```

Expected behavior:

- `http://<ip>:5500` redirects to `https://<ip>:5443`
- `https://<ip>:5443` serves the React app and uses the proxied HTTPS API path

If the phone still cannot open the app, the usual causes are:

- Windows firewall blocking `5443`
- phone and PC are on different networks or guest isolation is enabled
- the mkcert root CA was installed but not fully trusted on the phone

## Notas fiscais and Notificações

On the 1st of each month (checked every morning at 07:00 and at startup, so a PC that was off catches up) the backend
prepares the previous month: for every team member paid in that month's transports (by service date) it creates a
nota fiscal to collect and an e-mail asking for it. **Nothing is sent automatically**: the e-mails wait on the
**Notificações** page until an admin reviews, edits if needed and clicks **Aprovar e enviar**. A month can also be
prepared by hand on **Notas fiscais** → **Preparar mês**. The received PDF/XML are attached on the Notas fiscais page.

E-mails go out through the same Gmail account as the login codes (`SPRING_MAIL_USERNAME` / `SPRING_MAIL_PASSWORD` in
`.env`); replies come back to that inbox. Optional: `COMPANY_CNPJ` in `.env` is quoted in the e-mail.

## Backups

The backend backs up the H2 database automatically:

- every night at 03:00 (America/Sao_Paulo), and
- at startup, whenever the newest backup is older than 20 hours (covers the PC being off at night).

Backups are written to `./backups/` on the host (gitignored: they contain client personal data). The newest 14 are kept. Admins can also see the backup history and click **Fazer backup agora** on the Admin page.

For an off-site copy, sync the `backups/` folder with Google Drive or OneDrive.

Settings (env vars on the backend service): `BACKUP_KEEP` (default 14), `BACKUP_CRON` (default `0 0 3 * * *`).

### Restore a backup

Each backup is a zip containing `backend-db.mv.db`. To restore one (PowerShell, from the project root):

```powershell
# 1. stop the backend so the database file is not in use
docker compose stop backend

# 2. keep a copy of the current database, then unzip the backup over it
docker run --rm -v salva-project_h2-data:/data -v "${PWD}/backups:/backups" alpine sh -c "cp /data/backend-db.mv.db /data/backend-db.mv.db.before-restore && unzip -o /backups/salva-backup-YYYY-MM-DD_HH-mm-ss.zip -d /data"

# 3. start the backend again
docker compose start backend
```

Replace the file name with the backup you want. If the restore looks wrong, repeat step 2 copying `backend-db.mv.db.before-restore` back to `backend-db.mv.db`.
