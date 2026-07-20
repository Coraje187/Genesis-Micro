@echo off
title Genesis Micro
echo Starting Genesis Micro PC and Tablet Bridge...
cd /d "C:\Users\Coraj\.gemini\antigravity\scratch\codex-micro-deck"
start /b node server.js
timeout /t 2 /nobreak >nul
start msedge --app=http://localhost:3030 --window-size=1150,750 --user-data-dir="%TEMP%\GenesisMicroProfile"
echo ====================================================
echo Genesis Micro Desktop App and Wi-Fi Bridge Active!
echo PC App Window: Active
echo ====================================================
