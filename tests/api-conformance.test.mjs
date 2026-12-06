// Every `ns.*` reference in the scripts must exist, undeprecated, in the API
// of the targeted game version.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { test } from 'node:test';

import { checkText, parseDefinitions } from './lib/api-check.mjs';
import { GAME_TAG, gameSourceDir, repoDir } from './lib/game-source.mjs';

// References that are knowingly absent from the targeted API. Each entry is
// checked to still occur, so the list cannot outlive what it excuses.
const allowed = new Map([
    ['helpers.js: ns.tFormat', 'the Bitburner 2.x fallback inside formatTime'],
    ['helpers.js: ns.namespace', 'a placeholder name in a doc comment'],
]);

const definitions = readFileSync(
    join(gameSourceDir(), 'src', 'ScriptEditor', 'NetscriptDefinitions.d.ts'), 'utf8');

const types = parseDefinitions(definitions);

/** Every script in the repo, found by walking it so a new file is covered. */
function scriptFiles(dir = repoDir) {
    return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
        const path = join(dir, entry.name);

        if (entry.isDirectory())
            return entry.name.startsWith('.') || path === join(repoDir, 'tests') ? [] : scriptFiles(path);

        return entry.name.endsWith('.js') ? [path] : [];
    });
}

test('the definitions were parsed into something worth checking against', () => {
    const ns = types.get('NS');

    assert.ok(ns?.size > 100, `expected over 100 NS members, parsed ${ns?.size}`);
    assert.equal(ns.get('singularity')?.type, 'Singularity');
    assert.ok(types.get('Singularity')?.has('hasExportGameBonus'));
});

test('the checker flags what it should, and only that', () => {
    const kinds = text => checkText(text, types).problems.map(p => `${p.kind} ${p.reference}`);

    assert.deepEqual(kinds('ns.ui.time(1)'), ['unknown ns.ui.time']);
    assert.deepEqual(kinds('ns.notARealFunction()'), ['unknown ns.notARealFunction']);
    assert.deepEqual(kinds('// if (ns.singularity.exportGameBonus())'), ['deprecated ns.singularity.exportGameBonus']);
    assert.deepEqual(kinds("run('ns.go.analysis.notReal()')"), ['unknown ns.go.analysis.notReal']);
    assert.deepEqual(kinds('ns.format.time(1); ns.go.analysis.getValidMoves(); ns.args.length; ns.getPlayer().money'), []);
});

test(`scripts only reference the Bitburner ${GAME_TAG} API`, () => {
    const files = scriptFiles();
    const found = [];
    const unusedAllowances = new Set(allowed.keys());
    let checked = 0;

    for (const file of files) {
        const name = relative(repoDir, file);
        const result = checkText(readFileSync(file, 'utf8'), types);

        checked += result.checked;

        for (const problem of result.problems) {
            const key = `${name}: ${problem.reference}`;

            if (allowed.has(key))
                unusedAllowances.delete(key);
            else
                found.push(`${name}:${problem.line} ${problem.reference} is ${problem.kind}`);
        }
    }

    // Guard against a walk or a pattern that silently reads nothing.
    assert.ok(files.length >= 40, `expected at least 40 scripts, found ${files.length}`);
    assert.ok(checked >= 1000, `expected at least 1000 references checked, got ${checked}`);

    assert.deepEqual(found, [], `references not in the ${GAME_TAG} API`);
    assert.deepEqual([...unusedAllowances], [], 'allowances that no longer match anything');
});
