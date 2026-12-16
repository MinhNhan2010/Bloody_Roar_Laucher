$ErrorActionPreference = 'Stop'
Write-Host "=== CAI DAT NHANH BLOODY ROAR 5-IN-1 ONLINE LAUNCHER (WINDOWS) ===" -ForegroundColor Cyan

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Host "[1/4] Dang cai Node.js LTS qua winget..." -ForegroundColor Yellow
    winget install --id OpenJS.NodeJS.LTS -e --accept-package-agreements --accept-source-agreements
    $env:Path = [System.Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path", "User")
}

$targetDir = if (Test-Path ".\package.json") { (Get-Location).Path } else { Join-Path (Get-Location).Path "Bloody_Roar_Laucher" }

if (-not (Test-Path (Join-Path $targetDir "package.json"))) {
    Write-Host "[2/4] Dang tai ma nguon tu GitHub (khong can cai Git)..." -ForegroundColor Yellow
    $zipPath = Join-Path $env:TEMP "Bloody_Roar_Laucher.zip"
    $extractTemp = Join-Path $env:TEMP "br_extract_$(Get-Random)"
    Invoke-WebRequest -Uri "https://github.com/MinhNhan2010/Bloody_Roar_Laucher/archive/refs/heads/feat/hybrid-online-launcher.zip" -OutFile $zipPath
    Expand-Archive -Path $zipPath -DestinationPath $extractTemp -Force
    $innerFolder = Get-ChildItem -Path $extractTemp -Directory | Select-Object -First 1
    if (Test-Path $targetDir) { Remove-Item -Recurse -Force $targetDir }
    Move-Item -Path $innerFolder.FullName -Destination $targetDir
    Remove-Item -Force $zipPath
    Remove-Item -Recurse -Force $extractTemp
}

Set-Location $targetDir
if (-not (Test-Path "node_modules")) {
    Write-Host "[3/4] Dang cai dat thu vien npm..." -ForegroundColor Yellow
    npm install
}
if (-not (Test-Path "dist")) {
    Write-Host "[4/4] Dang dong goi giao dien Web..." -ForegroundColor Yellow
    npm run build
}

Write-Host "Hoan tat! Dang mo Bloody Roar Arena..." -ForegroundColor Green
Start-Process -FilePath "cmd.exe" -ArgumentList "/c `"$targetDir\Start-All-Windows.bat`"" -WorkingDirectory $targetDir
