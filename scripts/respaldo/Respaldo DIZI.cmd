@echo off
chcp 65001 >nul
title Respaldo DIZI
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0respaldo-dizi.ps1" %*
echo.
pause
