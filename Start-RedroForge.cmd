@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Start-RedroForge.ps1"
if errorlevel 1 (
  echo.
  echo Redro Forge لم يبدأ. راجع الرسالة أعلاه أو مجلد logs.
  pause
)
