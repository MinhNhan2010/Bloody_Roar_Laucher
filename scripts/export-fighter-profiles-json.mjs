import fs from 'node:fs';
import { KUMITE_FIGHTERS } from '../shared/kumiteEngine.js';
import { FIGHTER_VISUAL_PROFILES } from '../shared/fighterVisualProfiles.js';

const outPath = process.argv[2] || '/tmp/br_fighter_profiles.json';
const payload = KUMITE_FIGHTERS.map((f) => ({
  id: f.id,
  name: f.name,
  beast: f.beast,
  era: f.era,
  profile: FIGHTER_VISUAL_PROFILES[f.id],
}));

fs.writeFileSync(outPath, JSON.stringify(payload, null, 2), 'utf8');
console.log(`Exported ${payload.length} fighter visual profiles to ${outPath}`);
