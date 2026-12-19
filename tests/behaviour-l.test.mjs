// Drives lib/snapshot.js and refresh-network.js under Node against the fake
// network: what a snapshot records, connect routes, reading a missing or
// foreign file, refresh requests, cracking from a snapshot, and which
// servers are backdoor targets.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';

import { fakeNetwork } from './lib/fake-network.mjs';
import { repoDir } from './lib/game-source.mjs';

const { SNAPSHOT_FILE } = await import(join(repoDir, 'data', 'settings.js'));
const { addRoutes, backdoorTargets, crackFromSnapshot, readSnapshot, requestRefresh, takeRefreshRequest } =
    await import(join(repoDir, 'lib', 'snapshot.js'));
const refresher = await import(join(repoDir, 'bin', 'refresh-network.js'));

/** home - CSEC - avmnite-02h, with CSEC backdoored; plus a hacknet server. */
function network() {
    return {
        home: { links: ['CSEC', 'hacknet-server-0'], rooted: true, ours: true, maxRam: 8 },
        CSEC: { links: ['home', 'avmnite-02h'], rooted: true, backdoored: true, ports: 1, level: 50, money: 0 },
        'avmnite-02h': { links: ['CSEC'], ports: 2, level: 200, maxRam: 32, money: 5e6, security: 10 },
        'hacknet-server-0': { links: ['home'], rooted: true, hacknet: true, maxRam: 1 },
    };
}

/** Runs the refresher and returns what it wrote, read back the reader's way. */
async function refresh(programs = ['NUKE.exe', 'BruteSSH.exe']) {
    const { ns, files } = fakeNetwork(network(), programs);

    await refresher.main({ ...ns, getScriptName: () => 'bin/refresh-network.js', print: () => {} });

    return { snapshot: readSnapshot(ns), files, ns };
}

test('the refresher records every server and reads back the same', async () => {
    const { snapshot } = await refresh();

    assert.deepEqual(snapshot.openers, ['BruteSSH.exe']);
    assert.deepEqual(
        snapshot.servers.find((s) => s.hostname === 'avmnite-02h'),
        {
            hostname: 'avmnite-02h',
            parent: 'CSEC',
            route: 'connect CSEC;connect avmnite-02h',
            portsNeeded: 2,
            hackLevelNeeded: 200,
            maxMoney: 5e6,
            minSecurity: 10,
            maxRam: 32,
            rooted: false,
            backdoored: false,
            ours: false,
        },
    );
    assert.deepEqual(
        snapshot.servers.map((s) => [s.hostname, s.parent]),
        [
            ['home', null],
            ['CSEC', 'home'],
            ['hacknet-server-0', 'home'],
            ['avmnite-02h', 'CSEC'],
        ],
    );
    assert.equal(snapshot.servers.find((s) => s.hostname === 'hacknet-server-0').ours, true);
});

test('live values are never stored', async () => {
    const { files } = await refresh();

    assert.doesNotMatch(files[SNAPSHOT_FILE], /usedRam|moneyAvailable|hackDifficulty/);
});

test('routes go through each parent, and start again at a backdoored server', () => {
    const servers = [
        { hostname: 'home', parent: null, backdoored: false },
        { hostname: 'a', parent: 'home', backdoored: false },
        { hostname: 'b', parent: 'a', backdoored: false },
        { hostname: 'c', parent: 'b', backdoored: true },
        { hostname: 'd', parent: 'c', backdoored: false },
    ];

    addRoutes(servers);

    assert.deepEqual(
        servers.map((s) => s.route),
        ['home', 'home;connect a', 'home;connect a;connect b', 'connect c', 'connect c;connect d'],
    );
});

test('a missing, unreadable or other-version file reads as no snapshot', () => {
    const read = (text) =>
        readSnapshot(fakeNetwork({}, [], { files: text === undefined ? {} : { [SNAPSHOT_FILE]: text } }).ns);

    assert.equal(read(undefined), null);
    assert.equal(read('{"version": 1, "servers": ['), null);
    assert.equal(read('{"version": 0, "servers": []}'), null);
    assert.deepEqual(read('{"version": 1, "servers": []}'), { version: 1, servers: [] });
});

test('a refresh request is seen once', () => {
    const { ns } = fakeNetwork({});

    assert.equal(takeRefreshRequest(ns), false);

    requestRefresh(ns);

    assert.equal(takeRefreshRequest(ns), true);
    assert.equal(takeRefreshRequest(ns), false);
});

test('cracking from a snapshot roots only what the owned openers allow, and marks it', async () => {
    const hosts = network();
    const { ns, calls } = fakeNetwork(hosts, ['NUKE.exe', 'BruteSSH.exe', 'FTPCrack.exe']);
    const snapshot = {
        servers: [
            { hostname: 'home', rooted: true, portsNeeded: 0 },
            { hostname: 'avmnite-02h', rooted: false, portsNeeded: 2 },
        ],
    };

    assert.deepEqual(crackFromSnapshot(ns, snapshot, ['BruteSSH.exe']), []);
    assert.deepEqual(calls, []);

    const rooted = crackFromSnapshot(ns, snapshot, ['BruteSSH.exe', 'FTPCrack.exe']);

    assert.deepEqual(
        rooted.map((s) => s.hostname),
        ['avmnite-02h'],
    );
    assert.equal(snapshot.servers[1].rooted, true);
    assert.equal(hosts['avmnite-02h'].rooted, true);
});

test('backdoor targets are rooted, not ours, not backdoored, within level, and never the world daemon', () => {
    const server = (hostname, extra = {}) => ({
        hostname,
        rooted: true,
        backdoored: false,
        ours: false,
        hackLevelNeeded: 10,
        ...extra,
    });
    const snapshot = {
        servers: [
            server('home', { ours: true, hackLevelNeeded: 0 }),
            server('slow', { hackLevelNeeded: 90 }),
            server('quick', { hackLevelNeeded: 5 }),
            server('done', { backdoored: true }),
            server('locked', { rooted: false }),
            server('too-hard', { hackLevelNeeded: 101 }),
            server('w0r1d_d43m0n', { hackLevelNeeded: 1 }),
        ],
    };

    assert.deepEqual(
        backdoorTargets(snapshot, 100).map((s) => s.hostname),
        ['quick', 'slow'],
    );
});
