@echo off
chcp 65001 >nul
title Makimestari LAN
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js puuttuu! Asenna osoitteesta https://nodejs.org & pause & exit /b)
start "" http://localhost:8080
node server.js
pause
