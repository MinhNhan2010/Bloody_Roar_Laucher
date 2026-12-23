$ErrorActionPreference = "Stop"

Write-Host "============================================================" -ForegroundColor Red
Write-Host "  BLOODY ROAR 5-IN-1 - CAI DAT & CAP NHAT TU DONG (WINDOWS) " -ForegroundColor Yellow
Write-Host "============================================================" -ForegroundColor Red

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Host "[LOI] May ban chua cai Node.js 22+." -ForegroundColor Red
  Write-Host "Vui long chay lenh sau roi chay lai script:" -ForegroundColor Yellow
  Write-Host "  winget install OpenJS.NodeJS.LTS" -ForegroundColor Cyan
  exit 1
}

$InstallDir = Join-Path $HOME "Desktop\BloodyRoar5in1"
$Ts = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
$ZipUrl = "https://github.com/MinhNhan2010/Bloody_Roar_Laucher/archive/refs/heads/feat/hybrid-online-launcher.zip?ts=$Ts"
$ZipPath = Join-Path $env:TEMP "br-update-$Ts.zip"
$ExtractDir = Join-Path $env:TEMP "br-extract-$Ts"

Write-Host "[1/5] Dang dung tien trinh cu tren cong 8080 va 19970 (neu co)..." -ForegroundColor Cyan
Get-NetTCPConnection -LocalPort 8080,19970 -State Listen -ErrorAction SilentlyContinue |
  Select-Object -ExpandProperty OwningProcess -Unique |
  Where-Object { $_ -gt 4 } |
  ForEach-Object {
    Write-Host "  - Dung PID $_..." -ForegroundColor DarkGray
    Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue
  }

New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null
foreach ($KeepDir in @("games", "runtimes", "data", "models")) {
  New-Item -ItemType Directory -Path (Join-Path $InstallDir $KeepDir) -Force | Out-Null
}

Write-Host "[2/5] Dang tai ma nguon moi nhat (Khong dung cache)..." -ForegroundColor Cyan
Invoke-WebRequest `
  -Uri $ZipUrl `
  -OutFile $ZipPath `
  -UseBasicParsing `
  -Headers @{ "Cache-Control" = "no-cache"; "Pragma" = "no-cache" }

Write-Host "[3/5] Dang cap nhat ma nguon (Giu nguyen games, runtimes, data, models)..." -ForegroundColor Cyan
New-Item -ItemType Directory -Path $ExtractDir -Force | Out-Null
Expand-Archive -Path $ZipPath -DestinationPath $ExtractDir -Force
$RepoRoot = Get-ChildItem -Directory -Path $ExtractDir | Select-Object -First 1
if (-not $RepoRoot) {
  throw "Khong tim thay thu muc ma nguon sau khi giai nen."
}

foreach ($CodeDir in @("src", "shared", "desktop", "scripts", "dcc-tools", "public", "tests", "assets", "docs")) {
  $SrcPath = Join-Path $RepoRoot.FullName $CodeDir
  $DstPath = Join-Path $InstallDir $CodeDir
  if (Test-Path $SrcPath) {
    Copy-Item -Path $SrcPath -Destination $InstallDir -Recurse -Force
  }
}

foreach ($RootFile in @(
  "server.js",
  "package.json",
  "package-lock.json",
  "tsconfig.json",
  "vite.config.ts",
  "index.html",
  "README.md",
  "Start-All-Windows.bat",
  "Update-Windows.bat",
  "Quick-Install-Windows.ps1"
)) {
  $SrcFile = Join-Path $RepoRoot.FullName $RootFile
  if (Test-Path $SrcFile) {
    Copy-Item -Path $SrcFile -Destination (Join-Path $InstallDir $RootFile) -Force
  }
}

Remove-Item -Path $ZipPath -Force -ErrorAction SilentlyContinue
Remove-Item -Path $ExtractDir -Recurse -Force -ErrorAction SilentlyContinue

Set-Location $InstallDir
Write-Host "[4/5] Dang kiem tra thu vien npm (three, fflate) va dong goi Launcher Portable..." -ForegroundColor Cyan
if (
  -not (Test-Path (Join-Path $InstallDir "node_modules")) -or
  -not (Test-Path (Join-Path $InstallDir "node_modules\three")) -or
  -not (Test-Path (Join-Path $InstallDir "node_modules\fflate"))
) {
  cmd /c "npm install --no-audit --no-fund"
  if ($LASTEXITCODE -ne 0) {
    throw "npm install that bai."
  }
}

$DistDir = Join-Path $InstallDir "dist"
if (Test-Path $DistDir) {
  Remove-Item -Path $DistDir -Recurse -Force
}
cmd /c "npm run package:portable"
if ($LASTEXITCODE -ne 0) {
  cmd /c "npm run build"
  if ($LASTEXITCODE -ne 0) {
    throw "npm run build that bai."
  }
}

Write-Host "[5/5] Khoi dong Bloody Roar 5-in-1 (Che do App Window + Desktop Shortcut) tai $InstallDir..." -ForegroundColor Green
$StartBat = Join-Path $InstallDir "Start-All-Windows.bat"
Start-Process -FilePath "cmd.exe" -ArgumentList "/c `"$StartBat`" --shortcut" -WorkingDirectory $InstallDir
