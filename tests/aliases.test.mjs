// Checks the suggested aliases in data/aliases.js against our scripts, and
// drives tools/set-aliases.js under Node with a fake `ns` and a fake
// Terminal. What it types is read back with the regular expressions the
// game's own Terminal parses a command line with, taken from the game's
// source, so a line the game would misread fails here. Whether the game then
// sets the aliases can only be seen in the game.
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

/** The script a list command runs, from `run /<path>` and any arguments. */
const scriptOf = (command) => /^run \/(\S+\.js)(?: |$)/.exec(command)?.[1];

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

// src/Terminal/Parser.ts splits a line into commands, then each command into
// arguments; src/Alias.ts says what an alias name may hold.
const commandRegex = gameRegex('Terminal/Parser.ts', 'commandRegex');
const argDetection = gameRegex('Terminal/Parser.ts', 'argDetection');
const aliasRegex = gameRegex('Alias.ts', 'aliasRegex');
const declaration = new RegExp(`^(${aliasRegex.source})=(.+)$`);

/** As src/utils/helpers/string.ts trimQuotes. */
function trimQuotes(value) {
    if (value.length < 2 || value.at(0) !== value.at(-1)) return value;

    return value.at(0) === "'" || value.at(0) === '"' ? value.slice(1, -1) : value;
}

/**
 * The aliases a typed line sets, as the game parses it: one
 * `alias name=value` argument per command (src/Terminal/commands/alias.ts).
 * @param {string} line
 * @returns {Map<string, string>}
 */
function aliasesSetBy(line) {
    const set = new Map();
    const commands = line
        .match(commandRegex)
        .map((command) => command.trim())
        .filter(Boolean);

    for (const command of commands) {
        const args = command.match(argDetection);

        assert.equal(args.length, 2, `not one alias declaration: ${command}`);
        assert.equal(args[0], 'alias', `not an alias command: ${command}`);

        const parts = declaration.exec(trimQuotes(args[1]));

        assert.ok(parts, `the game would refuse: ${command}`);
        set.set(parts[1], trimQuotes(parts[2]).trim());
    }

    return set;
}

test('every alias line runs a script that exists and needs an alias, and every such script has one', () => {
    assert.ok(aliasedScripts.includes('minder.js'), 'minder.js was not found');

    const listed = ALIASES.map(([, command]) => scriptOf(command));
    const unknown = ALIASES.filter(([, command]) => !aliasedScripts.includes(scriptOf(command)));
    const missing = aliasedScripts.filter((script) => !listed.includes(script));

    assert.deepEqual(unknown, [], 'these lines name no script of minder.js, bin/ or tools/');
    assert.deepEqual(missing, [], 'these scripts have no alias line');
});

test('every alias line is a name the game accepts, used once, a command, and what it is for', () => {
    const names = ALIASES.map(([name]) => name);

    assert.deepEqual(names, [...new Set(names)], 'a name is used twice');

    for (const [name, command, about] of ALIASES) {
        assert.match(name, new RegExp(`^${aliasRegex.source}$`), `the game refuses the name ${name}`);
        assert.ok(!command.includes('"'), `${name}: a command may not hold a double quote`);
        assert.ok(typeof about === 'string' && about.length > 0, `${name} says nothing about what it is for`);
    }
});

/**
 * Installs a fake Terminal input as the page's `document` for one test,
 * with React handlers that record what is submitted, as behaviour-m's does.
 * @param {import('node:test').TestContext} t
 * @param {'idle' | 'busy' | 'missing'} state
 */
function fakeTerminal(t, state) {
    const typed = [];
    const input = { value: '', disabled: state === 'busy' };

    // onChange re-renders and replaces the handlers; Enter submits the value
    // the handlers' own render saw (src/Terminal/ui/TerminalInput.tsx).
    const render = (value) => {
        input.__reactProps$abc = {
            onChange: ({ target }) => render(target.value),
            onKeyDown: ({ key }) => {
                if (key === 'Enter' && value !== '') typed.push(value);
            },
        };
    };

    render('');
    globalThis.document = {
        getElementById: (id) => (state !== 'missing' && id === 'terminal-input' ? input : null),
    };
    t.after(() => {
        delete globalThis.document;
    });

    return typed;
}

/** Runs set-aliases.js's main; returns what it printed. */
async function runSetAliases() {
    const printed = [];

    await main({ tprint: (message) => printed.push(message) });

    return printed;
}

test('set-aliases.js types one alias command per line of the list, which sets each alias', async (t) => {
    const typed = fakeTerminal(t, 'idle');
    const printed = await runSetAliases();

    assert.equal(typed.length, 1, 'all the aliases go on one line');
    assert.deepEqual(aliasesSetBy(typed[0]), new Map(ALIASES.map(([name, command]) => [name, command])));
    assert.match(printed.join('\n'), new RegExp(`INFO: Typed ${ALIASES.length} alias`));
});

// typeCommand also refuses a busy or missing Terminal, so the reason printed
// is what shows set-aliases.js checked first.
for (const [state, reason] of [
    ['busy', 'busy'],
    ['missing', 'not showing'],
]) {
    test(`set-aliases.js types nothing, and says why, when the Terminal is ${state}`, async (t) => {
        const typed = fakeTerminal(t, state);
        const printed = await runSetAliases();

        assert.deepEqual(typed, []);
        assert.match(printed.join('\n'), new RegExp(`WARNING: No aliases were set: the Terminal is ${reason}\\.`));
    });
}
