@echo off
rem Serve the H5 folder for preview.
rem PC:    http://127.0.0.1:8770
rem Phone: http://<PC-LAN-IP>:8770   (same WiFi)
setlocal
set "PY=C:\Users\31928\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe"
cd /d "%~dp0"
echo Preview:  http://127.0.0.1:8770
echo LAN:      http://10.174.199.44:8770
"%PY%" -m http.server 8770 --bind 0.0.0.0
