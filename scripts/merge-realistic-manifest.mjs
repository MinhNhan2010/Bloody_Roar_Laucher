// Merges manifest.<shard>.json files written by scripts/blender_mpfb_realistic.py into
// public/models/realistic/manifest.json (same schema as public/models/dcc/manifest.json).
import fs from 'node:fs';
import path from 'node:path';

const dir = path.resolve(process.argv[2] || 'public/models/realistic');
const order = JSON.parse(
  fs.readFileSync(process.argv[3] || '/tmp/br_fighter_profiles.json', 'utf8').toString()
).map((f) => f.id);

const assets = [];
for (const name of fs.readdirSync(dir)) {
  if (/^manifest\..+\.json$/.test(name)) {
    assets.push(...JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')));
    fs.unlinkSync(path.join(dir, name));
  }
}
const prev = fs.existsSync(path.join(dir, 'manifest.json'))
  ? JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')).assets || []
  : [];
const byFile = new Map(prev.map((a) => [a.file, a]));
for (const a of assets) byFile.set(a.file, a);
const merged = [...byFile.values()]
  .filter((a) => fs.existsSync(path.join(dir, a.file)))
  .sort(
    (a, b) =>
      order.indexOf(a.fighterId) - order.indexOf(b.fighterId) || (a.form === 'human' ? -1 : 1)
  );

const manifest = {
  count: merged.length,
  generator: 'Blender 4.2 LTS + MPFB 2 (MakeHuman CC0 / JALdMIC CC-BY animal targets)',
  style: 'realistic',
  rig: 'BR_* 15-joint skinned armature (identity rest rotations)',
  totalBytes: merged.reduce((s, a) => s + a.sizeBytes, 0),
  assets: merged,
};
fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`[manifest] ${merged.length} realistic assets, ${(manifest.totalBytes / 1048576).toFixed(1)} MB`);
