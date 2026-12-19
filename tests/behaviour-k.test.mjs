// Drives minder.js under Node with a fake `ns`: which services it launches
// and when, when it refreshes the snapshot, and that a loop roots what the
// snapshot says it can, without rescanning, and says so. Date is a mock
// clock that the fake sleep moves on, so minder's timing is checked without
// waiting.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { mock, test } from 'node:test';

import { fakeNetwork } from './lib/fake-network.mjs';
import { scriptRam } from './lib/game-ram.mjs';
import { repoDir } from './lib/game-source.mjs';

const { backdoorWanted, launchDueServices, main, netmapFits, services } = await import(join(repoDir, 'minder.js'));
const refresher = await import(join(repoDir, 'bin', 'refresh-network.js'));
const {
    NETMAP_HOME_RAM,
    NETMAP_REFRESH_MS,
    NETMAP_RETRY_MS,
    NETMAP_SCRIPT,
    REFRESH_REQUEST_FILE,
    REFRESHER_SCRIPT,
    SNAPSHOT_FILE,
    SNAPSHOT_VERSION,
} = await import(join(repoDir, 'data', 'settings.js'));

// What the game charges each script minder runs, measured by its calculator.
const RAM = Object.fromEntries(
    await Promise.all(
        ['minder.js', NETMAP_SCRIPT, REFRESHER_SCRIPT].map(async (script) => [script, (await scriptRam(script)).cost]),
    ),
);

const stop = new Error('stop the minder loop');

/**
 * A fake `ns` for the launch logic, with `running` scripts on home.
 * @param {object} opts
 * @param {(string | [string, ...(string | number)[]])[]} [opts.running] a script, or a script and its args
 * @param {number} [opts.pid] what `run` returns; 0 is a failed launch
 */
function launcherNs({ running = [], pid = 7 } = {}) {
    const runs = [];
    const printed = [];
    const ns = {
        ps: (host) =>
            host === 'home'
                ? running.map((entry, i) => {
                      const [filename, ...args] = [entry].flat();
                      return { filename, args, threads: 1, pid: 100 + i, temporary: false };
                  })
                : [],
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

test('a service already running with other args is not launched or asked', () => {
    const { ns, runs } = launcherNs({ running: [['worker.js', '--interval', 500]] });
    const service = row('worker.js');

    launchDueServices(ns, [service], new Map(), 0);

    assert.deepEqual(runs, []);
    assert.equal(service.asked, 0);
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
 * @param {object[]} [opts.table] services in place of minder's own
 * @param {Record<string, unknown>} [opts.options] what ns.flags returns, beside interval 2500
 * @param {ProcessInfo[]} [opts.processes] running on home
 * @param {() => number} [opts.refresherPid] what `run` of the refresher returns; 0 is a failed launch
 * @param {boolean} [opts.homeRamLimits] `run` fails, as the game's does, for a script that does not fit
 *   in home's max RAM beside minder and what runs there; scripts not in RAM cost nothing
 */
async function runMinder({
    hosts = network(),
    programs = ['NUKE.exe'],
    files = {},
    loops = 1,
    refresherFails = false,
    betweenLoops = () => {},
    table = [],
    options = {},
    processes = [],
    refresherPid,
    homeRamLimits = false,
} = {}) {
    const owned = [...programs];
    const { ns: networkNs, calls } = fakeNetwork(hosts, owned, { files, processes });
    const terminal = [];
    const sleeps = [];
    const runs = [];
    const times = [];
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
        flags: () => ({ interval: 2500, ...options, _: [] }),
        disableLog: () => {},
        print: () => {},
        tprint: (msg) => terminal.push(msg),
        isRunning: () => false,
        run: (script, ...rest) => {
            runs.push([script, ...rest]);
            times.push([script, Date.now()]);
            if (homeRamLimits) {
                const used = processes.reduce((sum, process) => sum + (RAM[process.filename] ?? 0), RAM['minder.js']);
                if (used + (RAM[script] ?? 0) > hosts.home.maxRam) return 0;
            }
            if (script !== 'bin/refresh-network.js') {
                processes.push({ filename: script, args: rest.slice(1), threads: 1, pid: 9, temporary: false });
                return 9;
            }
            if (refresherFails) return 0;
            const pid = refresherPid ? refresherPid() : 8;
            if (pid === 0) return 0;
            refreshes++;
            refresher.main({ ...ns, getScriptName: () => 'bin/refresh-network.js', pid });
            return pid;
        },
        sleep: async (ms) => {
            sleeps.push(ms);
            mock.timers.tick(ms);
            if (sleeps.length === loops) throw stop;
            betweenLoops(sleeps.length, files, owned);
        },
    };

    const saved = services.splice(0, services.length, ...table);

    mock.timers.enable({ apis: ['Date'], now: 1_000_000 });

    try {
        await assert.rejects(main(ns), stop);
    } finally {
        services.splice(0, services.length, ...saved);
        mock.timers.reset();
    }

    const text = files[SNAPSHOT_FILE];

    return {
        hosts,
        files,
        terminal,
        sleeps,
        runs,
        times,
        calls,
        scans,
        refreshes,
        snapshot: text ? JSON.parse(text) : null,
    };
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
    const stale = JSON.stringify({ version: SNAPSHOT_VERSION, takenAt: 0, openers: [], servers: [] });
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
        [SNAPSHOT_FILE]: JSON.stringify({ version: SNAPSHOT_VERSION, takenAt: 0, openers: [], servers }),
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

const netmapService = services.find((service) => service.script === NETMAP_SCRIPT);

/** When each refresher run started, from the start of main. */
const refreshTimes = (times) =>
    times.filter(([script]) => script === 'bin/refresh-network.js').map(([, at]) => at - 1_000_000);

/** network(), with home's max RAM set to `maxRam`. */
function networkWithHome(maxRam) {
    const hosts = network();
    hosts.home.maxRam = maxRam;
    return hosts;
}

const mapRuns = (runs) => runs.filter(([script]) => script === NETMAP_SCRIPT);
const warnings = (terminal) => terminal.filter((line) => line.startsWith('WARNING'));

test('--netmap launches the network map and refreshes every 3 seconds, cracking on its own interval', async () => {
    const { runs, times, sleeps, refreshes } = await runMinder({
        hosts: networkWithHome(16),
        table: [netmapService],
        options: { netmap: true, interval: 10000 },
        loops: 6,
    });

    assert.equal(NETMAP_REFRESH_MS, 3000);
    assert.deepEqual(refreshTimes(times), [0, 3000, 6000, 9000, 12000]);
    assert.equal(refreshes, 5);
    assert.deepEqual(sleeps, [3000, 3000, 3000, 1000, 2000, 3000]);
    assert.deepEqual(
        runs.filter(([script]) => script === NETMAP_SCRIPT),
        [[NETMAP_SCRIPT, 1]],
        'launched once; minder cracks and launches at 0 and 10000 only',
    );
});

test('--netmap on an 8 GB home opens no map, says why once, and the refresher keeps running', async () => {
    const { runs, terminal, refreshes } = await runMinder({
        table: [netmapService],
        options: { netmap: true, interval: 10000 },
        homeRamLimits: true,
        loops: 8,
    });

    assert.deepEqual(mapRuns(runs), []);
    assert.equal(refreshes, 7, 'every refresh due launched');
    assert.deepEqual(warnings(terminal), []);
    assert.deepEqual(
        terminal.filter((line) => line.includes('network map')),
        [`INFO: The network map opens once home has ${NETMAP_HOME_RAM} GB of RAM; it has 8 GB.`],
    );
});

test('--netmap opens the map once home has been upgraded, with no restart', async () => {
    const hosts = networkWithHome(8);
    const { runs, times, terminal, refreshes } = await runMinder({
        hosts,
        table: [netmapService],
        options: { netmap: true, interval: 10000 },
        homeRamLimits: true,
        loops: 8,
        betweenLoops: (loop) => {
            if (loop === 1) hosts.home.maxRam = 16;
        },
    });

    assert.deepEqual(mapRuns(runs), [[NETMAP_SCRIPT, 1]]);
    assert.deepEqual(
        times.filter(([script]) => script === NETMAP_SCRIPT).map(([, at]) => at - 1_000_000),
        [10000],
        'opened on the first pass after a refresh saw the upgrade',
    );
    assert.equal(refreshes, 7, 'the refresher still runs beside the map');
    assert.deepEqual(warnings(terminal), []);
});

test('--netmap opens the map at once when home has room, and the refresher runs beside it', async () => {
    const { runs, times, terminal, refreshes } = await runMinder({
        hosts: networkWithHome(16),
        table: [netmapService],
        options: { netmap: true, interval: 10000 },
        homeRamLimits: true,
        loops: 4,
    });

    assert.deepEqual(
        times.filter(([script]) => script === NETMAP_SCRIPT).map(([, at]) => at - 1_000_000),
        [0],
    );
    assert.equal(mapRuns(runs).length, 1);
    assert.equal(refreshes, 4);
    assert.deepEqual(warnings(terminal), []);
    assert.deepEqual(
        terminal.filter((line) => line.includes('network map')),
        [],
    );
});

test('the map waits with no snapshot to read home from, and says nothing of it', () => {
    const tprinted = [];
    const ns = { ...fakeNetwork({}).ns, print: () => {}, tprint: (msg) => tprinted.push(msg) };

    assert.equal(netmapFits(ns), false);
    assert.deepEqual(tprinted, []);
    assert.equal(netmapService.shouldRun, netmapFits);
});

test('--no-netmap launches no map and refreshes only at startup', async () => {
    const { runs, sleeps, refreshes } = await runMinder({
        table: [netmapService],
        options: { netmap: false, interval: 10000 },
        loops: 4,
    });

    assert.deepEqual(
        runs.filter(([script]) => script === NETMAP_SCRIPT),
        [],
    );
    assert.equal(refreshes, 1);
    assert.deepEqual(sleeps, [10000, 10000, 10000, 10000]);
});

test('--netmap starts no second map beside one run by hand with other args, and leaves it running', async () => {
    const { runs, calls } = await runMinder({
        hosts: networkWithHome(16),
        table: [netmapService],
        options: { netmap: true },
        processes: [{ filename: NETMAP_SCRIPT, args: ['--interval', 500], threads: 1, pid: 40, temporary: false }],
    });

    assert.deepEqual(
        runs.filter(([script]) => script === NETMAP_SCRIPT),
        [],
    );
    assert.deepEqual(
        calls.filter(([name]) => name === 'kill'),
        [],
    );
});

test('a refresher run by hand beside minder leaves minder working, with no warning', async () => {
    const manual = { filename: 'bin/refresh-network.js', args: [], threads: 1, pid: 50, temporary: false };
    const { terminal, refreshes, hosts, sleeps, files } = await runMinder({
        options: { netmap: true, interval: 10000 },
        processes: [manual],
        files: { 'Temp/script-versions.txt': JSON.stringify({ 'bin/refresh-network.js': 1 }) },
        loops: 4,
    });

    assert.equal(refreshes, 4, 'each pass launched one, and each exited at once');
    assert.equal(files[SNAPSHOT_FILE], undefined, 'no rejected copy wrote a snapshot');
    assert.equal(hosts.n00dles.rooted, undefined, 'nothing to crack from without a snapshot');
    assert.deepEqual(
        terminal.filter((line) => line.startsWith('WARNING')),
        [],
    );
    assert.equal(sleeps.length, 4);
});

test('a refresher that cannot launch warns the terminal once, not every pass', async () => {
    const { terminal, refreshes } = await runMinder({
        options: { netmap: true, interval: 10000 },
        refresherFails: true,
        loops: 4,
    });

    assert.equal(refreshes, 0);
    assert.equal(
        terminal.filter((line) => line.startsWith('WARNING: Could not launch bin/refresh-network.js')).length,
        1,
    );
});

test('a second minder replaces the running one, and the refresher it runs carries on', async () => {
    const old = { filename: 'minder.js', args: ['--no-netmap'], threads: 1, pid: 60, temporary: false };
    const { calls, terminal, refreshes } = await runMinder({ processes: [old] });

    assert.deepEqual(
        calls.filter(([name]) => name === 'kill'),
        [['kill', 60]],
    );
    assert.match(terminal[0], /^INFO: minder\.js replaced the copy that was running \(pid 60; version 0/);
    assert.equal(refreshes, 1);
});

/** How long, in ms, the loops slept in all. */
const slept = (sleeps) => sleeps.reduce((sum, ms) => sum + ms, 0);

test('the map is opened once per run, and not again after it exits, even past its retry interval', async () => {
    const processes = [];
    const { runs, sleeps } = await runMinder({
        hosts: networkWithHome(16),
        table: [netmapService],
        options: { netmap: true, interval: 10000 },
        processes,
        loops: 25,
        betweenLoops: (loop) => {
            // The owner closes its window, which stops it.
            if (loop === 1)
                processes.splice(
                    processes.findIndex((p) => p.filename === NETMAP_SCRIPT),
                    1,
                );
        },
    });

    assert.ok(slept(sleeps) > 2 * NETMAP_RETRY_MS, 'the run outlasts the retry interval twice over');
    assert.deepEqual(mapRuns(runs), [[NETMAP_SCRIPT, 1]]);
    assert.deepEqual(processes, [], 'nothing reopened it');
});

test('a map already open when minder starts counts as its one opening, so closing it keeps it closed', async () => {
    const processes = [{ filename: NETMAP_SCRIPT, args: [], threads: 1, pid: 40, temporary: false }];
    const { runs, sleeps } = await runMinder({
        hosts: networkWithHome(16),
        table: [netmapService],
        options: { netmap: true, interval: 10000 },
        processes,
        loops: 25,
        betweenLoops: (loop) => {
            if (loop === 1) processes.splice(0, 1);
        },
    });

    assert.ok(slept(sleeps) > 2 * NETMAP_RETRY_MS);
    assert.deepEqual(mapRuns(runs), []);
});

test('regular refreshes run with the map closed while servers are left to root or backdoor', async () => {
    const { times, snapshot } = await runMinder({
        hosts: networkWithHome(8),
        table: [netmapService],
        options: { netmap: true, interval: 10000 },
        homeRamLimits: true,
        loops: 4,
    });

    assert.equal(snapshot.completed, false);
    assert.deepEqual(refreshTimes(times), [0, 3000, 6000, 9000]);
});

/** network(), with every server rooted and backdoored, and home `maxRam` GB. */
function completedNetwork(maxRam = 16) {
    const hosts = networkWithHome(maxRam);
    for (const host of ['n00dles', 'iron-gym']) Object.assign(hosts[host], { rooted: true, backdoored: true });
    return hosts;
}

test('once a refresh finds every server rooted and backdoored, regular refreshes stop', async () => {
    const { times, sleeps, snapshot, runs } = await runMinder({
        hosts: completedNetwork(),
        table: [netmapService],
        options: { netmap: true, interval: 10000 },
        loops: 4,
    });

    assert.equal(snapshot.completed, true);
    assert.deepEqual(refreshTimes(times), [0], 'only the refresh at start');
    assert.deepEqual(sleeps, [10000, 10000, 10000, 10000]);
    assert.deepEqual(mapRuns(runs), [[NETMAP_SCRIPT, 1]], 'the map still opens');
});

test('when completed, a refresh request still refreshes', async () => {
    const { times } = await runMinder({
        hosts: completedNetwork(),
        options: { netmap: true, interval: 10000 },
        loops: 4,
        betweenLoops: (loop, files) => {
            if (loop === 2) files[REFRESH_REQUEST_FILE] = 'refresh';
        },
    });

    assert.deepEqual(refreshTimes(times), [0, 20000]);
});

test('a refresh that finds a new server to root clears the flag, and regular refreshes resume', async () => {
    const hosts = completedNetwork();
    const { times, snapshot } = await runMinder({
        hosts,
        options: { netmap: true, interval: 10000 },
        loops: 5,
        betweenLoops: (loop, files) => {
            if (loop !== 1) return;
            // A server that needs a port opener minder does not have.
            hosts.home.links.push('new-server');
            hosts['new-server'] = { links: ['home'], ports: 1, level: 1 };
            files[REFRESH_REQUEST_FILE] = 'refresh';
        },
    });

    assert.equal(snapshot.completed, false);
    assert.deepEqual(refreshTimes(times), [0, 10000, 13000, 16000, 19000]);
});

test('a snapshot written as not completed, as by refresh-network.js run by hand, is refreshed on the next pass', async () => {
    const { times } = await runMinder({
        hosts: completedNetwork(),
        options: { netmap: true, interval: 10000 },
        loops: 4,
        betweenLoops: (loop, files) => {
            if (loop !== 1) return;
            const written = JSON.parse(files[SNAPSHOT_FILE]);
            files[SNAPSHOT_FILE] = JSON.stringify({ ...written, completed: false });
        },
    });

    // The network is still completed, so that refresh writes it so again.
    assert.deepEqual(refreshTimes(times), [0, 10000]);
});

test('rooting from the snapshot never marks it completed; only a refresh does', async () => {
    const hosts = completedNetwork();
    Object.assign(hosts.n00dles, { rooted: false, backdoored: false });
    const { snapshot, times } = await runMinder({ hosts, options: { netmap: true, interval: 10000 }, loops: 2 });

    assert.equal(hosts.n00dles.rooted, true, 'minder rooted it');
    assert.equal(snapshot.completed, false, 'rooted, but not backdoored');
    assert.deepEqual(refreshTimes(times), [0, 3000]);
});

test('--no-netmap refreshes only at start, whether or not the network is completed', async () => {
    for (const hosts of [network(), completedNetwork()]) {
        const { refreshes, sleeps } = await runMinder({ hosts, options: { netmap: false, interval: 10000 }, loops: 4 });

        assert.equal(refreshes, 1);
        assert.deepEqual(sleeps, [10000, 10000, 10000, 10000]);
    }
});
