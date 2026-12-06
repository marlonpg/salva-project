<#
.SYNOPSIS
  Starts Salva on this computer and makes it reachable by everyone on the same Wi-Fi.

.DESCRIPTION
  1. Starts Docker Desktop if it is not running.
  2. Checks the .env file (creates one with a fresh secret if it is missing).
  3. Finds this computer's network IP and makes sure the HTTPS certificate covers it
     (regenerated with mkcert when available, otherwise a self-signed one).
  4. Opens the Windows firewall for the app ports (asks for admin once).
  5. Starts the containers and waits until the app answers.
  6. Prints the address to open on phones and other computers.

  Run it with the start-salva.bat file next to it (double-click), or from PowerShell.

.PARAMETER NoBuild
  Start the existing images without rebuilding (faster; use after a reboot).

.PARAMETER Stop
  Stop the app (data is kept).

.PARAMETER ImportBackup
  Load a database backup (.zip from the backups folder, or a .tar.gz snapshot) before starting.
  Use it once when moving the app to a new computer. The current database is kept as a copy.

.PARAMETER InstallAutostart
  Also start Salva automatically when this Windows user logs in.

.PARAMETER SkipFirewall
  Do not touch the Windows firewall.
#>
[CmdletBinding()]
param(
  [switch]$NoBuild,
  [switch]$Stop,
  [string]$ImportBackup,
  [switch]$InstallAutostart,
  [switch]$SkipFirewall
)

# Continue, not Stop: Windows PowerShell treats any text a program writes to stderr (docker, mkcert)
# as an error under Stop. Every step checks exit codes / results itself instead.
$ErrorActionPreference = "Continue"
$Root = $PSScriptRoot
Set-Location $Root

$HttpsPort = 5443
$HttpPort = 5500
$VolumeName = "salva-project_h2-data"
$FirewallRuleName = "Salva (ports $HttpsPort, $HttpPort)"

function Step($text) { Write-Host ""; Write-Host "==> $text" -ForegroundColor Cyan }
function Ok($text) { Write-Host "    $text" -ForegroundColor Green }
function Warn($text) { Write-Host "    $text" -ForegroundColor Yellow }
function Fail($text) {
  Write-Host ""
  Write-Host "ERROR: $text" -ForegroundColor Red
  Write-Host ""
  if (-not $env:SALVA_NO_PAUSE) { Read-Host "Press Enter to close" | Out-Null }
  exit 1
}

# Runs docker and returns its exit code; output goes to the console unless -Quiet.
function Invoke-Docker {
  param([string[]]$DockerArgs, [switch]$Quiet)
  $previous = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    # Out-Host keeps docker's output out of this function's return value
    if ($Quiet) { & docker @DockerArgs *> $null } else { & docker @DockerArgs | Out-Host }
    return $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $previous
  }
}

function Test-DockerReady { (Invoke-Docker -DockerArgs @("info") -Quiet) -eq 0 }

# ---------------------------------------------------------------- Docker
Step "Checking Docker"
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  Fail ("Docker is not installed. Install Docker Desktop (https://www.docker.com/products/docker-desktop/ " +
    "or 'winget install Docker.DockerDesktop'), open it once to finish the setup, then run this again.")
}
if (-not (Test-DockerReady)) {
  $desktop = Join-Path $env:ProgramFiles "Docker\Docker\Docker Desktop.exe"
  if (-not (Test-Path $desktop)) { Fail "Docker is installed but not running, and Docker Desktop was not found. Start Docker manually." }
  Warn "Docker is not running: starting Docker Desktop (this can take a minute)..."
  Start-Process $desktop
  $deadline = (Get-Date).AddMinutes(4)
  while (-not (Test-DockerReady)) {
    if ((Get-Date) -gt $deadline) { Fail "Docker did not start within 4 minutes. Open Docker Desktop and check for errors." }
    Start-Sleep -Seconds 3
  }
}
Ok "Docker is running."

# ---------------------------------------------------------------- Stop
if ($Stop) {
  Step "Stopping Salva"
  Invoke-Docker -DockerArgs @("compose", "stop") | Out-Null
  Ok "Stopped. The data is kept; run start-salva again to start it."
  exit 0
}

# ---------------------------------------------------------------- .env
Step "Checking settings (.env)"
$envFile = Join-Path $Root ".env"
if (-not (Test-Path $envFile)) {
  $bytes = New-Object byte[] 48
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  $secret = [Convert]::ToBase64String($bytes)
  @(
    "# Salva settings - keep this file private (it is not committed to git)",
    "APP_JWT_SECRET=$secret",
    "# Gmail account + app password used to send login links",
    "SPRING_MAIL_USERNAME=",
    "SPRING_MAIL_PASSWORD="
  ) | Set-Content -Path $envFile -Encoding ASCII
  Warn "No .env found: created one with a new secret."
  Warn "Email is NOT configured, so login links cannot be sent. Copy the .env from the old computer,"
  Warn "or fill SPRING_MAIL_USERNAME / SPRING_MAIL_PASSWORD in $envFile and run this again."
} else {
  $envText = Get-Content $envFile -Raw
  if ($envText -notmatch "(?m)^APP_JWT_SECRET=\S+") { Fail "APP_JWT_SECRET is missing in .env." }
  if ($envText -notmatch "(?m)^SPRING_MAIL_PASSWORD=\S+") {
    Warn "SPRING_MAIL_PASSWORD is empty in .env: login links by email will not work."
  } else {
    Ok ".env is complete."
  }
}

# ---------------------------------------------------------------- Network IP
Step "Finding this computer's network address"
$config = Get-NetIPConfiguration |
  Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq "Up" } |
  Sort-Object { $_.IPv4DefaultGateway.RouteMetric + $_.NetAdapter.InterfaceMetric } |
  Select-Object -First 1
if (-not $config) { Fail "This computer is not connected to a network. Connect to the Wi-Fi and run this again." }
$ip = @($config.IPv4Address)[0].IPAddress
Ok "Address: $ip (on '$($config.InterfaceAlias)')"

$profileInfo = Get-NetConnectionProfile -InterfaceIndex $config.InterfaceIndex -ErrorAction SilentlyContinue
if ($profileInfo -and $profileInfo.NetworkCategory -eq "Public") {
  Warn "Windows treats this network as PUBLIC, which blocks other devices from reaching the app."
  Warn "Fix (PowerShell as administrator):"
  Warn "  Set-NetConnectionProfile -InterfaceIndex $($config.InterfaceIndex) -NetworkCategory Private"
}

# ---------------------------------------------------------------- HTTPS certificate
Step "Checking the HTTPS certificate"
$certDir = Join-Path $Root "certs"
$certFile = Join-Path $certDir "cert.pem"
$keyFile = Join-Path $certDir "key.pem"
New-Item -ItemType Directory -Force -Path $certDir | Out-Null

function Test-CertCoversIp {
  if (-not ((Test-Path $certFile) -and (Test-Path $keyFile))) { return $false }
  try {
    $cert = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2 -ArgumentList $certFile
    if ($cert.NotAfter -lt (Get-Date).AddDays(14)) { return $false }
    $san = $cert.Extensions | Where-Object { $_.Oid.Value -eq "2.5.29.17" } | Select-Object -First 1
    if (-not $san) { return $false }
    return ($san.Format($false) -match "(^|[\s,=:])$([regex]::Escape($ip))($|[\s,])")
  } catch {
    return $false
  }
}

$certChanged = $false
if (Test-CertCoversIp) {
  Ok "Certificate is valid for $ip."
} else {
  Warn "Certificate missing, expiring, or not valid for ${ip}: creating a new one."
  $stamp = Get-Date -Format "yyyyMMdd-HHmmss"
  foreach ($f in @($certFile, $keyFile)) {
    if (Test-Path $f) { Move-Item $f "$f.$stamp.bak" -Force }
  }
  $names = @($ip, "localhost", "127.0.0.1", $env:COMPUTERNAME.ToLower())
  if (Get-Command mkcert -ErrorAction SilentlyContinue) {
    & mkcert -install 2>&1 | Out-Null
    & mkcert -cert-file $certFile -key-file $keyFile @names 2>&1 | Out-Null
    if ($LASTEXITCODE -ne 0) { Fail "mkcert could not create the certificate." }
    Ok "Created a trusted certificate with mkcert."
    Warn "Phones must trust the mkcert root once: copy rootCA.pem from '$(& mkcert -CAROOT 2>$null)' to the phone and install it."
  } else {
    $san = "subjectAltName=IP:$ip,DNS:localhost,IP:127.0.0.1,DNS:$($env:COMPUTERNAME.ToLower())"
    $code = Invoke-Docker -DockerArgs @("run", "--rm", "-v", "${certDir}:/certs", "alpine/openssl",
      "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "825", "-subj", "/CN=Salva",
      "-addext", $san, "-keyout", "/certs/key.pem", "-out", "/certs/cert.pem") -Quiet
    if ($code -ne 0 -or -not (Test-Path $certFile)) { Fail "Could not create a certificate." }
    Ok "Created a self-signed certificate."
    Warn "Browsers will show a security warning the first time ('Advanced' > 'Continue')."
    Warn "For no warnings, install mkcert ('winget install FiloSottile.mkcert') and run this again."
  }
  $certChanged = $true
}

# ---------------------------------------------------------------- Firewall
if (-not $SkipFirewall) {
  Step "Checking the Windows firewall"
  if (Get-NetFirewallRule -DisplayName $FirewallRuleName -ErrorAction SilentlyContinue) {
    Ok "Ports $HttpsPort and $HttpPort are open on private networks."
  } else {
    Warn "Opening ports $HttpsPort and $HttpPort for private networks (Windows will ask for permission)..."
    $ruleCommand = "New-NetFirewallRule -DisplayName '$FirewallRuleName' -Direction Inbound -Protocol TCP " +
      "-LocalPort $HttpsPort,$HttpPort -Action Allow -Profile Private,Domain | Out-Null"
    try {
      $isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
        [Security.Principal.WindowsBuiltInRole]::Administrator)
      if ($isAdmin) {
        Invoke-Expression $ruleCommand
      } else {
        Start-Process powershell -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList "-NoProfile", "-Command", $ruleCommand -ErrorAction Stop
      }
    } catch {
      Warn "Firewall was not changed (permission refused). Other devices may not reach the app."
    }
    if (Get-NetFirewallRule -DisplayName $FirewallRuleName -ErrorAction SilentlyContinue) { Ok "Firewall rule added." }
  }
}

# ---------------------------------------------------------------- Import a backup
if ($ImportBackup) {
  Step "Importing database backup"
  $source = Resolve-Path $ImportBackup -ErrorAction SilentlyContinue
  if (-not $source) { Fail "Backup file not found: $ImportBackup" }
  $source = $source.Path
  $answer = Read-Host "    This REPLACES the current database with '$([IO.Path]::GetFileName($source))'. Type YES to continue"
  if ($answer -ne "YES") { Fail "Import cancelled." }

  Invoke-Docker -DockerArgs @("compose", "stop", "backend") -Quiet | Out-Null
  Invoke-Docker -DockerArgs @("volume", "create", $VolumeName) -Quiet | Out-Null
  $dir = Split-Path $source
  $file = Split-Path $source -Leaf
  if ($file -like "*.zip") {
    $extract = "unzip -o /import/$file -d /data"
  } elseif ($file -like "*.tar.gz" -or $file -like "*.tgz") {
    $extract = "tar -xzf /import/$file -C /data"
  } else {
    Fail "Unsupported backup type: use a .zip from the backups folder or a .tar.gz snapshot."
  }
  # keep whatever was there before, then unpack the backup over it
  $script = "if [ -f /data/backend-db.mv.db ]; then cp /data/backend-db.mv.db /data/backend-db.mv.db.before-import-$(Get-Date -Format yyyyMMddHHmmss); fi && $extract && ls -la /data"
  $code = Invoke-Docker -DockerArgs @("run", "--rm", "-v", "${VolumeName}:/data", "-v", "${dir}:/import:ro", "alpine", "sh", "-c", $script)
  if ($code -ne 0) { Fail "Import failed. The previous database file was left untouched." }
  Ok "Backup imported."
}

# ---------------------------------------------------------------- Start
Step "Starting Salva"
$env:APP_FRONTEND_URL = "https://${ip}:$HttpsPort"
$upArgs = @("compose", "up", "-d")
if (-not $NoBuild) { $upArgs += "--build" }
if ((Invoke-Docker -DockerArgs $upArgs) -ne 0) { Fail "docker compose could not start the app (see the messages above)." }
if ($certChanged) { Invoke-Docker -DockerArgs @("compose", "restart", "frontend") -Quiet | Out-Null }

Write-Host "    Waiting for the app to answer" -NoNewline
$deadline = (Get-Date).AddMinutes(3)
$ready = $false
while ((Get-Date) -lt $deadline) {
  # 401 = the API is up and asking for a login
  $status = & curl.exe -sk -o NUL -w "%{http_code}" --max-time 5 "https://localhost:$HttpsPort/api/statuses" 2>$null
  if ($status -eq "401" -or $status -eq "200") { $ready = $true; break }
  Write-Host "." -NoNewline
  Start-Sleep -Seconds 3
}
Write-Host ""
if (-not $ready) { Fail "The app did not answer within 3 minutes. Check the logs with: docker compose logs backend --tail 100" }
Ok "Salva is running."

# ---------------------------------------------------------------- Autostart
if ($InstallAutostart) {
  Step "Setting up automatic start at login"
  $startup = [Environment]::GetFolderPath("Startup")
  $shell = New-Object -ComObject WScript.Shell
  $link = $shell.CreateShortcut((Join-Path $startup "Salva.lnk"))
  $link.TargetPath = Join-Path $Root "start-salva.bat"
  $link.Arguments = "-NoBuild"
  $link.WorkingDirectory = $Root
  $link.WindowStyle = 7  # minimized
  $link.Save()
  Ok "Salva will start when $env:USERNAME logs in (remove 'Salva' from the Startup folder to undo)."
  Warn "Also enable Docker Desktop > Settings > General > 'Start Docker Desktop when you sign in'."
}

# ---------------------------------------------------------------- Done
$url = "https://${ip}:$HttpsPort"
Write-Host ""
Write-Host "  ------------------------------------------------------------" -ForegroundColor Green
Write-Host "   Salva is ready. Open on any device connected to this Wi-Fi:" -ForegroundColor Green
Write-Host ""
Write-Host "      $url" -ForegroundColor White
Write-Host ""
Write-Host "   On this computer: https://localhost:$HttpsPort" -ForegroundColor Green
Write-Host "  ------------------------------------------------------------" -ForegroundColor Green
Write-Host ""
Write-Host "  Keep this computer on and plugged in, and set it not to sleep while" -ForegroundColor DarkGray
Write-Host "  plugged in (Settings > System > Power). If the address changes after a" -ForegroundColor DarkGray
Write-Host "  restart, run start-salva again; ask whoever manages the router to give" -ForegroundColor DarkGray
Write-Host "  this computer a fixed IP (DHCP reservation) so the address never changes." -ForegroundColor DarkGray
Write-Host ""
if (-not $env:SALVA_NO_PAUSE -and -not $InstallAutostart -and $Host.Name -eq "ConsoleHost" -and -not $NoBuild) {
  Read-Host "Press Enter to close this window" | Out-Null
}
