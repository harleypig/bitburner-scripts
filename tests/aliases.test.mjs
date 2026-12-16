// Checks the suggested aliases in data/aliases.js against our scripts and
// the game's rule for an alias name, and drives tools/set-aliases.js under
// Node with a fake `ns` that records its `ns.ui.alias` calls. Whether the
// game then sets the aliases can only be seen in the game.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { test } from 'node:test';

import { gameSourceDir, repoDir } from './lib/game-source.mjs';
import { scriptFiles } from './lib/scripts.mjs';

const { ALIASES } = await import(join(repoDir, 'data', 'aliases.js'));
const { main } = await import(join(repoDir, 'tools', 'set-aliases.js'));

// The scripts a person runs by hand: minder.js, and every script in these
// folders. workers/, lib/ and data/ get no alias.
const ALIASED_FOLDERS = ['bin', 'tools'];

const aliasedScripts = scriptFiles()
    .map((file) => relative(repoDir, file).split(sep).join('/'))
    .filter((path) => path === 'minder.js' || ALIASED_FOLDERS.includes(path.split('/')[0]));

// Every command goes home first, so it works from any server.
const commandForm = /^home; run \/(\S+\.js)(?: |$)/;

/** The script a list command runs, from `home; run /<path>` and any arguments. */
const scriptOf = (command) => commandForm.exec(command)?.[1];

/**
 * A regular expression literal assigned to `name` in a game source file.
 * @param {string} file under the game's src/
 * @param {string} name
 */
function gameRegex(file, name) {
    const text = readFileSync(join(gameSourceDir(), 'src', file), 'utf8');
    const match = new RegExp(`const ${name} = /(.+)/(\\w*);`).exec(text);

    assert.ok(match, `${name} was not found in src/${file}`);

    return new RegExp(match[1], match[2]);
}

// src/Alias.ts says what an alias name may hold; ns.ui.alias throws on any
// other.
const aliasRegex = gameRegex('Alias.ts', 'aliasRegex');

test('every alias line runs a script that exists and needs an alias, and every such script has one', () => {
    assert.ok(aliasedScripts.includes('minder.js'), 'minder.js was not found');

    const otherForm = ALIASES.filter(([, command]) => !commandForm.test(command));

    assert.deepEqual(otherForm, [], 'these lines are not `home; run /<path>`');

    const listed = ALIASES.map(([, command]) => scriptOf(command));
    const unknown = ALIASES.filter(([, command]) => !aliasedScripts.includes(scriptOf(command)));
    const missing = aliasedScripts.filter((script) => !listed.includes(script));

    assert.deepEqual(unknown, [], 'these lines name no script of minder.js, bin/ or tools/');
    assert.deepEqual(missing, [], 'these scripts have no alias line');
});

test('every alias line is a name the game accepts, used once, and says what it is for', () => {
    const names = ALIASES.map(([name]) => name);

    assert.deepEqual(names, [...new Set(names)], 'a name is used twice');

    for (const [name, , about] of ALIASES) {
        assert.match(name, new RegExp(`^${aliasRegex.source}$`), `the game refuses the name ${name}`);
        assert.ok(typeof about === 'string' && about.length > 0, `${name} says nothing about what it is for`);
    }
});

test('set-aliases.js sets every alias in the list once, in order, as a normal alias', async () => {
    const calls = [];
    const printed = [];

    await main({
        ui: { alias: (...args) => calls.push(args) },
        tprint: (message) => printed.push(message),
    });

    assert.deepEqual(
        calls.map(([name, command]) => [name, command]),
        ALIASES.map(([name, command]) => [name, command]),
    );

    for (const [name, , isGlobal] of calls) assert.ok(!isGlobal, `${name} was set as a global alias`);

    assert.deepEqual(printed, [`INFO: Set ${ALIASES.length} alias(es): ${ALIASES.map(([name]) => name).join(', ')}.`]);
});
