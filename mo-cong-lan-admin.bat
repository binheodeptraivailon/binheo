@echo off
chcp 65001 >nul
title Mo cong 3000 cho dien thoai (LAN)
net session >nul 2>&1
if %errorlevel% neq 0 (
  echo Dang xin quyen Administrator de mo cong 3000 tren Windows Firewall...
  powershell -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
netsh advfirewall firewall delete rule name="Shared Diary Port 3000" >nul 2>&1
netsh advfirewall firewall add rule name="Shared Diary Port 3000" dir=in action=allow protocol=TCP localport=3000
echo.
echo Da mo cong TCP 3000 thanh cong! Bay gio dien thoai cung Wi-Fi co the truy cap qua IP LAN.
pause
