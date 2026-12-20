# Civic Complaint Management System - One-Click Dev Launcher
param(
    [switch]$Mobile
)

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "  Starting Civic Issue Detection & Complaint System Dev   " -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

# 1. Start AI Microservice (FastAPI + YOLOv8 on Port 8000)
Write-Host "`n[1/3] Launching AI Microservice on http://0.0.0.0:8000..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$PSScriptRoot\ai-service'; .\venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000"

Start-Sleep -Seconds 2

# 2. Start Backend API (Express TypeScript on Port 5000)
Write-Host "[2/3] Launching Backend API on http://localhost:5000..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$PSScriptRoot\backend'; npm run dev"

Start-Sleep -Seconds 2

# 3. Start Expo React Native / Web App
$mobileCmd = if ($Mobile) { "npm start" } else { "npm run web" }
Write-Host "[3/3] Launching Expo App ($mobileCmd)..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$PSScriptRoot\mobile'; $mobileCmd"

Write-Host "`nAll 3 services have been launched in separate terminal windows!" -ForegroundColor Magenta
Write-Host "Useful URLs:" -ForegroundColor Yellow
Write-Host "  - AI Health:      http://localhost:8000/health"
Write-Host "  - AI Swagger UI:  http://localhost:8000/docs"
Write-Host "  - Backend API:    http://localhost:5000/health"
Write-Host "  - Expo Web:       http://localhost:8081"
Write-Host "  (Use '.\start-dev.ps1 -Mobile' to launch with 'npm start' instead of 'npm run web'.)"
Write-Host "==========================================================" -ForegroundColor Cyan
