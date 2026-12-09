#define AppName "Redro Forge AI"
#define AppVersion "0.1.0"
#define AppPublisher "Redro"
#define AppExeName "RedroForge.Companion.exe"

[Setup]
AppId={{A4D62F0D-8F0D-4F39-9F2C-6A0D1C4E8B71}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher={#AppPublisher}
DefaultDirName={localappdata}\Programs\Redro Forge Companion
DefaultGroupName={#AppName}
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputDir=..\..\artifacts
OutputBaseFilename=RedroForge-Setup-win-x64
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
UninstallDisplayName={#AppName}
Uninstallable=yes
ArchitecturesInstallIn64BitMode=x64
ArchitecturesAllowed=x64

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; GroupDescription: "Additional shortcuts:"; Flags: unchecked

[Files]
Source: "..\..\artifacts\RedroForge-Companion-win-x64\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\..\server\*"; DestDir: "{app}\server"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\..\Start-RedroForge.ps1"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\..\Start-RedroForge.cmd"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\..\Start-RedroForge-DeepSeek.cmd"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\..\desktop-permissions.json"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\..\index.html"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\..\styles.css"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\..\app.js"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\..\file-studio.js"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\..\image-studio.js"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\..\pair.html"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\..\pair.js"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\..\manifest.webmanifest"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\..\sw.js"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\..\brain\*"; DestDir: "{app}\brain"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\..\skills\*"; DestDir: "{app}\skills"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\..\assets\*"; DestDir: "{app}\assets"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\Redro Forge Companion"; Filename: "{app}\{#AppExeName}"
Name: "{group}\Redro Forge AI (Local)"; Filename: "{app}\Start-RedroForge.cmd"
Name: "{autodesktop}\Redro Forge Companion"; Filename: "{app}\{#AppExeName}"; Tasks: desktopicon

[Run]
Filename: "{cmd}"; Parameters: "/C ""{app}\Start-RedroForge.cmd"""; WorkingDir: "{app}"; Description: "Start Redro Forge local AI"; Flags: postinstall nowait skipifsilent
