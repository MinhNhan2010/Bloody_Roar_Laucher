import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';
import { zipSync, strToU8 } from 'fflate';
import { OFFICIAL_RUNTIME_RELEASES } from '../shared/bloodyRoarCatalog.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const RELEASE_DIR = path.join(ROOT_DIR, 'release');
const STAGE_NAME = 'BloodyRoar5in1-Launcher';
const STAGE_DIR = path.join(RELEASE_DIR, STAGE_NAME);
const ZIP_NAME = 'BloodyRoar5in1-Portable-v1.0.0.zip';
const ZIP_PATH = path.join(RELEASE_DIR, ZIP_NAME);
const SHA_PATH = path.join(RELEASE_DIR, 'SHA256SUMS.txt');

const skipBuild = process.argv.includes('--skip-build') || process.env.BR_SKIP_BUILD === '1';

if (!skipBuild || !fs.existsSync(path.join(ROOT_DIR, 'dist', 'index.html'))) {
  console.log('[1/4] Building React + Three.js frontend (npm run build)...');
  execSync('npm run build', { cwd: ROOT_DIR, stdio: 'inherit' });
} else {
  console.log('[1/4] Using existing dist/ build...');
}

console.log('[2/4] Staging portable folder structure in release/BloodyRoar5in1-Launcher...');
fs.rmSync(STAGE_DIR, { recursive: true, force: true });
fs.mkdirSync(STAGE_DIR, { recursive: true });
fs.mkdirSync(path.join(STAGE_DIR, 'games'), { recursive: true });
fs.mkdirSync(path.join(STAGE_DIR, 'runtimes'), { recursive: true });
fs.mkdirSync(path.join(STAGE_DIR, 'models'), { recursive: true });
fs.mkdirSync(path.join(STAGE_DIR, 'data'), { recursive: true });

console.log('[3/4] Bundling zero-dependency server into launcher-core.cjs via esbuild...');
await esbuild.build({
  entryPoints: [path.join(ROOT_DIR, 'server.js')],
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  outfile: path.join(STAGE_DIR, 'launcher-core.cjs'),
  external: ['bufferutil', 'utf-8-validate'],
  banner: {
    js: 'var __brImportMetaUrl = require("node:url").pathToFileURL(__filename).href;',
  },
  define: {
    'import.meta.url': '__brImportMetaUrl',
  },
  minify: false,
});

function copyDirRecursive(srcDir, dstDir) {
  if (!fs.existsSync(srcDir)) return;
  fs.mkdirSync(dstDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const src = path.join(srcDir, entry.name);
    const dst = path.join(dstDir, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(src, dst);
    } else if (entry.isFile()) {
      fs.copyFileSync(src, dst);
    }
  }
}

copyDirRecursive(path.join(ROOT_DIR, 'dist'), path.join(STAGE_DIR, 'dist'));
copyDirRecursive(path.join(ROOT_DIR, 'shared'), path.join(STAGE_DIR, 'shared'));
copyDirRecursive(path.join(ROOT_DIR, 'desktop'), path.join(STAGE_DIR, 'desktop'));
copyDirRecursive(path.join(ROOT_DIR, 'dcc-tools'), path.join(STAGE_DIR, 'dcc-tools'));

const playBat = `@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"
title Bloody Roar 5-in-1 Portable Launcher v1.0.0
echo ============================================================
echo   BLOODY ROAR 5-IN-1 PORTABLE LAUNCHER (ZERO NPM INSTALL)
echo ============================================================
where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [CANH BAO] Chua tim thay Node.js 20+ tren may.
  echo Dang thu cai nhanh Node.js LTS qua winget...
  winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements >nul 2>nul
  where node >nul 2>nul
  if %errorlevel% neq 0 (
    echo Vui long tai Node.js LTS tai: https://nodejs.org/en/download
    start https://nodejs.org/en/download
    pause
    exit /b 1
  )
)

echo [1/3] Don dep phien cu (neu dang chiem cong 8080/19970)...
powershell -NoProfile -ExecutionPolicy Bypass -Command "Get-NetTCPConnection -LocalPort 8080,19970 -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique | Where-Object { $_ -gt 4 } | ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }" >nul 2>nul

if not exist games mkdir games
if not exist runtimes mkdir runtimes
if not exist data mkdir data
if not exist models mkdir models

if "%~1"=="--shortcut" (
  powershell -NoProfile -ExecutionPolicy Bypass -Command "$ws = New-Object -ComObject WScript.Shell; $lnk = $ws.CreateShortcut([Environment]::GetFolderPath('Desktop') + '\\Bloody Roar 5-in-1 Launcher.lnk'); $lnk.TargetPath = '%~dp0BloodyRoar-Launcher.vbs'; $lnk.WorkingDirectory = '%~dp0'; $lnk.Description = 'Bloody Roar 5-in-1 Portable Launcher'; $lnk.Save()" >nul 2>nul
)

echo [2/3] Dang khoi dong may chu cuc bo & Desktop Companion...
start "" /min powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Sleep -Seconds 2; $edge = Join-Path ([Environment]::GetFolderPath('ProgramFilesX86')) 'Microsoft\\Edge\\Application\\msedge.exe'; $chrome = Join-Path $env:ProgramFiles 'Google\\Chrome\\Application\\chrome.exe'; if (Test-Path $edge) { Start-Process $edge '--app=http://localhost:8080' } elseif (Test-Path $chrome) { Start-Process $chrome '--app=http://localhost:8080' } else { Start-Process 'http://localhost:8080' }"
node launcher-core.cjs
if %errorlevel% neq 0 pause
`;
fs.writeFileSync(path.join(STAGE_DIR, 'Play-BloodyRoar.bat'), playBat.replace(/\n/g, '\r\n'), 'utf8');

const vbsLauncher = `Set WshShell = CreateObject("WScript.Shell")
strDir = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
WshShell.CurrentDirectory = strDir
WshShell.Run "cmd /c Play-BloodyRoar.bat", 0, False
`;
fs.writeFileSync(path.join(STAGE_DIR, 'BloodyRoar-Launcher.vbs'), vbsLauncher.replace(/\n/g, '\r\n'), 'utf8');

const br2Win = OFFICIAL_RUNTIME_RELEASES.br2Recomp.windows;
const installBr2Bat = `@echo off
cd /d "%~dp0"
title Cai dat BloodyRoar2Recomp v0.7.1 (Verified SHA-256)
echo Dang tai ${br2Win.fileName} tu GitHub Releases...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; $url='${br2Win.url}'; $zip='runtimes\\${br2Win.fileName}'; New-Item -ItemType Directory -Force -Path 'runtimes\\br2-recomp' | Out-Null; Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $zip; $h=(Get-FileHash $zip -Algorithm SHA256).Hash.ToLower(); if($h -ne '${br2Win.sha256}'){ Remove-Item $zip -Force; throw 'SHA-256 mismatch!' }; Expand-Archive -Force -Path $zip -DestinationPath 'runtimes\\br2-recomp'; Remove-Item $zip -Force; Write-Host 'Thanh cong! BloodyRoar2Recomp v0.7.1 da san sang trong runtimes\\br2-recomp' -ForegroundColor Green"
pause
`;
fs.writeFileSync(path.join(STAGE_DIR, 'Install-BR2-Recomp-v0.7.1.bat'), installBr2Bat.replace(/\n/g, '\r\n'), 'utf8');

const okbWin = OFFICIAL_RUNTIME_RELEASES.okBeast.windows;
const installOkBeastBat = `@echo off
cd /d "%~dp0"
title Cai dat OpenKumiteBeast v0.2.0 (BR2 + BR3 Rust wgpu - Verified SHA-256)
echo Dang tai ${okbWin.fileName} tu GitHub Releases...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; $url='${okbWin.url}'; $zip='runtimes\\${okbWin.fileName}'; New-Item -ItemType Directory -Force -Path 'runtimes\\okbeast' | Out-Null; Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $zip; $h=(Get-FileHash $zip -Algorithm SHA256).Hash.ToLower(); if($h -ne '${okbWin.sha256}'){ Remove-Item $zip -Force; throw 'SHA-256 mismatch!' }; Expand-Archive -Force -Path $zip -DestinationPath 'runtimes\\okbeast'; Remove-Item $zip -Force; Write-Host 'Thanh cong! OpenKumiteBeast v0.2.0 (BR2 & BR3 + F1 3D Model Viewer) da san sang trong runtimes\\okbeast' -ForegroundColor Green"
pause
`;
fs.writeFileSync(path.join(STAGE_DIR, 'Install-OpenKumiteBeast-v0.2.0.bat'), installOkBeastBat.replace(/\n/g, '\r\n'), 'utf8');

const openAndSyncModelsBat = `@echo off
cd /d "%~dp0"
title Mo The Models Resource & Dong Bo Vao Bloody Roar 5-in-1
if not exist models mkdir models
if "%~1"=="--sync-only" goto DO_SYNC
echo ============================================================================
echo   DONG BO MODEL 3D TU THE MODELS RESOURCE VAO GAME (TRINH DUYET CUA BAN)
echo ============================================================================
echo Trinh duyet mac dinh tren may ban (da dang nhap models.spriters-resource.com)
echo se mo 3 trang asset Bloody Roar. Hay bam Download cac goi .zip ban muon,
echo sau do quay lai cua so nay nhan phim bat ky de tu dong nap vao thu muc models\\.
start "" "https://models.spriters-resource.com/playstation/bloodyroar/"
start "" "https://models.spriters-resource.com/gamecube/bloodyroarprimalfury/"
start "" "https://models.spriters-resource.com/playstation_2/bloodyroar4/"
echo.
pause
:DO_SYNC
echo Dang quet thu muc Downloads va copy cac goi .zip Bloody Roar vao models\\...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$dl = [Environment]::GetFolderPath('UserProfile') + '\\Downloads'; $copied = 0; if (Test-Path $dl) { Get-ChildItem -Path $dl -File -Include *.zip,*.glb,*.gltf,*.dae,*.obj -Recurse -Depth 1 | Where-Object { $_.Name -match 'bloody|yugo|alice|long|uriko|bakuryu|shenlong|gado|stun|jenny|busuzima|shina|marvel|xion|kohryu|uranus|cronos|ganesha|nagi|reiji|ryoho|mana|fang|mitsuko|greg|fox' } | ForEach-Object { Copy-Item $_.FullName -Destination 'models\\' -Force; $copied++ } }; try { $r = Invoke-RestMethod -Method Post -Uri 'http://localhost:8080/api/models/sync-downloads' -ContentType 'application/json' -Body '{}' -TimeoutSec 3; Write-Host ('Da dong bo qua API server: ' + $r.importedCount + ' goi model') -ForegroundColor Green } catch { Write-Host ('Da copy ' + $copied + ' file vao thu muc models\\. Hay mo Launcher de su dung.') -ForegroundColor Cyan }"
pause
`;
fs.writeFileSync(
  path.join(STAGE_DIR, 'Open-And-Sync-ModelsResource.bat'),
  openAndSyncModelsBat.replace(/\n/g, '\r\n'),
  'utf8'
);

const playSh = `#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Can Node.js 20+ de chay Bloody Roar 5-in-1 Portable Launcher."
  exit 1
fi
mkdir -p games runtimes data models
(sleep 2 && (xdg-open "http://localhost:8080" >/dev/null 2>&1 || open "http://localhost:8080" >/dev/null 2>&1 || true)) &
exec node launcher-core.cjs
`;
fs.writeFileSync(path.join(STAGE_DIR, 'play-linux.sh'), playSh, 'utf8');
fs.chmodSync(path.join(STAGE_DIR, 'play-linux.sh'), 0o755);

fs.writeFileSync(
  path.join(STAGE_DIR, 'games', 'BO_DIA_GAME_VAO_DAY.txt'),
  [
    'DAT FILE GAME BLOODY ROAR CUA BAN VAO THU MUC NAY (BYOD - KHONG BAO GOM ROM BAN QUYEN):',
    '- Bloody Roar (PS1): SCUS-94199 (.bin/.cue/.iso)',
    '- Bloody Roar II (PS1 Redump): SLES-01722 (EUR), SCUS-94424 (USA), SLPS-01842 (JPN)',
    '- Bloody Roar 2 Arcade (Sony ZN-1 cho BloodyRoar2-gym): bldyror2.zip',
    '- Bloody Roar 3 (PS2): SLUS-20212 / SLES-50369',
    '- Bloody Roar: Primal Fury / Extreme (GameCube/Xbox): GBRJ18 / GBRP18 / default.xbe',
    '- Bloody Roar 4 (PS2): SLUS-20751',
    '',
  ].join('\n'),
  'utf8'
);

fs.writeFileSync(
  path.join(STAGE_DIR, 'runtimes', 'README.txt'),
  [
    'Thu muc chua cac Runtime ma nguon mo chinh thuc (tai theo yeu cau co kiem tra SHA-256):',
    '1. runtimes/br2-recomp/       -> BloodyRoar2Recomp v0.7.1 (PS1 Static Recomp C/Vulkan/OpenGL)',
    '2. runtimes/okbeast/          -> OpenKumiteBeast v0.2.0 (Rust + wgpu cho BR2 & BR3 + F1 3D Model Viewer)',
    '3. runtimes/okbeast-web/      -> OpenKumiteBeast v0.2.0 WebAssembly + WebRTC Netplay',
    '4. runtimes/brextreme-recomp/ -> BloodyRoarExtremeRecomp v1.0.5 (Xbox XBE Static Recomp C++)',
    '5. runtimes/br2-gym/          -> BloodyRoar2-gym v0.1.3 (Rust Sony ZN-1 runtime + HTTP :8765 + MCP)',
    '6. runtimes/sculta/           -> Sculta v0.4.7 Procedural 3D CAD (GPL-3.0, tai on-demand)',
    '7. DuckStation / PCSX2 / Dolphin / xemu (gia lap du phong neu can).',
    '',
  ].join('\n'),
  'utf8'
);

fs.writeFileSync(
  path.join(STAGE_DIR, 'models', 'README.txt'),
  'Thu muc luu tru model 3D tuy chinh (.glb / .gltf / .zip) va tai tu Sketchfab API.\n',
  'utf8'
);

fs.writeFileSync(path.join(STAGE_DIR, 'data', '.keep'), '', 'utf8');

fs.writeFileSync(
  path.join(STAGE_DIR, 'README-VI.txt'),
  [
    'BLOODY ROAR 5-IN-1 HYBRID ONLINE LAUNCHER (PORTABLE v1.0.0)',
    '=============================================================',
    '1. Windows 10/11: Nhan dup vao "Play-BloodyRoar.bat" (hoac "BloodyRoar-Launcher.vbs" de mo khong hien cua so CMD).',
    '   Muon tao shortcut ngoai Desktop: chay "Play-BloodyRoar.bat --shortcut".',
    '2. Linux / macOS: Chay "./play-linux.sh".',
    '3. Bo dia game hop phap cua ban (.bin/.cue/.iso/.gcm/.xbe hoac bldyror2.zip) vao thu muc "games/".',
    '4. Trong giao dien Launcher, mo tab "Recomp v0.7.1 & Gym" de:',
    '   - Cai BloodyRoar2Recomp v0.7.1 & BloodyRoar2-gym v0.1.3 chi voi 1 click (co kiem tra SHA-256).',
    '   - Chon Preset do hoa (Authentic / Enhanced HD 16:9 / Tournament Netplay / Turbo 120Hz), PGXP, Vulkan/OpenGL.',
    '   - Chay giao dien Recomp-UI (--launcher), vao thang tran (--no-launcher), hoac dieu khien RL Gym API.',
    '',
  ].join('\n'),
  'utf8'
);

console.log(`[4/4] Compressing ${ZIP_NAME} and generating SHA256SUMS.txt...`);
const zipEntries = {};
function collectZipFiles(dirPath, prefix) {
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const abs = path.join(dirPath, entry.name);
    const rel = path.posix.join(prefix, entry.name);
    if (entry.isDirectory()) {
      collectZipFiles(abs, rel);
    } else if (entry.isFile()) {
      zipEntries[rel] = fs.readFileSync(abs);
    }
  }
}
collectZipFiles(STAGE_DIR, STAGE_NAME);

const zipBytes = zipSync(zipEntries, { level: 6 });
fs.writeFileSync(ZIP_PATH, zipBytes);

const zipSha = crypto.createHash('sha256').update(zipBytes).digest('hex');
const cjsSha = crypto.createHash('sha256').update(fs.readFileSync(path.join(STAGE_DIR, 'launcher-core.cjs'))).digest('hex');
fs.writeFileSync(
  SHA_PATH,
  `${zipSha}  ${ZIP_NAME}\n${cjsSha}  ${STAGE_NAME}/launcher-core.cjs\n`,
  'utf8'
);

console.log(`Portable package ready: ${ZIP_PATH} (${(zipBytes.byteLength / 1024 / 1024).toFixed(2)} MB)`);
console.log(`SHA-256 (${ZIP_NAME}): ${zipSha}`);
