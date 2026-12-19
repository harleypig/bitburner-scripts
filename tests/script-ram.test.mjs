// Measures our scripts' static RAM with the game's own calculator, so RAM
// is checked rather than estimated. The calculator charges by name:
// any identifier that matches an ns function anywhere in the API (a local
// function called `attempt` is ns.codingcontract.attempt, 10 GB) is
// charged, so a rename can cost or save gigabytes.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { test } from 'node:test';

import { scriptRam } from './lib/game-ram.mjs';
import { repoDir } from './lib/game-source.mjs';
import { scriptFiles } from './lib/scripts.mjs';

// GB one thread of each of our scripts may cost, each pinned at what it
// costs now: lower one when a change saves RAM. Raising one is a decision,
// and for the darknet scripts a constrained one: the smallest darknet server
// has 16 GB and up to 1 GB of it blocked (src/DarkNet/effects/ramblock.ts
// getRamBlock).
const RAM_BUDGET = {
    'minder.js': 3.85,
    'bin/darknet-crawler.js': 6,
    'bin/netmap.js': 2.35,
    'bin/refresh-network.js': 4.1,
    'workers/auto-backdoor.js': 2.4,
    'workers/darknet-loot.js': 4.05,
    'workers/darknet-free-ram.js': 2.6,
    'workers/darknet-phish.js': 3.6,
    'workers/darknet-stasis.js': 13.65,
    'workers/darknet-migrate.js': 5.6,
    'tools/delete-scripts.js': 2.6,
    'tools/set-aliases.js': 1.6,
};

// Our scripts are minder.js and every script in these folders; lib/ and
// data/ hold modules, which are measured through the scripts importing them.
const OWN_SCRIPT_FOLDERS = ['bin', 'workers', 'tools'];

const SMALLEST_SERVER_RAM = 16;
const SMALLEST_SERVER_MAX_BLOCK = 1;

const ownScripts = scriptFiles()
    .map((file) => relative(repoDir, file).split(sep).join('/'))
    .filter((path) => path === 'minder.js' || OWN_SCRIPT_FOLDERS.includes(path.split('/')[0]));

test('our scripts are found, and each has a RAM budget and each budget a script', () => {
    assert.ok(ownScripts.includes('minder.js'), 'minder.js was not found');
    assert.deepEqual(ownScripts.toSorted(), Object.keys(RAM_BUDGET).toSorted());
});

const measured = {};

for (const script of Object.keys(RAM_BUDGET)) measured[script] = (await scriptRam(script)).cost;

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
    // Comment lines skipped: lib/darknet.js quotes an import in one.
    const imports = [...code.matchAll(/^(?!\s*(?:\/\/|\/?\*))[^\n]*?\bfrom\s+'(\.\.?\/[^']+)'/gm)].map(([, path]) =>
        join(dirname(script), path),
    );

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

// The check above passes vacuously if either walk, the calculator's or
// sourceWithImports', stops following imports. Some script must be charged
// for an ns function that only a file it imports calls.
test('the RAM walks follow imports: a script is charged for an ns call only an import makes', async () => {
    const importOnly = [];

    for (const script of Object.keys(RAM_BUDGET)) {
        const own = readFileSync(join(repoDir, script), 'utf8');
        const source = sourceWithImports(script);
        const { entries } = await scriptRam(script);

        for (const { type, name } of entries) {
            const call = new RegExp(`\\bns\\.${name.replaceAll('.', '\\.')}\\b`);

            if (type === 'fn' && !call.test(own) && call.test(source)) importOnly.push(`${script}: ${name}`);
        }
    }

    assert.notDeepEqual(importOnly, [], 'no script is charged for an ns call made only in a file it imports');
});

test('the crawler, the looter and one phishing thread fit the smallest darknet server', () => {
    const unblocked = SMALLEST_SERVER_RAM - SMALLEST_SERVER_MAX_BLOCK;
    const total =
        measured['bin/darknet-crawler.js'] + measured['workers/darknet-loot.js'] + measured['workers/darknet-phish.js'];

    assert.ok(total <= unblocked, `${total} GB needed, ${unblocked} GB unblocked`);
});

test("NETMAP_HOME_RAM is minder's, the map's and the refresher's measured RAM together", async () => {
    const { NETMAP_HOME_RAM, NETMAP_SCRIPT, REFRESHER_SCRIPT } = await import(join(repoDir, 'data', 'settings.js'));
    const total = measured['minder.js'] + measured[NETMAP_SCRIPT] + measured[REFRESHER_SCRIPT];

    // Rounded to hundredths of a GB: the sum carries float error.
    assert.equal(NETMAP_HOME_RAM, Math.round(total * 100) / 100);
});

// The calculator resolves imports itself, and differently from the game's
// module loader: it fails on `export { name } from '../x.js'`, which the
// loader accepts, and the game then refuses to run the script.
test("the game's RAM calculator accepts every script", async () => {
    const refused = [];

    for (const file of scriptFiles()) {
        const script = relative(repoDir, file);

        await scriptRam(script).catch((error) => refused.push(error.message));
    }

    assert.deepEqual(refused, []);
});
