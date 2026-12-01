#define AppName "Redro Forge Companion"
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

[Icons]
Name: "{group}\Redro Forge Companion"; Filename: "{app}\{#AppExeName}"
Name: "{autodesktop}\Redro Forge Companion"; Filename: "{app}\{#AppExeName}"; Tasks: desktopicon

[Run]
Filename: "{app}\{#AppExeName}"; Description: "Launch Redro Forge Companion"; Flags: postinstall nowait skipifsilent
