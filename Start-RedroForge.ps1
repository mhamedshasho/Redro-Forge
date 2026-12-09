param(
    [ValidateSet("local", "deepseek")]
    [string]$Provider = "local"
)

$ErrorActionPreference = "Stop"
$repoRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$serverRoot = Join-Path $repoRoot "server"
$dataRoot = Join-Path $repoRoot "data"
$logRoot = Join-Path $repoRoot "logs"
$ramGB = [math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB)
$model = if ($Provider -eq "deepseek") { "deepseek-flash" } elseif ($env:FORGE_LOCAL_MODEL) { $env:FORGE_LOCAL_MODEL } elseif ($ramGB -le 8) { "qwen2.5:1.5b" } else { "qwen2.5:3b" }
$apiOrigin = "http://127.0.0.1:3000"

if (-not (Test-Path (Join-Path $serverRoot "server.js"))) {
    throw "افتح Start-RedroForge.cmd من داخل مجلد Redro-Forge الكامل، وليس بعد نسخ الملف وحده. يجب أن ترى مجلد server بجانب هذا الملف."
}

New-Item -ItemType Directory -Force -Path $dataRoot, $logRoot | Out-Null

function Require-Command([string]$name, [string]$hint) {
    if (-not (Get-Command $name -ErrorAction SilentlyContinue)) {
        throw "$name غير مثبت. $hint"
    }
}

function Refresh-ToolPath {
    $knownPaths = @(
        (Join-Path $env:ProgramFiles "nodejs"),
        (Join-Path $env:LOCALAPPDATA "Programs\nodejs"),
        (Join-Path $env:LOCALAPPDATA "Programs\Ollama")
    )
    foreach ($path in $knownPaths) {
        if ((Test-Path $path) -and -not (($env:Path -split ";") -contains $path)) {
            $env:Path = "$path;$env:Path"
        }
    }
}

if ($Provider -eq "deepseek") {
    $deepSeekKey = Read-Host "أدخل مفتاح DeepSeek API (لن يتم حفظه في ملف)"
    if ([string]::IsNullOrWhiteSpace($deepSeekKey)) { throw "يجب إدخال مفتاح DeepSeek API." }
} elseif (-not (Get-Command ollama -ErrorAction SilentlyContinue)) {
    if (Get-Command winget -ErrorAction SilentlyContinue) {
        Write-Host "جارٍ تثبيت Ollama لأول مرة..." -ForegroundColor Cyan
        winget install --id Ollama.Ollama --exact --accept-source-agreements --accept-package-agreements
        Refresh-ToolPath
    } else {
        throw "ثبّت Ollama من https://ollama.com/download/windows ثم شغّل الملف مرة أخرى."
    }
}

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    if (Get-Command winget -ErrorAction SilentlyContinue) {
        Write-Host "جارٍ تثبيت Node.js لأول مرة..." -ForegroundColor Cyan
        winget install --id OpenJS.NodeJS.LTS --exact --accept-source-agreements --accept-package-agreements
        Refresh-ToolPath
    }
}
Require-Command "node" "ثبّت Node.js من https://nodejs.org/ ثم شغّل الملف مرة أخرى."
Require-Command "npm" "ثبّت Node.js من https://nodejs.org/ ثم شغّل الملف مرة أخرى."

$desktopTokenPath = Join-Path $dataRoot "desktop-token.txt"
$desktopToken = if (Test-Path $desktopTokenPath) { (Get-Content $desktopTokenPath -Raw).Trim() } else { (& node -e "console.log(require('crypto').randomBytes(32).toString('hex'))").Trim() }
if ($desktopToken.Length -lt 32) { throw "تعذر إنشاء رمز جسر الكمبيوتر المحلي." }
if (-not (Test-Path $desktopTokenPath)) { Set-Content -Path $desktopTokenPath -Value $desktopToken -NoNewline }

$env:FORGE_DESKTOP_PORT = "4317"
$env:FORGE_DESKTOP_TOKEN = $desktopToken
$env:FORGE_DESKTOP_WORKSPACE = $repoRoot
$env:FORGE_WEB_ORIGIN = "http://127.0.0.1:3000"

if ($Provider -eq "local" -and -not (Get-Process -Name "ollama" -ErrorAction SilentlyContinue)) {
    Write-Host "تشغيل Ollama..." -ForegroundColor Cyan
    Start-Process -FilePath "ollama" -ArgumentList "serve" -WindowStyle Minimized
}

if ($Provider -eq "local") {
    $ollamaReady = $false
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
        try {
            Invoke-RestMethod -Uri "http://127.0.0.1:11434/api/tags" -TimeoutSec 2 | Out-Null
            $ollamaReady = $true
            break
        } catch {
            Start-Sleep -Seconds 1
        }
    }
    if (-not $ollamaReady) { throw "لم يبدأ Ollama. افتحه يدويًا ثم أعد تشغيل هذا الملف." }

    $modelInstalled = (& ollama list 2>$null) -match [regex]::Escape($model)
    if (-not $modelInstalled) {
        Write-Host "جارٍ تنزيل النموذج المحلي $model لأول مرة..." -ForegroundColor Cyan
        & ollama pull $model
        if ($LASTEXITCODE -ne 0) { throw "فشل تنزيل النموذج المحلي." }
    }
}

if (-not (Test-Path (Join-Path $serverRoot "node_modules"))) {
    Write-Host "جارٍ تجهيز مكونات Forge..." -ForegroundColor Cyan
    Push-Location $serverRoot
    try { npm install --omit=dev } finally { Pop-Location }
}

$desktopHealth = $null
try { $desktopHealth = Invoke-RestMethod -Uri "http://127.0.0.1:4317/health" -Headers @{ Authorization = "Bearer $desktopToken" } -TimeoutSec 2 } catch { }
if (-not $desktopHealth) {
    Write-Host "تشغيل جسر الكمبيوتر المحلي..." -ForegroundColor Cyan
    $desktopStdout = Join-Path $logRoot "desktop-agent.log"
    $desktopStderr = Join-Path $logRoot "desktop-agent-error.log"
    Start-Process -FilePath "node" -ArgumentList "server/desktop-agent.js" -WorkingDirectory $repoRoot -RedirectStandardOutput $desktopStdout -RedirectStandardError $desktopStderr -WindowStyle Minimized | Out-Null
    for ($attempt = 0; $attempt -lt 20; $attempt++) {
        try {
            $desktopHealth = Invoke-RestMethod -Uri "http://127.0.0.1:4317/health" -Headers @{ Authorization = "Bearer $desktopToken" } -TimeoutSec 2
            break
        } catch { Start-Sleep -Seconds 1 }
    }
}
if (-not $desktopHealth) { throw "لم يبدأ جسر الكمبيوتر. راجع logs/desktop-agent-error.log." }

$env:NODE_ENV = "development"
$env:HOST = "127.0.0.1"
$env:PORT = "3000"
$env:FORGE_DATA_DIR = $dataRoot
$env:FORGE_ALLOWED_ORIGINS = "http://127.0.0.1:3000,http://localhost:3000,https://mhamedshasho.github.io"
if ($Provider -eq "local") {
    $env:FORGE_LLM_BASE_URL = "http://127.0.0.1:11434/v1"
    $env:FORGE_LLM_API_KEY = "ollama"
} else {
    $env:FORGE_LLM_BASE_URL = "https://api.deepseek.com"
    $env:FORGE_LLM_API_KEY = $deepSeekKey
}
$env:FORGE_DEFAULT_MODEL = $model
$env:FORGE_MODEL_CODE = $model
$env:FORGE_MODEL_REASONING = $model
$env:FORGE_MODEL_DOCUMENT = $model
$env:FORGE_MODEL_FAST = $model
$env:FORGE_MODEL_FALLBACKS = $model

$health = $null
try { $health = Invoke-RestMethod -Uri "$apiOrigin/api/health" -TimeoutSec 2 } catch { }
if (-not $health) {
    Write-Host "تشغيل خادم Forge المحلي..." -ForegroundColor Cyan
    $stdout = Join-Path $logRoot "forge-server.log"
    $stderr = Join-Path $logRoot "forge-server-error.log"
    Start-Process -FilePath "node" -ArgumentList "server/server.js" -WorkingDirectory $repoRoot -RedirectStandardOutput $stdout -RedirectStandardError $stderr -WindowStyle Minimized | Out-Null
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
        try {
            $health = Invoke-RestMethod -Uri "$apiOrigin/api/health" -TimeoutSec 2
            break
        } catch {
            Start-Sleep -Seconds 1
        }
    }
}
if (-not $health -or -not $health.agentReady) {
    throw "لم يصبح خادم Forge جاهزًا. راجع logs/forge-server-error.log."
}

Write-Host "Redro Forge يعمل محليًا باستخدام $model." -ForegroundColor Green
Write-Host "الذاكرة: $dataRoot" -ForegroundColor Green
$webUrl = "$apiOrigin/?api=$([uri]::EscapeDataString($apiOrigin))#desktopToken=$([uri]::EscapeDataString($desktopToken))"
Start-Process $webUrl
Write-Host "يمكنك الآن إغلاق هذه النافذة؛ ستبقى الخدمات المحلية تعمل." -ForegroundColor Yellow
