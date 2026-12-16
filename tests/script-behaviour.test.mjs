// Drives a few scripts' `main` under Node with a fake `ns`, for behaviour
// that needs no running game: how arguments are read, what gets generated
// and run, and what is toasted.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { repoDir } from './lib/game-source.mjs';

const script = (name) => import(join(repoDir, name));

const stop = new Error('stop the test loop');

test('manualhack-target reads the arguments daemon.js sends', async (t) => {
    const { main } = await script('Remote/manualhack-target.js');

    await t.test('silent misfires and no loop', async () => {
        let hacks = 0;
        const toasts = [];
        const ns = {
            args: ['n00dles', 0, 1000, 'Batch 1-hack', 0, 1, 0],
            sleep: async () => {},
            toast: (...a) => toasts.push(a),
            singularity: {
                manualHack: async () => {
                    hacks++;
                    return 0;
                },
            },
        };

        await main(ns);

        assert.deepEqual(toasts, []);
        assert.equal(hacks, 1);
    });

    await t.test('the loop flag keeps it hacking', async () => {
        let hacks = 0;
        const ns = {
            args: ['n00dles', 0, 1000, 'Batch 1-hack', 0, 1, 1],
            sleep: async () => {},
            toast: () => {},
            singularity: {
                manualHack: async () => {
                    if (++hacks === 3) throw stop;
                    return 1;
                },
            },
        };

        await main(ns).catch((err) => assert.equal(err, stop));

        assert.ok(hacks > 1, `expected more than one hack in loop mode, got ${hacks}`);
    });
});

/**
 * Runs run-command.js with `args` and returns the generated script and what
 * `run` received.
 */
async function runCommand(args) {
    const { main } = await script('run-command.js');
    const files = { 'helpers.js': readFileSync(join(repoDir, 'helpers.js'), 'utf8') };
    const runs = [];
    const path = (f) => f.replace(/^\//, '');
    const ns = {
        args,
        ui: { getGameInfo: () => ({ version: '3.0.2', versionNumber: 44 }) },
        print: () => {},
        tprint: () => {},
        disableLog: () => {},
        sleep: async () => {},
        getScriptName: () => 'run-command.js',
        read: (f) => files[path(f)] ?? '',
        write: (f, data) => {
            files[path(f)] = data;
        },
        run: (_f, _options, ...runArgs) => {
            runs.push(runArgs);
            return 1;
        },
        isRunning: () => false,
        fileExists: () => true,
    };

    await main(ns);

    return { generated: files['Temp/terminal-command.js'] ?? '', runs };
}

test('run-command drops -s and runs the command', async () => {
    const { generated } = await runCommand(['-s', 'ns.getPlayer()']);

    assert.match(generated, /=> ns\.getPlayer\(\)/);
});

test('run-command strips the quotes from an escaped command and passes the rest as args', async () => {
    const { generated, runs } = await runCommand(["'ns.getServer(ns.args[0])'", 'n00dles']);

    assert.match(generated, /=> ns\.getServer\(ns\.args\[0\]\)/);
    assert.deepEqual(runs, [['n00dles']]);
});

test('hacknet-upgrade-manager toasts a suppressed error once', async () => {
    const { main } = await script('hacknet-upgrade-manager.js');
    const toasts = [];
    let numNodesCalls = 0;
    let sleeps = 0;
    const ns = {
        args: ['-c'],
        getScriptName: () => 'hacknet-upgrade-manager.js',
        read: () => '',
        flags: (schema) => ({ ...Object.fromEntries(schema), c: true, _: [] }),
        print: () => {},
        tprint: () => {},
        disableLog: () => {},
        toast: (...a) => toasts.push(a),
        sleep: async () => {
            if (++sleeps === 2) throw stop;
        },
        getPlayer: () => ({ mults: { hacknet_node_money: 1 } }),
        hacknet: {
            // Called first outside the loop's try, for the starting status.
            numNodes: () => {
                if (numNodesCalls++ > 0) throw new Error('numNodes failed');
                return 0;
            },
        },
    };

    await main(ns).catch((err) => assert.equal(err, stop));

    assert.equal(sleeps, 2, 'expected two passes of the loop');
    assert.equal(toasts.length, 1, `expected one toast, got ${JSON.stringify(toasts)}`);
    assert.equal(toasts[0][1], 'warning');
    assert.match(toasts[0][0], /numNodes failed/);
});

test('kill-all-scripts kills every busy server, cleans them, and kills its own last', async () => {
    const { main } = await script('kill-all-scripts.js');
    const network = { home: ['a', 'b', 'idle'], a: ['home'], b: ['home'], idle: ['home'] };
    const killed = [];
    const removed = [];
    let sleeps = 0;
    const ns = {
        print: () => {},
        getHostname: () => 'home',
        scan: (host) => network[host],
        ps: (host) => (host === 'idle' ? [] : [{ filename: 'x.js' }]),
        killall: (host) => {
            killed.push(host);
            return true;
        },
        ls: (host) => [`${host}-1.js`, `${host}-2.js`],
        rm: (file, host) => {
            removed.push(`${host}:${file}`);
            return true;
        },
        sleep: async () => {
            sleeps++;
        },
        read: () => '',
        serverExists: () => true,
    };

    await main(ns);

    assert.deepEqual(killed.slice(0, -1).sort(), ['a', 'b']);
    assert.equal(killed.at(-1), 'home');
    assert.deepEqual(removed.sort(), [
        'a:a-1.js',
        'a:a-2.js',
        'b:b-1.js',
        'b:b-2.js',
        'idle:idle-1.js',
        'idle:idle-2.js',
    ]);
    assert.equal(sleeps, 0);
});

test('kill-all-scripts also kills and cleans the darknet servers the crawler has seen', async () => {
    const { main } = await script('kill-all-scripts.js');
    const { DETAILS_FILE, DETAILS_VERSION } = await script('data/darknet.js');
    // A scan never returns a darknet server, darkweb included.
    const network = { home: ['a'], a: ['home'] };
    const darknet = ['darkweb', 'dn-busy', 'dn-idle'];
    // Deleted by the darknet since the crawler saw it: the game throws on its
    // name.
    const gone = 'dn-gone';
    const details = {
        version: DETAILS_VERSION,
        updatedAt: 1,
        servers: Object.fromEntries([...darknet, gone].map((hostname) => [hostname, { hostname }])),
    };
    const exists = (host) => host in network || darknet.includes(host);
    const lookup = (host) => {
        if (!exists(host)) throw new Error(`Invalid host: '${host}'`);
    };
    const killed = [];
    const removed = [];
    const ns = {
        print: () => {},
        getHostname: () => 'home',
        scan: (host) => network[host],
        read: (file) => (file === DETAILS_FILE ? JSON.stringify(details) : ''),
        serverExists: exists,
        ps: (host) => {
            lookup(host);
            return host === 'dn-idle' ? [] : [{ filename: 'x.js' }];
        },
        killall: (host) => {
            lookup(host);
            killed.push(host);
            return true;
        },
        ls: (host) => {
            lookup(host);
            return [`${host}.js`];
        },
        rm: (file, host) => {
            lookup(host);
            removed.push(`${host}:${file}`);
            return true;
        },
    };

    await main(ns);

    assert.deepEqual(killed.slice(0, -1).sort(), ['a', 'darkweb', 'dn-busy']);
    assert.equal(killed.at(-1), 'home');
    assert.deepEqual(removed.sort(), ['a:a.js', 'darkweb:darkweb.js', 'dn-busy:dn-busy.js', 'dn-idle:dn-idle.js']);
});
