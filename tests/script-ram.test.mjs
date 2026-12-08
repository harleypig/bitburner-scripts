// Measures the darknet scripts' static RAM with the game's own calculator,
// so RAM is checked rather than estimated. The calculator charges by name:
// any identifier that matches an ns function anywhere in the API (a local
// function called `attempt` is ns.codingcontract.attempt, 10 GB) is
// charged, so a rename can cost or save gigabytes.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { scriptRam } from './lib/game-ram.mjs';
import { repoDir } from './lib/game-source.mjs';

// GB one thread of each script may cost. Raising one is a decision: the
// smallest darknet server has 16 GB and up to 1 GB of it blocked
// (src/DarkNet/effects/ramblock.ts getRamBlock).
const RAM_BUDGET = {
    'darknet-crawler.js': 6.5,
    'darknet-loot.js': 5.2,
    'darknet-phish.js': 3.6,
    'darknet-stasis.js': 13.7,
    'darknet-migrate.js': 5.6,
};

for (const [script, budget] of Object.entries(RAM_BUDGET)) {
    test(`${script} costs at most ${budget} GB`, async () => {
        const { cost, entries } = await scriptRam(script);
        const breakdown = entries.map((e) => `${e.name} ${e.cost}`).join(', ');

        assert.ok(cost <= budget, `${script} costs ${cost} GB: ${breakdown}`);
    });
}

/** The script's text and that of every repository file it imports, in turn. */
function sourceWithImports(script, seen = new Set()) {
    if (seen.has(script)) return '';

    seen.add(script);

    const code = readFileSync(join(repoDir, script), 'utf8');
    const imports = [...code.matchAll(/from\s+'\.\/([^']+)'/g)].map(([, path]) => join(dirname(script), path));

    return [code, ...imports.map((path) => sourceWithImports(path, seen))].join('\n');
}

for (const script of Object.keys(RAM_BUDGET)) {
    test(`${script} is charged only for ns functions it calls`, async () => {
        const source = sourceWithImports(script);
        const { entries } = await scriptRam(script);
        const phantom = entries
            .filter((e) => e.type === 'fn')
            .map((e) => e.name)
            .filter((name) => !new RegExp(`\\bns\\.${name.replaceAll('.', '\\.')}\\b`).test(source));

        assert.deepEqual(phantom, [], 'a name in the script matches these ns functions; rename it');
    });
}
