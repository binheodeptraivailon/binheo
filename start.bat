@echo off
chcp 65001 >nul
title Nhat Ky Chung Real-Time
cd /d "%~dp0"
set "PATH=C:\Program Files\nodejs;%PATH%"
echo Dang khoi dong may chu Nhat Ky Chung tai http://localhost:3000 ...
echo Nhan Ctrl+C de dung may chu.
echo.
node server.js
pause
