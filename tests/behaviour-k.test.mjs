// Drives minder.js under Node with a fake `ns`: which services it launches
// and when, when it refreshes the snapshot, and that a loop roots what the
// snapshot says it can, without rescanning, and says so.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';

import { fakeNetwork } from './lib/fake-network.mjs';
import { repoDir } from './lib/game-source.mjs';

const { backdoorWanted, launchDueServices, main, services } = await import(join(repoDir, 'minder.js'));
const refresher = await import(join(repoDir, 'bin', 'refresh-network.js'));
const { REFRESH_REQUEST_FILE, SNAPSHOT_FILE } = await import(join(repoDir, 'data', 'settings.js'));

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

/** home links to two servers; iron-gym needs one port opener. */
function network() {
    return {
        home: { links: ['n00dles', 'iron-gym'], rooted: true, ours: true, maxRam: 8 },
        n00dles: { links: ['home'], ports: 0, level: 1 },
        'iron-gym': { links: ['home'], ports: 1, level: 100 },
    };
}

/**
 * Runs minder's main for `loops` loops with only `table` as its services.
 * The fake `run` runs the real refresher against the same fake game.
 * @param {object} opts
 * @param {ReturnType<typeof network>} [opts.hosts]
 * @param {string[]} [opts.programs] programs on home; a function of the loop number changes them per loop
 * @param {Record<string, string>} [opts.files]
 * @param {number} [opts.loops]
 * @param {boolean} [opts.refresherFails] `run` of the refresher returns 0
 * @param {(loop: number, files: Record<string, string>) => void} [opts.betweenLoops]
 * @param {object[]} [opts.table]
 */
async function runMinder({
    hosts = network(),
    programs = ['NUKE.exe'],
    files = {},
    loops = 1,
    refresherFails = false,
    betweenLoops = () => {},
    table = [],
} = {}) {
    const owned = [...programs];
    const { ns: networkNs } = fakeNetwork(hosts, owned, { files });
    const terminal = [];
    const sleeps = [];
    const runs = [];
    let scans = 0;
    let refreshes = 0;
    const ns = {
        ...networkNs,
        scan: (host) => {
            scans++;
            return networkNs.scan(host);
        },
        args: [],
        getScriptName: () => 'minder.js',
        flags: () => ({ interval: 2500, _: [] }),
        disableLog: () => {},
        print: () => {},
        tprint: (msg) => terminal.push(msg),
        isRunning: () => false,
        run: (script, ...rest) => {
            runs.push([script, ...rest]);
            if (script !== 'bin/refresh-network.js') return 9;
            if (refresherFails) return 0;
            refreshes++;
            refresher.main(ns);
            return 8;
        },
        sleep: async (ms) => {
            sleeps.push(ms);
            if (sleeps.length === loops) throw stop;
            betweenLoops(sleeps.length, files, owned);
        },
    };

    const saved = services.splice(0, services.length, ...table);

    try {
        await assert.rejects(main(ns), stop);
    } finally {
        services.splice(0, services.length, ...saved);
    }

    const text = files[SNAPSHOT_FILE];

    return { hosts, files, terminal, sleeps, runs, scans, refreshes, snapshot: text ? JSON.parse(text) : null };
}

test('startup refreshes, roots what the snapshot allows, records it, and sleeps the interval', async () => {
    const service = row('worker.js');
    const { hosts, terminal, sleeps, refreshes, snapshot, runs } = await runMinder({ table: [service] });

    assert.equal(refreshes, 1);
    assert.equal(hosts.n00dles.rooted, true);
    assert.equal(hosts['iron-gym'].rooted, undefined);
    assert.deepEqual(terminal, ['SUCCESS: Rooted n00dles.']);
    assert.equal(snapshot.servers.find((s) => s.hostname === 'n00dles').rooted, true);
    assert.deepEqual(runs.at(-1), ['worker.js', 1]);
    assert.deepEqual(sleeps, [2500]);
});

test('startup refreshes even when a snapshot is already on file', async () => {
    const stale = JSON.stringify({ version: 1, takenAt: 0, openers: [], servers: [] });
    const { refreshes, hosts } = await runMinder({ files: { [SNAPSHOT_FILE]: stale } });

    assert.equal(refreshes, 1);
    assert.equal(hosts.n00dles.rooted, true);
});

test('later loops crack from the snapshot without scanning again', async () => {
    const { hosts, scans, refreshes, snapshot } = await runMinder({
        loops: 2,
        betweenLoops: (_loop, _files, owned) => owned.push('BruteSSH.exe'),
    });

    assert.equal(refreshes, 1);
    assert.equal(scans, 3, 'only the startup refresh scans, once per server');
    assert.equal(hosts['iron-gym'].rooted, true);
    assert.deepEqual(snapshot.openers, ['BruteSSH.exe']);
    assert.equal(snapshot.servers.find((s) => s.hostname === 'iron-gym').rooted, true);
});

test('a refresh request is run once and cleared', async () => {
    const { refreshes, files } = await runMinder({
        loops: 3,
        betweenLoops: (loop, files) => {
            if (loop === 1) files[REFRESH_REQUEST_FILE] = 'refresh';
        },
    });

    assert.equal(refreshes, 2);
    assert.equal(files[REFRESH_REQUEST_FILE], '');
});

test('a snapshot that goes missing is refreshed', async () => {
    const { refreshes } = await runMinder({
        loops: 2,
        betweenLoops: (_loop, files) => {
            delete files[SNAPSHOT_FILE];
        },
    });

    assert.equal(refreshes, 2);
});

test('a refresher that cannot launch is reported, and the loop goes on', async () => {
    const { terminal, sleeps, snapshot } = await runMinder({ refresherFails: true });

    assert.match(terminal[0], /^WARNING: Could not launch bin\/refresh-network\.js/);
    assert.equal(snapshot, null);
    assert.deepEqual(sleeps, [2500]);
});

test('the backdoor service wants to run only when the snapshot has a target', () => {
    const snapshotWith = (servers) => ({
        [SNAPSHOT_FILE]: JSON.stringify({ version: 1, takenAt: 0, openers: [], servers }),
    });
    const home = { hostname: 'home', parent: null, rooted: true, backdoored: false, ours: true, hackLevelNeeded: 0 };
    const ready = {
        hostname: 'CSEC',
        parent: 'home',
        rooted: true,
        backdoored: false,
        ours: false,
        hackLevelNeeded: 50,
    };
    const wants = (files, hackLevel) => backdoorWanted(fakeNetwork({}, [], { files, hackLevel }).ns);

    assert.equal(wants(snapshotWith([home, ready]), 50), true);
    assert.equal(wants(snapshotWith([home, ready]), 49), false);
    assert.equal(wants(snapshotWith([home, { ...ready, backdoored: true }]), 99), false);
    assert.equal(wants({}, 99), false);
    assert.equal(services[0].script, 'workers/auto-backdoor.js');
    assert.equal(services[0].shouldRun, backdoorWanted);
});
