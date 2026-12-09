$ErrorActionPreference = "Continue"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

$nodeExe = "C:\Program Files\nodejs\node.exe"
if (-not (Test-Path $nodeExe)) {
  $nodeExe = (Get-Command node -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -ErrorAction SilentlyContinue)
}

$ngrokCandidates = @(
  (Get-Command ngrok -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -ErrorAction SilentlyContinue),
  "$env:LOCALAPPDATA\Microsoft\WinGet\Links\ngrok.exe"
) + @(Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages\Ngrok.Ngrok*" -Recurse -Filter "ngrok.exe" -ErrorAction SilentlyContinue | Select-Object -ExpandProperty FullName)
$ngrokExe = $ngrokCandidates | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1

$cfCandidates = @(
  "C:\Program Files (x86)\cloudflared\cloudflared.exe",
  "C:\Program Files\cloudflared\cloudflared.exe",
  (Get-Command cloudflared -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -ErrorAction SilentlyContinue)
) | Where-Object { $_ -and (Test-Path $_) }
$cfExe = $cfCandidates | Select-Object -First 1

$listening = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue
$serverProc = $null
if (-not $listening) {
  Write-Host "Dang khoi dong may chu Nhat Ky Chung..." -ForegroundColor Cyan
  $serverProc = Start-Process -FilePath $nodeExe -ArgumentList "server.js" -PassThru -WindowStyle Hidden
  Start-Sleep -Seconds 2
}

$dataDir = Join-Path $root "data"
New-Item -ItemType Directory -Force -Path $dataDir | Out-Null
$tunnelFile = Join-Path $dataDir "tunnel-url.txt"
$ngrokConfigFile = Join-Path $dataDir "ngrok.json"
Remove-Item $tunnelFile -Force -ErrorAction SilentlyContinue

function Show-TunnelBanner($url, $isPermanent = $false) {
  Set-Content -Path $tunnelFile -Value $url -Encoding UTF8
  Write-Host ""
  Write-Host "============================================================" -ForegroundColor Green
  if ($isPermanent) {
    Write-Host "  LINK CO DINH VINH VIEN (DIEN THOAI & NGUOI O XA):" -ForegroundColor Green
  } else {
    Write-Host "  LINK TRUY CAP TREN DIEN THOAI & NGUOI O XA:" -ForegroundColor Green
  }
  Write-Host "  $url" -ForegroundColor White
  Write-Host "============================================================" -ForegroundColor Green
  Write-Host "  (Giu cua so nay mo trong suot thoi gian dung; nhan Ctrl+C de tat)" -ForegroundColor DarkGray
  Write-Host ""
}

$ngrokDomain = $null
if (Test-Path $ngrokConfigFile) {
  try {
    $cfg = Get-Content $ngrokConfigFile -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($cfg.domain) {
      $ngrokDomain = $cfg.domain.ToString().Trim() -replace '^https?://', '' -replace '/+$', ''
    }
  } catch {
    Write-Host "Khong doc duoc data\ngrok.json" -ForegroundColor Yellow
  }
}

try {
  if ($ngrokExe -and $ngrokDomain) {
    $permanentUrl = "https://$ngrokDomain"
    Show-TunnelBanner $permanentUrl $true
    & $ngrokExe http --domain=$ngrokDomain 3000
  } elseif ($ngrokExe -and -not $ngrokDomain) {
    Write-Host "Chua cau hinh domain co dinh trong data\ngrok.json." -ForegroundColor Yellow
    Write-Host "Dang thu tao link tam thoi..." -ForegroundColor Yellow
  }

  if (-not (Test-Path $tunnelFile)) {
    $cfFailed = $false
    if ($cfExe) {
      Write-Host "Dang tao duong link Online qua Cloudflare Tunnel..." -ForegroundColor Yellow
      & $cfExe tunnel --url http://127.0.0.1:3000 2>&1 | ForEach-Object {
        $line = $_.ToString()
        if ($line -match 'https://[a-z0-9-]+\.trycloudflare\.com') {
          Show-TunnelBanner $Matches[0] $false
        } elseif ($line -match '429|failed') {
          $cfFailed = $true
          Write-Host $line -ForegroundColor DarkYellow
        } else {
          Write-Host $line
        }
      }
    } else {
      $cfFailed = $true
    }

    if ($cfFailed -or -not (Test-Path $tunnelFile)) {
      Write-Host ""
      Write-Host "Chuyen sang SSH Tunnel (localhost.run)..." -ForegroundColor Yellow
      & ssh -o StrictHostKeyChecking=no -o ServerAliveInterval=30 -R 80:127.0.0.1:3000 nokey@localhost.run 2>&1 | ForEach-Object {
        $line = $_.ToString()
        if ($line -match 'https://[a-z0-9-]+\.(lhr\.life|localhost\.run)') {
          Show-TunnelBanner $Matches[0] $false
        } else {
          Write-Host $line
        }
      }
    }
  }
} finally {
  Remove-Item $tunnelFile -Force -ErrorAction SilentlyContinue
  if ($serverProc -and -not $serverProc.HasExited) {
    Stop-Process -Id $serverProc.Id -Force -ErrorAction SilentlyContinue
  }
}
