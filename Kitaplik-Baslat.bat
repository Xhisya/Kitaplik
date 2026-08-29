@echo off
title Kitaplik sunucusu - kapatmak icin bu pencereyi kapatin
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0sunucu.ps1"
pause
