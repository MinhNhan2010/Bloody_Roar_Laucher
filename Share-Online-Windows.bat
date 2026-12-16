@echo off
cd /d "%~dp0"
title Bloody Roar Online - Public Internet Tunnel
echo ====================================================================
echo   MO PHONG DAU BLOODY ROAR QUA INTERNET (KHONG CAN MO PORT ROUTER)
echo ====================================================================
echo Luu y: Hay chay Start-All-Windows.bat truoc de mo cong 8080.
echo.
where cloudflared >nul 2>nul
if %errorlevel% neq 0 (
  echo [!] Chua tim thay Cloudflare Tunnel (cloudflared).
  echo Dang thu cai dat tu dong qua winget...
  winget install --id Cloudflare.cloudflared -e --accept-package-agreements --accept-source-agreements
  if %errorlevel% neq 0 (
    echo [LOI] Khong the tu cai winget. Tai thu cong cloudflared.exe tai:
    echo https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/
    pause
    exit /b 1
  )
)
echo [+] Dang tao duong dan HTTPS/WSS cong khai tro ve http://localhost:8080 ...
echo Hay copy link https://....trycloudflare.com ben duoi gui cho ban be!
echo.
cloudflared tunnel --url http://localhost:8080
pause
