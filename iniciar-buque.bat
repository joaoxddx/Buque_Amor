@echo off
cd /d "%~dp0"
call npm ci --ignore-scripts --no-audit --no-fund || (pause & exit /b)
start "" /b cmd /c "timeout /t 5 >nul & start http://localhost:5107"
call npm run dev -- --port 5107 --strictPort
pause
