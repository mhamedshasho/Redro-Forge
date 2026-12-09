@echo off
setlocal
echo Starting Redro Forge with DeepSeek...
echo Keep this window open while using Redro Forge.
echo.
%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe -ExecutionPolicy Bypass -File "%~dp0Start-RedroForge.ps1" -Provider deepseek
if errorlevel 1 (
  echo.
  echo Redro Forge لم يبدأ. راجع الرسالة أعلاه أو مجلد logs.
)
echo.
pause
