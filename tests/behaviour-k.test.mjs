// Drives minder.js under Node with a fake `ns`: which services it launches
// and when, and that a loop roots what it can and says so.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';

import { fakeNetwork } from './lib/fake-network.mjs';
import { repoDir } from './lib/game-source.mjs';

const { launchDueServices, main, services } = await import(join(repoDir, 'minder.js'));

const stop = new Error('stop the minder loop');

/**
 * A fake `ns` for the launch logic, with `running` scripts on home.
 * @param {object} opts
 * @param {string[]} [opts.running]
 * @param {number} [opts.pid] what `run` returns; 0 is a failed launch
 */
function launcherNs({ running = [], pid = 7 } = {}) {
    const runs = [];
    const printed = [];
    const ns = {
        isRunning: (script, host) => host === 'home' && running.includes(script),
        run: (script, threads, ...args) => {
            runs.push([script, threads, ...args]);
            return pid;
        },
        print: (msg) => printed.push(msg),
        tprint: (msg) => printed.push(msg),
    };
    return { ns, runs, printed };
}

/** A service row whose `shouldRun` counts its calls. */
function row(script, { args = [], intervalMs = 1000, wants = true } = {}) {
    const service = { script, args, intervalMs, asked: 0 };
    service.shouldRun = () => {
        service.asked++;
        return wants;
    };
    return service;
}

test('a due service that is not running is launched with its args', () => {
    const { ns, runs, printed } = launcherNs();
    const lastAttempt = new Map();
    const service = row('worker.js', { args: ['n00dles', 2] });

    launchDueServices(ns, [service], lastAttempt, 5000);

    assert.deepEqual(runs, [['worker.js', 1, 'n00dles', 2]]);
    assert.equal(lastAttempt.get(service), 5000);
    assert.deepEqual(printed, ['INFO: Launched worker.js n00dles 2']);
});

test('a service is not launched again until its interval has passed', () => {
    const { ns, runs } = launcherNs();
    const service = row('worker.js', { intervalMs: 1000 });
    const lastAttempt = new Map([[service, 5000]]);

    launchDueServices(ns, [service], lastAttempt, 5999);

    assert.deepEqual(runs, []);
    assert.equal(service.asked, 0);

    launchDueServices(ns, [service], lastAttempt, 6000);

    assert.equal(runs.length, 1);
});

test('a service already running is not launched or asked', () => {
    const { ns, runs } = launcherNs({ running: ['worker.js'] });
    const service = row('worker.js');

    launchDueServices(ns, [service], new Map(), 0);

    assert.deepEqual(runs, []);
    assert.equal(service.asked, 0);
});

test('a service whose condition is false is not launched, and is asked again next loop', () => {
    const { ns, runs } = launcherNs();
    const lastAttempt = new Map();
    const service = row('worker.js', { wants: false });

    launchDueServices(ns, [service], lastAttempt, 0);
    launchDueServices(ns, [service], lastAttempt, 1);

    assert.deepEqual(runs, []);
    assert.equal(service.asked, 2);
    assert.equal(lastAttempt.has(service), false);
});

test('a failed launch is reported and waits out its interval', () => {
    const { ns, runs, printed } = launcherNs({ pid: 0 });
    const lastAttempt = new Map();
    const service = row('big.js', { intervalMs: 1000 });

    launchDueServices(ns, [service], lastAttempt, 0);
    launchDueServices(ns, [service], lastAttempt, 500);

    assert.equal(runs.length, 1);
    assert.match(printed[0], /^WARNING: Could not launch big\.js/);
    assert.equal(printed.length, 2, 'a warning is printed to the log and the terminal');
});

test('a loop roots what it can, logs it, launches the table, and sleeps the interval', async () => {
    const hosts = {
        home: { links: ['n00dles', 'iron-gym'], rooted: true },
        n00dles: { links: ['home'], ports: 0 },
        'iron-gym': { links: ['home'], ports: 1 },
    };
    const { ns: networkNs } = fakeNetwork(hosts);
    const { ns: launchNs, runs } = launcherNs();
    const terminal = [];
    const sleeps = [];
    const service = row('worker.js');
    const ns = {
        ...networkNs,
        ...launchNs,
        args: ['--interval', 2500],
        getScriptName: () => 'minder.js',
        read: () => '',
        flags: () => ({ interval: 2500, _: [] }),
        disableLog: () => {},
        tprint: (msg) => terminal.push(msg),
        sleep: async (ms) => {
            sleeps.push(ms);
            throw stop;
        },
    };

    services.push(service);

    try {
        await assert.rejects(main(ns), stop);
    } finally {
        services.splice(services.indexOf(service), 1);
    }

    assert.equal(hosts.n00dles.rooted, true);
    assert.equal(hosts['iron-gym'].rooted, undefined);
    assert.deepEqual(terminal, ['SUCCESS: Rooted n00dles.']);
    assert.deepEqual(runs, [['worker.js', 1]]);
    assert.deepEqual(sleeps, [2500]);
});
