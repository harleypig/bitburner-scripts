// The scripts must not gain type errors against the game's API definitions.
//
// Upstream's scripts already have several hundred, recorded in
// typecheck-baseline.json. The test fails on any error not in that baseline,
// and on a baseline entry that no longer occurs, so the baseline only ever
// describes what is really there.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { relative } from 'node:path';
import { test } from 'node:test';

import { GAME_TAG, repoDir } from './lib/game-source.mjs';
import { baselineFile, countByKind, fixtureFile, typeErrors } from './lib/typecheck.mjs';

const fixture = relative(repoDir, fixtureFile);
const errors = typeErrors();
const scriptErrors = errors.filter((error) => error.file !== fixture);
const baseline = JSON.parse(readFileSync(baselineFile, 'utf8'));

test('the compiler sees the game types and reports a known error', () => {
    assert.deepEqual(
        errors.filter((error) => error.file === fixture).map(({ line, code, message }) => `${line} ${code} ${message}`),
        ["6 TS2345 Argument of type 'number' is not assignable to parameter of type 'string'."],
    );
});

test(`scripts have no new type errors against Bitburner ${GAME_TAG}`, () => {
    const counts = countByKind(scriptErrors);

    // Report each new error with its line, which the baseline key leaves out.
    const added = Object.keys(counts)
        .filter((key) => counts[key] > (baseline[key] ?? 0))
        .flatMap((key) =>
            scriptErrors
                .filter(({ file, code, message }) => `${file}: ${code}: ${message}` === key)
                .map(({ file, line, code, message }) => `${file}:${line} ${code} ${message}`)
                .concat(`  (${counts[key]} now, ${baseline[key] ?? 0} in the baseline)`),
        );

    assert.deepEqual(added, [], 'type errors that are not in the baseline');
});

test('the baseline lists no error that has gone away', () => {
    const counts = countByKind(scriptErrors);
    const stale = Object.keys(baseline).filter((key) => (counts[key] ?? 0) < baseline[key]);

    assert.deepEqual(stale, [], 'fixed errors still in the baseline; run "npm run typecheck:update" in tests/');
});
