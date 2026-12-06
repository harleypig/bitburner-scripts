// Rewrites the type-check baseline to the errors the scripts have right now.
// Run it (npm run typecheck:update) after fixing errors or after pulling
// upstream changes, and review the diff before committing it.
import { writeFileSync } from 'node:fs';
import { relative } from 'node:path';
import { repoDir } from './lib/game-source.mjs';
import { baselineFile, countByKind, fixtureFile, typeErrors } from './lib/typecheck.mjs';

const fixture = relative(repoDir, fixtureFile);
const counts = countByKind(typeErrors().filter((error) => error.file !== fixture));

writeFileSync(baselineFile, `${JSON.stringify(counts, null, 4)}\n`);

console.log(`Wrote ${Object.values(counts).reduce((sum, count) => sum + count, 0)} known errors to ${baselineFile}`);
