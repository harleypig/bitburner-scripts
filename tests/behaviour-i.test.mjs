// Drives tools/delete-scripts.js under Node with a fake `ns` holding a fake
// home server, to check which files it deletes and when it asks first.
import assert from 'node:assert/strict';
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
    'Tasks/x.js',
];

/**
 * Runs tools/delete-scripts.js's main against a fake home server.
 * @param {object} opts
 * @param {string[]} [opts.args] command line flags
 * @param {boolean} [opts.answer] what the confirmation prompt returns
 * @param {string[]} [opts.refuse] files the fake `rm` fails to remove
 * @param {string[]} [opts.running] scripts running besides tools/delete-scripts.js
 */
async function runDeleteScripts({ args = [], answer = true, refuse = [], running = [] } = {}) {
    const { main } = await import(join(repoDir, 'tools', 'delete-scripts.js'));
    const files = new Set(homeFiles);
    const prompts = [];
    const printed = [];
    const ns = {
        flags: (schema) => {
            const opts = Object.fromEntries(schema.map(([k, v]) => [k, v]));
            for (const arg of args) opts[arg.replace(/^--/, '')] = true;
            return opts;
        },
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

test('root scripts are removed and everything else is kept', async () => {
    const { removed, printed } = await runDeleteScripts();

    assert.deepEqual(removed, ['daemon.js', 'helpers.js', 'old.script', 'stats.js']);
    assert.match(printed.at(-1), /Deleted 4 script\(s\), kept 5 file\(s\)/);
});

test('answering no removes nothing', async () => {
    const { removed, prompts, printed } = await runDeleteScripts({ answer: false });

    assert.equal(prompts.length, 1);
    assert.deepEqual(removed, []);
    assert.match(printed.at(-1), /Nothing was deleted/);
});

test('the list shown before the question names every script that will go', async () => {
    const { printed } = await runDeleteScripts({ answer: false });

    assert.match(printed[0], /These 4 script\(s\) will be deleted: daemon\.js, helpers\.js, old\.script, stats\.js$/);
});

test('--yes deletes without asking', async () => {
    const { removed, prompts } = await runDeleteScripts({ args: ['--yes'] });

    assert.deepEqual(prompts, []);
    assert.equal(removed.length, 4);
});

test('a file that fails to delete is reported and the rest still go', async () => {
    const { removed, printed } = await runDeleteScripts({ refuse: ['helpers.js'] });

    assert.deepEqual(removed, ['daemon.js', 'old.script', 'stats.js']);
    assert.equal(printed.filter((line) => line.startsWith('WARNING:')).length, 1);
    assert.match(
        printed.find((line) => line.startsWith('WARNING:')),
        /helpers\.js/,
    );
    assert.match(printed.at(-1), /Deleted 3 script\(s\), kept 6 file\(s\)/);
});

test('a running script is reported as running and the rest still go', async () => {
    const { removed, printed } = await runDeleteScripts({ running: ['daemon.js'] });

    assert.deepEqual(removed, ['helpers.js', 'old.script', 'stats.js']);
    assert.ok(printed.includes('WARNING: Could not delete daemon.js: it is running.'));
});
