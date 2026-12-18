// Drives tools/delete-scripts.js under Node with a fake `ns` holding a fake
// home server, to check which files it deletes and when it asks first.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { repoDir } from './lib/game-source.mjs';

const homeFiles = [
    'BruteSSH.exe',
    'daemon.js',
    'tools/delete-scripts.js',
    'git-pull.js',
    'helpers.js',
    'hackers-starting-handbook.lit',
    'old.script',
    'contract-123.cct',
    'reserve.txt',
    'stats.js',
    'Remote/hack-target.js',
    'Tasks/x.js',
    'Temp/run.js',
    'Temp/network-snapshot.txt',
    'bin/netmap.js',
    'data/game.js',
    'data/notes.txt',
    'lib/snapshot.js',
];

// What a run that deletes everything it may leaves behind, and removes.
const deletable = [
    'daemon.js',
    'helpers.js',
    'old.script',
    'stats.js',
    'Remote/hack-target.js',
    'Tasks/x.js',
    'bin/netmap.js',
    'data/game.js',
    'lib/snapshot.js',
];

/**
 * Runs tools/delete-scripts.js's main against a fake home server.
 * @param {object} opts
 * @param {string[]} [opts.args] command line flags
 * @param {boolean} [opts.answer] what the confirmation prompt returns
 * @param {string[]} [opts.refuse] files the fake `rm` fails to remove
 * @param {string[]} [opts.running] scripts running besides tools/delete-scripts.js
 * @param {string} [opts.config] the text of tools/delete-scripts.js.config.txt
 */
async function runDeleteScripts({ args = [], answer = true, refuse = [], running = [], config = '' } = {}) {
    const { main } = await import(join(repoDir, 'tools', 'delete-scripts.js'));
    const files = new Set(homeFiles);
    const prompts = [];
    const printed = [];
    const readable = {
        'tools/delete-scripts.js': readFileSync(join(repoDir, 'tools', 'delete-scripts.js'), 'utf8'),
        'tools/delete-scripts.js.config.txt': config,
    };
    const ns = {
        args,
        // The schema's options are all true/false; an unknown one throws, as
        // the game's ns.flags does.
        flags: (schema) => {
            const opts = Object.fromEntries(schema.map(([k, v]) => [k, v]));
            for (const arg of args) {
                const name = arg.replace(/^--/, '');
                if (!Object.hasOwn(opts, name)) throw new Error(`unknown or unexpected option: ${arg}`);
                opts[name] = true;
            }
            return opts;
        },
        read: (file) => readable[file] ?? '',
        print: () => {},
        getScriptName: () => 'tools/delete-scripts.js',
        ls: (host) => {
            assert.equal(host, 'home');
            return [...files].sort();
        },
        ps: () =>
            ['tools/delete-scripts.js', ...running].map((filename, i) => ({
                filename,
                threads: 1,
                args: [],
                pid: i + 1,
                temporary: false,
            })),
        rm: (file, host) => {
            assert.equal(host, 'home');
            // The game refuses to remove a running script.
            if (refuse.includes(file) || running.includes(file)) return false;
            return files.delete(file);
        },
        prompt: async (txt) => {
            prompts.push(txt);
            return answer;
        },
        tprint: (msg) => printed.push(msg),
    };

    await main(ns);

    return { removed: homeFiles.filter((f) => !files.has(f)), prompts, printed };
}

const sorted = (list) => [...list].sort();

test('scripts in every folder but Temp/ are removed and everything else is kept', async () => {
    const { removed, printed } = await runDeleteScripts();

    assert.deepEqual(sorted(removed), sorted(deletable));
    assert.match(printed.at(-1), /Deleted 9 script\(s\), kept 9 file\(s\) on home/);
});

test('scripts under Temp/ are kept', async () => {
    const { removed } = await runDeleteScripts();

    assert.deepEqual(
        removed.filter((file) => file.startsWith('Temp/')),
        [],
    );
});

test('git-pull.js and the running script itself are kept', async () => {
    const { removed } = await runDeleteScripts();

    assert.ok(!removed.includes('git-pull.js'));
    assert.ok(!removed.includes('tools/delete-scripts.js'));
});

test('files in a folder that are not scripts are kept', async () => {
    const { removed } = await runDeleteScripts();

    assert.ok(!removed.includes('data/notes.txt'));
});

test('answering no removes nothing', async () => {
    const { removed, prompts, printed } = await runDeleteScripts({ answer: false });

    assert.equal(prompts.length, 1);
    assert.match(prompts[0], /^Delete 9 script\(s\) from home\? Scripts in Temp\/ are kept\.$/);
    assert.deepEqual(removed, []);
    assert.match(printed.at(-1), /Nothing was deleted/);
});

test('the list shown before the question names every script that will go', async () => {
    const { printed } = await runDeleteScripts({ answer: false });

    assert.equal(printed[0], `These 9 script(s) will be deleted: ${sorted(deletable).join(', ')}`);
});

test('--yes deletes without asking', async () => {
    const { removed, prompts } = await runDeleteScripts({ args: ['--yes'] });

    assert.deepEqual(prompts, []);
    assert.equal(removed.length, 9);
});

test('--help lists --yes with its description, and deletes nothing and asks nothing', async () => {
    const { removed, prompts, printed } = await runDeleteScripts({ args: ['--help'] });

    assert.deepEqual(removed, []);
    assert.deepEqual(prompts, []);
    assert.equal(printed.length, 1);
    assert.match(printed[0], /^ {2}--yes +false +Delete without asking for confirmation first$/m);
});

test('a config file setting yes deletes without asking', async () => {
    const { removed, prompts } = await runDeleteScripts({ config: '{ "yes": true }' });

    assert.deepEqual(prompts, []);
    assert.deepEqual(sorted(removed), sorted(deletable));
});

test('an unknown argument deletes nothing and asks nothing', async () => {
    const { removed, prompts, printed } = await runDeleteScripts({ args: ['--force'] });

    assert.deepEqual(removed, []);
    assert.deepEqual(prompts, []);
    assert.match(printed[0], /^ERROR: unknown or unexpected option: --force\n/);
});

test('a file that fails to delete is reported and the rest still go', async () => {
    const { removed, printed } = await runDeleteScripts({ refuse: ['helpers.js'] });

    assert.deepEqual(sorted(removed), sorted(deletable.filter((file) => file !== 'helpers.js')));
    assert.equal(printed.filter((line) => line.startsWith('WARNING:')).length, 1);
    assert.match(
        printed.find((line) => line.startsWith('WARNING:')),
        /helpers\.js/,
    );
    assert.match(printed.at(-1), /Deleted 8 script\(s\), kept 10 file\(s\)/);
});

test('a running script is reported as running and the rest still go', async () => {
    const { removed, printed } = await runDeleteScripts({ running: ['daemon.js'] });

    assert.deepEqual(sorted(removed), sorted(deletable.filter((file) => file !== 'daemon.js')));
    assert.ok(printed.includes('WARNING: Could not delete daemon.js: it is running.'));
});

test('a running script in a folder is reported as running and the rest still go', async () => {
    const { removed, printed } = await runDeleteScripts({ running: ['bin/netmap.js'] });

    assert.ok(!removed.includes('bin/netmap.js'));
    assert.equal(removed.length, 8);
    assert.ok(printed.includes('WARNING: Could not delete bin/netmap.js: it is running.'));
});
