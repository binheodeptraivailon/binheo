@echo off
chcp 65001 >nul
title Nhat Ky Chung - Che do Online co dinh (ngrok)
cd /d "%~dp0"
set "PATH=C:\Program Files\nodejs;%LOCALAPPDATA%\Microsoft\WinGet\Links;C:\Program Files (x86)\cloudflared;C:\Program Files\cloudflared;%PATH%"

echo ============================================================
echo   Khoi dong Nhat Ky Chung Online (Ten mien co dinh)
echo   Dung duoc tren app dien thoai (.apk), 4G/5G va Desktop!
echo ============================================================
echo.

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0run-online.ps1"
pause
