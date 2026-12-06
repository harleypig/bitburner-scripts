// Drives daemon.js and Tasks/backdoor-all-servers.js under Node with a fake
// `ns`, for the issue #12 fixes that can be reached without a running game.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';

import { repoDir } from './lib/game-source.mjs';

const script = (name) => import(join(repoDir, name));

const { jsonReplacer } = await script('helpers.js');

const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;

/**
 * A fake `ns` whose `run` executes the temp scripts helpers.js writes for
 * getNsDataThroughFile, against the fake game functions in `game`. Any other
 * script `run` is asked to start is recorded in `runs`, and every printed
 * ERROR line in `errors`.
 */
function fakeNs(game, overrides = {}) {
    const files = {};
    const runs = [];
    const errors = [];
    const path = (f) => f.replace(/^\//, '');
    let pid = 0;
    const ns = {
        args: [],
        ui: { getGameInfo: () => ({ version: '3.0.2' }) },
        print: (message) => {
            if (message.startsWith('ERROR')) errors.push(message);
        },
        tprint: () => {},
        toast: () => {},
        disableLog: () => {},
        sleep: async () => {},
        getScriptName: () => 'test-script.js',
        flags: (schema) => ({ ...Object.fromEntries(schema), _: [] }),
        read: (f) => files[path(f)] ?? '',
        write: (f, data) => {
            files[path(f)] = data;
        },
        run: (f, _options, ...args) => {
            const source = files[path(f)];
            if (source === undefined) {
                runs.push([f, ...args]);
                return ++pid;
            }
            const body = source
                .replace(/^import .*\n/, '')
                .replace(/^export async function main\(ns\) \{/, '')
                .replace(/\}$/, '');
            new AsyncFunction('ns', 'jsonReplacer', body)({ ...game, ...ns, args }, jsonReplacer);
            return ++pid;
        },
        ...overrides,
    };
    return { ns, runs, errors };
}

test('backdoor-all-servers backdoors a server whose required level equals ours', async () => {
    const { main } = await script('Tasks/backdoor-all-servers.js');
    const network = { home: ['n00dles', 'foodnstuff'], n00dles: ['home'], foodnstuff: ['home'] };
    const required = { n00dles: 1, foodnstuff: 10 };
    const game = {
        getHackingLevel: () => 10,
        scan: (host) => network[host],
        getServerRequiredHackingLevel: (host) => required[host],
        hasRootAccess: () => true,
        getServer: () => ({ backdoorInstalled: false }),
        ps: () => [],
        getServerMaxRam: () => 1024,
        getServerUsedRam: () => 0,
        singularity: { connect: () => true },
    };
    const { ns, runs, errors } = fakeNs(game);

    await main(ns);

    assert.deepEqual(errors, []);
    assert.deepEqual(
        runs.map((r) => r[1]),
        ['n00dles', 'foodnstuff'],
    );
});

test('daemon.js --help runs startup once', async () => {
    const { main } = await script('daemon.js');
    let parses = 0;
    const { ns } = fakeNs(
        {},
        {
            args: ['--help'],
            getScriptName: () => 'daemon.js',
            flags: () => {
                parses++;
                throw new Error('help requested');
            },
        },
    );

    await main(ns);

    assert.equal(parses, 1);
});

test('daemon.js gives up after five failed startups', async () => {
    const { main } = await script('daemon.js');
    let attempts = 0;
    const toasts = [];
    const { ns } = fakeNs(
        {},
        {
            toast: (message, style) => toasts.push([message, style]),
            getScriptName: () => {
                attempts++;
                throw new Error('startup failed');
            },
        },
    );

    await main(ns);

    assert.equal(attempts, 5);
    assert.deepEqual(
        toasts.map((t) => t[1]),
        ['warning', 'warning', 'warning', 'warning', 'error'],
    );
});
