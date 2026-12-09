// The fix config's top-level `files` pattern and biome.json's upstream
// override both list our own scripts, and nothing ties them together. If the
// fix config misses one of ours, its formatting goes unfixed and the check
// config fails the commit; if it takes in one of upstream's, it rewrites a
// file we must never touch. Every script is classified from biome.json and
// checked against the pattern, so a new script needs no change here.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { test } from 'node:test';

import { repoDir } from './lib/game-source.mjs';
import { scriptFiles } from './lib/scripts.mjs';

/** The fix config's `files` pattern, as the RegExp pre-commit's re.search amounts to. */
function fixFilesPattern() {
    const yaml = readFileSync(join(repoDir, '.pre-commit-config-fix.yaml'), 'utf8');
    const line = yaml.match(/^files:[ \t]*(.*)$/m);

    assert.ok(line, '.pre-commit-config-fix.yaml has no top-level files: line');

    const value = line[1].trim();

    // A quoted or block scalar would need YAML unescaping this does not do.
    assert.match(value, /^[^'"|>]/, `files: is not a plain scalar, which this test cannot read: ${value}`);

    return new RegExp(value);
}

/**
 * One Biome include glob as a RegExp over a repo-relative path. Handles only
 * the forms biome.json uses: literal segments, `*` within a segment and a
 * whole `**` segment. A glob without a leading `**` is anchored at the root.
 */
function globToRegExp(glob) {
    if (/[?[\]{}\\]/.test(glob)) throw new Error(`biome.json glob uses a form this test cannot match: ${glob}`);

    const segments = glob.split('/').map((segment) => {
        if (segment === '**') return '(?:[^/]+/)*';

        if (segment.includes('**')) throw new Error(`biome.json glob uses ** inside a segment: ${glob}`);

        return `${segment.replace(/[.+^$()|]/g, '\\$&').replaceAll('*', '[^/]*')}/`;
    });

    return new RegExp(`^${segments.join('').slice(0, -1)}$`);
}

/** The includes of biome.json's override that turns the formatter off: upstream's scripts. */
function upstreamIncludes() {
    const biome = JSON.parse(readFileSync(join(repoDir, 'biome.json'), 'utf8'));
    const overrides = (biome.overrides ?? []).filter((o) => o.formatter?.enabled === false);

    assert.equal(overrides.length, 1, 'expected exactly one biome.json override with the formatter disabled');

    return overrides[0].includes.map((glob) => {
        const negated = glob.startsWith('!');

        return { glob, negated, regexp: globToRegExp(negated ? glob.slice(1) : glob) };
    });
}

/** Whether Biome's override covers the path: the last include that matches decides. */
function isUpstream(path, includes) {
    let covered = false;

    for (const { negated, regexp } of includes) if (regexp.test(path)) covered = !negated;

    return covered;
}

const pattern = fixFilesPattern();
const includes = upstreamIncludes();
const scripts = scriptFiles().map((file) => relative(repoDir, file).split(sep).join('/'));
const own = scripts.filter((path) => !isUpstream(path, includes));
const upstream = scripts.filter((path) => isUpstream(path, includes));

test('scripts of both kinds are found, so the checks below are not vacuous', () => {
    assert.ok(own.length > 0, 'no script is outside the upstream override in biome.json');
    assert.ok(upstream.length > 0, 'no script is inside the upstream override in biome.json');
});

test("every script Biome formats is in the fix config's files pattern", () => {
    const missed = own.filter((path) => !pattern.test(path));

    assert.deepEqual(
        missed,
        [],
        'these are ours in biome.json (negated in the upstream override) but not in the files: pattern of ' +
            '.pre-commit-config-fix.yaml: add them to that pattern, or remove their negated entry from biome.json',
    );
});

test("no upstream script is in the fix config's files pattern", () => {
    const taken = upstream.filter((path) => pattern.test(path));

    assert.deepEqual(
        taken,
        [],
        "these are upstream's in biome.json but match the files: pattern of .pre-commit-config-fix.yaml: " +
            'remove them from that pattern, or add a negated entry for them to biome.json if they are ours',
    );
});
