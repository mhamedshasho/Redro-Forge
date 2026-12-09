import http from "node:http";
import path from "node:path";
import { realpath, readdir, readFile, writeFile, stat } from "node:fs/promises";
import { createHash, timingSafeEqual } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const HOST = "127.0.0.1";
const PORT = Math.min(65535, Math.max(1024, Number(process.env.FORGE_DESKTOP_PORT || 4317)));
const TOKEN = process.env.FORGE_DESKTOP_TOKEN || "";
const WORKSPACE_INPUT = process.env.FORGE_DESKTOP_WORKSPACE || process.cwd();
const ALLOWED_ORIGIN = process.env.FORGE_WEB_ORIGIN || "";
const PERMISSIONS_PATH = process.env.FORGE_DESKTOP_PERMISSIONS || path.join(WORKSPACE_INPUT, "desktop-permissions.json");
const MAX_BODY = 2 * 1024 * 1024;
const MAX_FILE = 1024 * 1024;
const BLOCKED = new Set([".git", "node_modules", ".ssh", ".gnupg", ".aws", ".azure", "appdata", "windows", "program files", "license-private.pem", ".npmrc", ".pypirc", "id_rsa", "id_ed25519"]);
const ALLOWED_TASKS = new Set(["build", "test", "lint"]);

if (TOKEN.length < 32) {
  console.error("Set FORGE_DESKTOP_TOKEN to a random secret of at least 32 characters.");
  process.exit(1);
}

const WORKSPACE = await realpath(WORKSPACE_INPUT);

async function loadPermissions() {
  try {
    const value = JSON.parse(await readFile(PERMISSIONS_PATH, "utf8"));
    return {
      mouseControl: {
        enabled: value?.mouseControl?.enabled === true,
        requireConfirmation: value?.mouseControl?.requireConfirmation !== false,
        allowedActions: new Set(Array.isArray(value?.mouseControl?.allowedActions) ? value.mouseControl.allowedActions : [])
      },
      applications: {
        enabled: value?.applications?.enabled === true,
        requireConfirmation: value?.applications?.requireConfirmation !== false,
        allowed: new Set(Array.isArray(value?.applications?.allowed) ? value.applications.allowed : [])
      }
    };
  } catch (error) {
    console.error(`Could not read permissions file ${PERMISSIONS_PATH}: ${error.message}`);
    return { mouseControl: { enabled: false, requireConfirmation: true, allowedActions: new Set() }, applications: { enabled: false, requireConfirmation: true, allowed: new Set() } };
  }
}

const permissions = await loadPermissions();

function send(res, status, data) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'"
  });
  res.end(JSON.stringify(data));
}

function authorized(req) {
  const value = req.headers.authorization || "";
  const supplied = value.startsWith("Bearer ") ? value.slice(7) : "";
  const a = Buffer.from(supplied);
  const b = Buffer.from(TOKEN);
  return a.length === b.length && timingSafeEqual(a, b);
}

function cors(req, res) {
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGIN && origin === ALLOWED_ORIGIN) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Private-Network", "true");
  }
}

async function bodyJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw Object.assign(new Error("Request too large"), { status: 413 });
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw Object.assign(new Error("Invalid JSON body"), { status: 400 }); }
}

function relativePath(input) {
  if (typeof input !== "string" || !input.trim() || input.length > 500) throw new Error("Invalid path");
  const normalized = input.replace(/\\/g, "/");
  if (path.posix.isAbsolute(normalized) || /^[a-zA-Z]:/.test(normalized) || normalized.split("/").some((part) => !part || part === "." || part === ".." || BLOCKED.has(part.toLowerCase()) || part.toLowerCase().startsWith(".env"))) {
    throw new Error("Path is outside the permitted workspace or blocked");
  }
  return normalized;
}

async function resolveInside(input, allowMissing = false) {
  const rel = relativePath(input);
  const candidate = path.resolve(WORKSPACE, ...rel.split("/"));
  if (candidate !== WORKSPACE && !candidate.startsWith(WORKSPACE + path.sep)) throw new Error("Path traversal blocked");
  const parent = await realpath(path.dirname(candidate)).catch(async () => {
    if (!allowMissing) throw new Error("Parent directory does not exist");
    return realpath(path.dirname(candidate));
  });
  if (parent !== WORKSPACE && !parent.startsWith(WORKSPACE + path.sep)) throw new Error("Symlink escape blocked");
  const existing = await realpath(candidate).catch(() => null);
  if (existing && existing !== WORKSPACE && !existing.startsWith(WORKSPACE + path.sep)) throw new Error("Symlink escape blocked");
  return { rel, absolute: candidate, existing };
}

async function listDirectory(relative = ".") {
  const base = relative === "." ? WORKSPACE : (await resolveInside(relative)).absolute;
  const entries = await readdir(base, { withFileTypes: true });
  return entries.filter((entry) => !BLOCKED.has(entry.name.toLowerCase()) && !entry.name.toLowerCase().startsWith(".env"))
    .slice(0, 300).map((entry) => ({ name: entry.name, type: entry.isDirectory() ? "directory" : "file" }));
}

async function readWorkspaceFile(input) {
  const target = await resolveInside(input);
  if (!target.existing) throw new Error("File not found");
  const info = await stat(target.absolute);
  if (!info.isFile() || info.size > MAX_FILE) throw new Error("Only files up to 1 MiB can be read");
  const content = await readFile(target.absolute, "utf8");
  return { path: target.rel, content, sha256: createHash("sha256").update(content).digest("hex") };
}

async function writeWorkspaceFile(input, content, expectedSha256) {
  if (typeof content !== "string" || Buffer.byteLength(content, "utf8") > MAX_FILE) throw new Error("Content exceeds 1 MiB");
  const target = await resolveInside(input, true);
  if (target.existing) {
    const current = await readFile(target.absolute);
    const digest = createHash("sha256").update(current).digest("hex");
    if (!expectedSha256 || digest !== expectedSha256) throw new Error("File changed or expectedSha256 is missing; read the file again before editing");
    const info = await stat(target.absolute);
    if (!info.isFile()) throw new Error("Target is not a regular file");
  } else if (typeof expectedSha256 === "string" && expectedSha256) {
    throw new Error("File does not exist; omit expectedSha256 when creating a new file");
  }
  await writeFile(target.absolute, content, { encoding: "utf8", flag: target.existing ? "w" : "wx" });
  return { ok: true, path: target.rel, bytes: Buffer.byteLength(content, "utf8") };
}



async function runPowerAction(action, confirmed) {
  if (process.platform !== "win32") throw Object.assign(new Error("Power controls are available only on Windows 10/11"), { status: 400 });
  if (confirmed !== true) throw Object.assign(new Error("Explicit confirmation is required"), { status: 403 });
  const commands = {
    shutdown: ["/s", "/t", "30", "/c", "REDRO FORGE requested shutdown"],
    restart: ["/r", "/t", "30", "/c", "REDRO FORGE requested restart"],
    cancel: ["/a"]
  };
  const args = commands[action];
  if (!args) throw Object.assign(new Error("Power action is not allowlisted"), { status: 400 });
  await execFileAsync("shutdown.exe", args, { timeout: 8000, windowsHide: true, shell: false });
  return { ok: true, action, delaySeconds: action === "cancel" ? 0 : 30 };
}

async function readWindowsDiagnostics() {
  if (process.platform !== "win32") throw Object.assign(new Error("Windows diagnostics are available only on Windows 10/11"), { status: 400 });
  const script = [
    "$ErrorActionPreference = 'Stop'",
    "$os = Get-CimInstance Win32_OperatingSystem",
    "$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1 Name,NumberOfCores,NumberOfLogicalProcessors",
    "$cs = Get-CimInstance Win32_ComputerSystem",
    "$disks = @(Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | Select-Object DeviceID,@{N='SizeGB';E={[math]::Round($_.Size/1GB,1)}},@{N='FreeGB';E={[math]::Round($_.FreeSpace/1GB,1)}})",
    "$display = @(Get-CimInstance Win32_VideoController | Select-Object Name,CurrentHorizontalResolution,CurrentVerticalResolution,DriverVersion)",
    "$network = @(Get-NetAdapter -ErrorAction SilentlyContinue | Select-Object Status,LinkSpeed)",
    "[pscustomobject]@{ manufacturer=$cs.Manufacturer; model=$cs.Model; os=$os.Caption; version=$os.Version; build=$os.BuildNumber; architecture=$os.OSArchitecture; lastBoot=$os.LastBootUpTime; cpu=$cpu; memoryGB=[math]::Round($cs.TotalPhysicalMemory/1GB,1); disks=$disks; displays=$display; network=$network } | ConvertTo-Json -Depth 5 -Compress"
  ].join("; ");
  const { stdout } = await execFileAsync("powershell.exe", ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", script], {
    timeout: 15000,
    maxBuffer: 256 * 1024,
    windowsHide: true,
    shell: false
  });
  const data = JSON.parse(String(stdout).trim());
  return { ok: true, platform: "Windows", diagnostics: data, readOnly: true };
}

async function runApprovedTask(task, confirmed) {
  if (!confirmed) throw Object.assign(new Error("Explicit confirmation is required"), { status: 403 });
  if (!ALLOWED_TASKS.has(task)) throw Object.assign(new Error("Task is not allowlisted"), { status: 400 });
  const packagePath = path.join(WORKSPACE, "package.json");
  let pkg;
  try { pkg = JSON.parse(await readFile(packagePath, "utf8")); }
  catch { throw new Error("No valid package.json in the selected workspace"); }
  if (!Object.hasOwn(pkg.scripts || {}, task)) throw new Error("The requested npm script is not defined in package.json");
  const command = process.platform === "win32" ? (process.env.ComSpec || "cmd.exe") : "npm";
  const commandArgs = process.platform === "win32" ? ["/d", "/s", "/c", "npm", "run", task] : ["run", task];
  const result = await execFileAsync(command, commandArgs, {
    cwd: WORKSPACE,
    timeout: 120000,
    maxBuffer: 1024 * 1024,
    windowsHide: true,
    shell: false
  });
  return { ok: true, task, stdout: String(result.stdout || "").slice(-12000), stderr: String(result.stderr || "").slice(-12000) };
}

async function findApplication(app) {
  if (process.platform !== "win32") throw Object.assign(new Error("Application launch is available only on Windows 10/11"), { status: 400 });
  if (!permissions.applications.enabled || !permissions.applications.allowed.has(app)) throw Object.assign(new Error("التطبيق غير مسموح به في desktop-permissions.json"), { status: 403 });
  if (app === "notepad") return "notepad.exe";
  if (app === "calculator") return "calc.exe";
  if (app !== "coreldraw") throw Object.assign(new Error("Application is not allowlisted"), { status: 400 });
  const roots = [process.env.ProgramFiles, process.env["ProgramFiles(x86)"]].filter(Boolean);
  for (const root of roots) {
    const corelRoot = path.join(root, "Corel");
    const folders = await readdir(corelRoot, { withFileTypes: true }).catch(() => []);
    for (const folder of folders.filter((entry) => entry.isDirectory()).sort((a, b) => b.name.localeCompare(a.name))) {
      for (const relative of ["Programs64/CorelDRW.exe", "Programs/CorelDRW.exe"]) {
        const candidate = path.join(corelRoot, folder.name, ...relative.split("/"));
        try { await stat(candidate); return candidate; } catch { }
      }
    }
  }
  throw Object.assign(new Error("لم يتم العثور على Corel Draw في مجلدات Corel القياسية."), { status: 404 });
}

async function openApplication(app, confirmed) {
  if (permissions.applications.requireConfirmation && confirmed !== true) throw Object.assign(new Error("Explicit confirmation is required"), { status: 403 });
  const executable = await findApplication(app);
  const escaped = executable.replace(/'/g, "''");
  await execFileAsync("powershell.exe", ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", `Start-Process -FilePath '${escaped}'`], { timeout: 10000, windowsHide: true, shell: false });
  return { ok: true, application: app, executable };
}

async function runMouseAction(body) {
  if (process.platform !== "win32") throw Object.assign(new Error("Mouse control is available only on Windows 10/11"), { status: 400 });
  const action = String(body?.action || "");
  if (!permissions.mouseControl.enabled || !permissions.mouseControl.allowedActions.has(action)) throw Object.assign(new Error("إجراء الماوس غير مسموح به في desktop-permissions.json"), { status: 403 });
  if (permissions.mouseControl.requireConfirmation && body?.confirm !== true) throw Object.assign(new Error("Explicit confirmation is required"), { status: 403 });
  const x = Number(body?.x), y = Number(body?.y);
  if (["move", "click", "doubleClick"].includes(action) && (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x > 10000 || y > 10000)) throw Object.assign(new Error("Invalid screen coordinates"), { status: 400 });
  const text = typeof body?.text === "string" ? body.text : "";
  if (["type", "hotkey"].includes(action) && (!text || text.length > 500)) throw Object.assign(new Error("Text or hotkey is missing or too long"), { status: 400 });
  const script = String.raw`$action=$args[0];$x=[int]$args[1];$y=[int]$args[2];$text=$args[3];Add-Type -AssemblyName System.Windows.Forms;Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public static class ForgeMouse { [DllImport("user32.dll")] public static extern bool SetCursorPos(int X,int Y); [DllImport("user32.dll")] public static extern void mouse_event(uint f,uint dx,uint dy,uint d,UIntPtr e); }'; if($action -eq 'move'){[ForgeMouse]::SetCursorPos($x,$y)|Out-Null}elseif($action -eq 'click'){[ForgeMouse]::SetCursorPos($x,$y)|Out-Null;[ForgeMouse]::mouse_event(2,0,0,0,[UIntPtr]::Zero);[ForgeMouse]::mouse_event(4,0,0,0,[UIntPtr]::Zero)}elseif($action -eq 'doubleClick'){[ForgeMouse]::SetCursorPos($x,$y)|Out-Null;1..2|%{[ForgeMouse]::mouse_event(2,0,0,0,[UIntPtr]::Zero);[ForgeMouse]::mouse_event(4,0,0,0,[UIntPtr]::Zero);Start-Sleep -Milliseconds 80}}elseif($action -eq 'type'){(New-Object -ComObject WScript.Shell).SendKeys($text)}elseif($action -eq 'hotkey'){(New-Object -ComObject WScript.Shell).SendKeys($text)}else{throw 'unsupported action'}`;
  await execFileAsync("powershell.exe", ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", script, action, String(x || 0), String(y || 0), text], { timeout: 10000, windowsHide: true, shell: false });
  return { ok: true, action, x: ["move", "click", "doubleClick"].includes(action) ? x : undefined, y: ["move", "click", "doubleClick"].includes(action) ? y : undefined };
}

const server = http.createServer(async (req, res) => {
  cors(req, res);
  if (req.method === "OPTIONS") {
    if (req.headers.origin && ALLOWED_ORIGIN && req.headers.origin !== ALLOWED_ORIGIN) return send(res, 403, { ok: false, error: "Origin not allowed" });
    res.writeHead(204);
    return res.end();
  }
  if (!authorized(req)) return send(res, 401, { ok: false, error: "Unauthorized" });
  const url = new URL(req.url, "http://" + HOST + ":" + PORT);
  try {
    if (req.method === "GET" && url.pathname === "/health") {
      return send(res, 200, { ok: true, service: "REDRO FORGE Desktop Agent", workspace: WORKSPACE, host: HOST, port: PORT, capabilities: ["workspace.list", "file.read", "file.write", "task.build", "task.test", "task.lint", "system.diagnostics.read", "system.power.shutdown", "system.power.restart", "system.power.cancel"] });
    }
    if (req.method === "POST" && url.pathname === "/system/power") {
      const body = await bodyJson(req);
      return send(res, 200, await runPowerAction(body.action, body.confirm === true));
    }
    if (req.method === "GET" && url.pathname === "/system/diagnostics") {
      return send(res, 200, await readWindowsDiagnostics());
    }
    if (req.method === "GET" && url.pathname === "/workspace") {
      return send(res, 200, { ok: true, workspace: WORKSPACE, entries: await listDirectory(url.searchParams.get("path") || ".") });
    }
    if (req.method === "POST" && url.pathname === "/files/read") {
      const body = await bodyJson(req);
      return send(res, 200, { ok: true, ...(await readWorkspaceFile(body.path)) });
    }
    if (req.method === "POST" && url.pathname === "/files/write") {
      const body = await bodyJson(req);
      return send(res, 200, await writeWorkspaceFile(body.path, body.content, body.expectedSha256));
    }
    if (req.method === "POST" && url.pathname === "/tasks/run") {
      const body = await bodyJson(req);
      return send(res, 200, await runApprovedTask(body.task, body.confirm === true));
    }
    if (req.method === "POST" && url.pathname === "/applications/open") {
      const body = await bodyJson(req);
      return send(res, 200, await openApplication(body.application, body.confirm === true));
    }
    if (req.method === "POST" && url.pathname === "/mouse/action") {
      return send(res, 200, await runMouseAction(await bodyJson(req)));
    }
    return send(res, 404, { ok: false, error: "Not found" });
  } catch (error) {
    return send(res, error.status || 400, { ok: false, error: String(error.message || "Request failed").slice(0, 500) });
  }
});

server.listen(PORT, HOST, () => {
  console.log("REDRO FORGE Desktop Agent listening on http://" + HOST + ":" + PORT);
  console.log("Workspace: " + WORKSPACE);
});
