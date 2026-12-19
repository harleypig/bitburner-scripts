// Drives lib/config.js under Node with a fake `ns`: the config file and the
// command line overriding argsSchema defaults, what a bad override says,
// and the --help text. ns.flags is faked the way the game's `arg` library
// parses (src/NetscriptFunctions/Flags.ts); whether the game prints the
// same can only be seen in the game.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { test } from 'node:test';

import { repoDir } from './lib/game-source.mjs';
import { scriptFiles } from './lib/scripts.mjs';

const { getConfiguration, log } = await import(join(repoDir, 'lib', 'config.js'));

const SCRIPT = 'bin/example.js';
const CONFIG_FILE = `${SCRIPT}.config.txt`;

const SOURCE = `const argsSchema = [
    ['interval', 5000], // Milliseconds between loops
    // Described above
    // over two lines
    ['name', 'joe'],
    ['quiet', false],
];
`;

/** @type {[string, string | number | boolean][]} */
const SCHEMA = [
    ['interval', 5000],
    ['name', 'joe'],
    ['quiet', false],
];

/**
 * Parses args as the game's ns.flags does: an unknown option or a missing
 * value throws, a boolean takes no value, a number is Number() of its value.
 * As in the `arg` library, `--name=value` gives a value inline, `-ab` is
 * `-a -b`, and everything after `--` is positional.
 */
function flags(schema, args) {
    const options = Object.fromEntries(schema);
    const rest = [];

    for (let i = 0; i < args.length; i++) {
        if (args[i] === '--') {
            rest.push(...args.slice(i + 1));
            break;
        }

        if (typeof args[i] !== 'string' || !args[i].startsWith('-')) {
            rest.push(args[i]);
            continue;
        }

        const given = args[i].startsWith('--') ? [args[i]] : [...args[i].slice(1)].map((letter) => `-${letter}`);

        for (const option of given) {
            const [written, inline] = option.split(/=(.*)/, 2);
            const name = written.replace(/^--?/, '');

            if (!(name in options)) throw new Error(`unknown or unexpected option: ${written}`);

            const fallback = options[name];

            if (typeof fallback === 'boolean') {
                options[name] = true;
                continue;
            }

            if (inline === undefined && i + 1 >= args.length) throw new Error(`option requires argument: ${written}`);

            const value = inline ?? args[++i];

            options[name] = typeof fallback === 'number' ? Number(value) : String(value);
        }
    }

    return { ...options, _: rest };
}

/**
 * A fake `ns` for one run of `script` with `args` and the files given.
 * @param {(string | number | boolean)[]} args
 * @param {Record<string, string>} files
 * @param {string} script
 */
function fakeNs(args = [], files = {}, script = SCRIPT) {
    const printed = [];
    const terminal = [];
    const ns = {
        args,
        getScriptName: () => script,
        read: (file) => ({ [SCRIPT]: SOURCE, ...files })[file] ?? '',
        flags: (schema) => flags(schema, args),
        print: (message) => printed.push(message),
        tprint: (message) => terminal.push(message),
    };

    return { ns, printed, terminal };
}

test('log prints to the log, to the terminal only when asked, and returns the message', () => {
    const quiet = fakeNs();
    const loud = fakeNs();

    assert.equal(log(quiet.ns, 'hello'), 'hello');
    assert.deepEqual([quiet.printed, quiet.terminal], [['hello'], []]);

    log(loud.ns, 'hello', true);
    assert.deepEqual([loud.printed, loud.terminal], [['hello'], ['hello']]);
});

test('with no config file and no arguments the defaults are returned, and nothing is said', () => {
    const { ns, printed, terminal } = fakeNs();

    assert.deepEqual(getConfiguration(ns, SCHEMA), { interval: 5000, name: 'joe', quiet: false, _: [] });
    assert.deepEqual([printed, terminal], [[], []]);
});

test('the config file overrides a default, and the command line overrides the config file', () => {
    const files = { [CONFIG_FILE]: JSON.stringify({ interval: 1000, quiet: true }) };
    const fromFile = fakeNs([], files);

    assert.deepEqual(getConfiguration(fromFile.ns, SCHEMA), { interval: 1000, name: 'joe', quiet: true, _: [] });
    assert.deepEqual(fromFile.printed, ['INFO: Options changed from their defaults: --interval 1000, --quiet true.']);
    assert.deepEqual(fromFile.terminal, []);

    const both = fakeNs(['--interval', '250', '--name', 'ann'], files);

    assert.deepEqual(getConfiguration(both.ns, SCHEMA), { interval: 250, name: 'ann', quiet: true, _: [] });
});

test('the config file may be an array of [name, value] pairs', () => {
    const { ns } = fakeNs([], { [CONFIG_FILE]: '[["name", "sue"]]' });

    assert.equal(getConfiguration(ns, SCHEMA).name, 'sue');
});

/**
 * The terminal output of a run that returned null, with the config file
 * holding `text`.
 */
function refusedConfig(text) {
    const { ns, terminal } = fakeNs([], { [CONFIG_FILE]: text });

    assert.equal(getConfiguration(ns, SCHEMA), null);
    assert.equal(terminal.length, 1);

    return terminal[0];
}

test('a config file with an unknown option is refused, and the options are named', () => {
    const said = refusedConfig('{ "speed": 10 }');

    assert.match(said, /^ERROR: bin\/example\.js\.config\.txt was not applied: "speed" is not an option/);
    assert.match(said, /the options are interval, name, quiet/);
    assert.match(said, /It holds:\n\{ "speed": 10 \}$/);
});

test('a config file that is not JSON, or not an object, is refused', () => {
    assert.match(refusedConfig('{ interval: 10 }'), /^ERROR: bin\/example\.js\.config\.txt was not applied: .*JSON/);
    assert.match(refusedConfig('42'), /was not applied: it is not a JSON object/);
});

test('a config file value of another type than its default is refused', () => {
    assert.match(refusedConfig('{ "interval": "1000" }'), /"interval" is "1000", but its default is a number/);
    assert.match(refusedConfig('{ "quiet": null }'), /"quiet" is null, but its default is a boolean/);
});

test('a command line value that is not a number is refused', () => {
    const { ns, terminal } = fakeNs(['--interval', '1m']);

    assert.equal(getConfiguration(ns, SCHEMA), null);
    assert.deepEqual(terminal, ['ERROR: Not a number: --interval.']);
});

test('an unknown command line option is refused with the help text', () => {
    const { ns, terminal } = fakeNs(['--nope']);

    assert.equal(getConfiguration(ns, SCHEMA), null);
    assert.equal(terminal.length, 1);
    assert.match(terminal[0], /^ERROR: unknown or unexpected option: --nope\nbin\/example\.js options/);
});

test('--help lists each option with its default, any config override, and its description', () => {
    const { ns, terminal } = fakeNs(['--help'], { [CONFIG_FILE]: '{ "name": "sue" }' });

    assert.equal(getConfiguration(ns, SCHEMA), null);
    assert.deepEqual(terminal[0].split('\n'), [
        'bin/example.js options, with their defaults:',
        '  --interval  5000                                      Milliseconds between loops',
        '  --name      "joe" (bin/example.js.config.txt: "sue")  Described above over two lines',
        '  --quiet     false',
        'A true/false option takes no value: naming it sets it to true, and --no-<name> sets it to false.',
        'Defaults can be overridden in bin/example.js.config.txt, as JSON: { "name": value, ... }.',
    ]);
});

// True/false options: one on by default, one off, one whose own name starts
// with no-, and two one-letter ones. Only `--no-<name>` is new syntax; the
// rest of the command line is parsed as before.
/** @type {[string, string | number | boolean][]} */
const SWITCHES = [
    ['interval', 5000],
    ['darknet', true],
    ['quiet', false],
    ['no-spread', false],
    ['v', false],
    ['w', false],
];

const SWITCH_DEFAULTS = { interval: 5000, darknet: true, quiet: false, 'no-spread': false, v: false, w: false };

/** The options returned for `args`, with the config file holding `config`. */
function switched(args, config) {
    const files = config === undefined ? {} : { [CONFIG_FILE]: JSON.stringify(config) };

    return getConfiguration(fakeNs(args, files).ns, SWITCHES);
}

test('--no-<name> turns off a true/false option that is on by default, and only the real option is reported', () => {
    const { ns, printed } = fakeNs(['--no-darknet']);

    assert.deepEqual(getConfiguration(ns, SWITCHES), { ...SWITCH_DEFAULTS, darknet: false, _: [] });
    assert.deepEqual(printed, ['INFO: Options changed from their defaults: --darknet false.']);
});

test('--no-<name> overrides a config file true', () => {
    const { ns, printed } = fakeNs(['--no-quiet'], { [CONFIG_FILE]: '{ "quiet": true }' });

    assert.deepEqual(getConfiguration(ns, SWITCHES), { ...SWITCH_DEFAULTS, _: [] });
    assert.deepEqual(printed, []);
});

test('an option named no-<name> keeps its meaning, and --no-no-<name> turns it off', () => {
    assert.deepEqual(switched(['--no-spread']), { ...SWITCH_DEFAULTS, 'no-spread': true, _: [] });
    assert.deepEqual(switched(['--no-no-spread'], { 'no-spread': true }), { ...SWITCH_DEFAULTS, _: [] });
});

test('where both <name> and no-<name> are options, --no-<name> names the real one', () => {
    const { ns } = fakeNs(['--spread', '--no-spread']);

    assert.deepEqual(
        getConfiguration(ns, [
            ['spread', true],
            ['no-spread', false],
        ]),
        { spread: true, 'no-spread': true, _: [] },
    );
});

test('of --<name> and --no-<name>, the one given last wins', () => {
    assert.equal(switched(['--darknet', '--no-darknet']).darknet, false);
    assert.equal(switched(['--no-darknet', '--darknet']).darknet, true);
    assert.equal(switched(['--quiet', '--no-quiet']).quiet, false);
    assert.equal(switched(['--no-quiet', '--quiet'], { quiet: true }).quiet, true);
});

test('which was given last is read as ns.flags reads it: --name=value, -ab, and nothing after --', () => {
    assert.equal(switched(['--no-v', '-wv']).v, true);
    assert.equal(switched(['-v', '--no-v']).v, false);
    assert.equal(switched(['--darknet', '--no-darknet=yes']).darknet, false);
    assert.deepEqual(switched(['--no-darknet', '--', '--darknet']), {
        ...SWITCH_DEFAULTS,
        darknet: false,
        _: ['--darknet'],
    });
});

test('--no-<name> for no true/false option is refused with the help text', () => {
    for (const unknown of ['--no-bogus', '--no-interval']) {
        const { ns, terminal } = fakeNs([unknown]);

        assert.equal(getConfiguration(ns, SWITCHES), null);
        assert.equal(terminal.length, 1);
        assert.match(
            terminal[0],
            new RegExp(`^ERROR: unknown or unexpected option: ${unknown}\\nbin/example\\.js options`),
        );
    }
});

test('a config file may not hold a no-<name> key', () => {
    const { ns, terminal } = fakeNs([], { [CONFIG_FILE]: '{ "no-darknet": true }' });

    assert.equal(getConfiguration(ns, SWITCHES), null);
    assert.match(terminal[0], /"no-darknet" is not an option/);
});

function readFile(path) {
    return readFileSync(join(repoDir, path), 'utf8');
}

// Our scripts are minder.js and every script in these folders.
const OWN_SCRIPT_FOLDERS = ['bin', 'workers', 'tools'];

// Each of our scripts that reads its options through getConfiguration, run
// with --help against its own source.
const configured = scriptFiles()
    .map((file) => relative(repoDir, file).split(sep).join('/'))
    .filter((path) => path === 'minder.js' || OWN_SCRIPT_FOLDERS.includes(path.split('/')[0]))
    .filter((path) => /getConfiguration\(ns, argsSchema\)/.test(readFile(path)));

test('every option of every script that uses getConfiguration has a description in --help', async () => {
    assert.ok(configured.includes('minder.js'), 'minder.js was not found');
    assert.ok(configured.includes('bin/darknet-crawler.js'), 'bin/darknet-crawler.js was not found');

    for (const script of configured) {
        const { main } = await import(join(repoDir, script));
        const terminal = [];
        const ns = {
            args: ['--help'],
            getScriptName: () => script,
            read: (file) => (file === script ? readFile(script) : ''),
            print: () => {},
            tprint: (message) => terminal.push(message),
        };

        await main(ns);

        const rows = terminal[0].split('\n').filter((line) => line.startsWith('  -'));
        const bare = rows.filter((row) => !/^ {2}--?\S+ +\S+ {2,}\S/.test(row));

        assert.ok(rows.length > 0, `${script} --help lists no option`);
        assert.deepEqual(bare, [], `${script} --help has options with no description`);
    }
});
