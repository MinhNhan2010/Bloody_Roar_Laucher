@echo off
cd /d "%~dp0"
title Bloody Roar 5-in-1 Hybrid Online Launcher
echo ============================================================
echo   BLOODY ROAR 5-IN-1 HYBRID ONLINE LAUNCHER (WINDOWS 10/11)
echo ============================================================
where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [LOI] May ban chua cai Node.js 22+.
  echo Vui long tai tai: https://nodejs.org/en/download
  echo Hoac chay lenh sau trong PowerShell: winget install OpenJS.NodeJS.LTS
  pause
  exit /b 1
)
echo [0/3] Dang don dep cong cu 8080 va 19970 (neu dang chay ban cu)...
powershell -NoProfile -ExecutionPolicy Bypass -Command "Get-NetTCPConnection -LocalPort 8080,19970 -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique | Where-Object { $_ -gt 4 } | ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }" >nul 2>nul
set NEED_NPM=0
if not exist node_modules set NEED_NPM=1
if not exist node_modules\three set NEED_NPM=1
if not exist node_modules\fflate set NEED_NPM=1
if "%NEED_NPM%"=="1" (
  echo [1/3] Dang cai dat thu vien npm ^(three, fflate^)...
  call npm install --no-audit --no-fund
  if %errorlevel% neq 0 (
    echo [LOI] Cai dat npm that bai. Vui long kiem tra mang va thu lai.
    pause
    exit /b 1
  )
)
if not exist dist\index.html (
  echo [2/3] Dang dong goi giao dien Web...
  call npm run build
  if %errorlevel% neq 0 (
    echo [LOI] Build giao dien that bai.
    pause
    exit /b 1
  )
)
if not exist games mkdir games
if not exist runtimes mkdir runtimes
if not exist data mkdir data
if not exist models mkdir models
echo.
echo [Mang LAN / Radmin VPN] Dia chi IPv4 cua may ban (cho ban be cung mang truy cap):
ipconfig | findstr /i "IPv4"
echo.
echo [3/3] Dang khoi dong Desktop Companion (:19970 + UDP :7777) va Web Server (:8080)...
start "Bloody Roar Desktop Companion" /min cmd /c "node desktop\launcher.mjs --games .\games --runtimes .\runtimes --server http://localhost:8080"
start "" cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:8080/?t=%RANDOM%"
node server.js
pause
