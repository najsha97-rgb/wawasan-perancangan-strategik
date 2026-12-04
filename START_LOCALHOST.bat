@echo off
chcp 65001 >nul
title Wawasan Perancangan Strategik Dakwah (PWA Lokal)
cd /d "%~dp0"
echo Membuka PWA Wawasan Perancangan Strategik Dakwah di http://127.0.0.1:8098 ...
start "" http://127.0.0.1:8098
python -m http.server 8098 --bind 127.0.0.1
pause
