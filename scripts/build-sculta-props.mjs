#!/usr/bin/env node
// Build arena stage props from Sculta-Pipe sources (assets/sculta/*.sculta)
// into public/models/arena/<stage>.glb + previews/<stage>.png.
//
// Sculta (https://github.com/wrong-nebula/sculta) is GPL-3.0 and is NOT vendored
// in this repo. Point SCULTA_BIN at a local binary, or let the launcher install it
// (runtimes/sculta/), or fall back to `npx -y -p sculta-3d@0.4.7 sculta`.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC_DIR = path.join(ROOT, 'assets', 'sculta');
const OUT_DIR = path.join(ROOT, 'public', 'models', 'arena');
const PREVIEW_DIR = path.join(OUT_DIR, 'previews');
const exe = process.platform === 'win32' ? 'sculta.exe' : 'sculta';

function resolveSculta() {
  const candidates = [
    process.env.SCULTA_BIN,
    path.join(ROOT, 'runtimes', 'sculta', exe),
    path.join(os.homedir(), 'sculta', exe),
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return { cmd: c, pre: [] };
  }
  return { cmd: process.platform === 'win32' ? 'npx.cmd' : 'npx', pre: ['-y', '-p', 'sculta-3d@0.4.7', 'sculta'] };
}

const only = process.argv.slice(2);
const sculta = resolveSculta();
fs.mkdirSync(PREVIEW_DIR, { recursive: true });

const sources = fs
  .readdirSync(SRC_DIR)
  .filter((f) => f.endsWith('.sculta'))
  .filter((f) => only.length === 0 || only.some((o) => f.includes(o)));

const report = [];
for (const file of sources) {
  const stem = file.replace(/\.sculta$/, '');
  const out = path.join(OUT_DIR, `${stem}.glb`);
  const png = path.join(PREVIEW_DIR, `${stem}.png`);
  const args = [...sculta.pre, 'eval', '--scene', '--out', out, '--render', png, '--view', 'iso', '--size', '720', path.join(SRC_DIR, file)];
  console.log(`[sculta] ${file} -> ${path.relative(ROOT, out)}`);
  const log = execFileSync(sculta.cmd, args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const head = log.split('\n').find((l) => l.startsWith('OK')) || '';
  if (!head) throw new Error(`Sculta failed for ${file}:\n${log}`);
  report.push({ stage: stem, glb: `/models/arena/${stem}.glb`, preview: `/models/arena/previews/${stem}.png`, bytes: fs.statSync(out).size, summary: head.trim() });
}

const manifestPath = path.join(OUT_DIR, 'manifest.json');
const prev = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : { props: [] };
const byStage = new Map((prev.props || []).map((p) => [p.stage, p]));
for (const r of report) byStage.set(r.stage, r);
fs.writeFileSync(
  manifestPath,
  JSON.stringify({ generator: 'sculta 0.4.7 (GPL-3.0 tool; generated geometry belongs to this project)', props: [...byStage.values()] }, null, 2) + '\n'
);
console.log(`[sculta] built ${report.length} stage prop set(s)`);
