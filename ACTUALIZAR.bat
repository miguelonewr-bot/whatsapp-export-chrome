@echo off
chcp 65001 >nul
echo ============================================
echo   WhatsApp Export Pro - Actualizador 1-Clic
echo ============================================
echo.
echo Descargando la ultima version desde GitHub...

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference = 'Stop';" ^
  "$zipUrl = 'https://github.com/miguelonewr-bot/whatsapp-export-chrome/archive/refs/heads/main.zip';" ^
  "$tmpZip = Join-Path $env:TEMP 'wa-export-pro-update.zip';" ^
  "$tmpDir = Join-Path $env:TEMP 'wa-export-pro-extract';" ^
  "if (Test-Path $tmpDir) { Remove-Item $tmpDir -Recurse -Force };" ^
  "Invoke-WebRequest -Uri $zipUrl -OutFile $tmpZip -UseBasicParsing;" ^
  "Expand-Archive -Path $tmpZip -DestinationPath $tmpDir -Force;" ^
  "$src = Join-Path $tmpDir 'whatsapp-export-chrome-main';" ^
  "$dst = '%~dp0'.TrimEnd('\');" ^
  "Copy-Item -Path (Join-Path $src '*') -Destination $dst -Recurse -Force;" ^
  "Remove-Item $tmpZip -Force -ErrorAction SilentlyContinue;" ^
  "Remove-Item $tmpDir -Recurse -Force -ErrorAction SilentlyContinue;" ^
  "Write-Host 'Actualizacion completada correctamente.' -ForegroundColor Green"

if errorlevel 1 (
  echo.
  echo [ERROR] No se pudo descargar la actualizacion. Revisa tu conexion a internet.
  pause
  exit /b 1
)

echo.
echo Listo! Ahora abre chrome://extensions y haz clic en el icono de Recargar en "WhatsApp Export Pro".
pause
