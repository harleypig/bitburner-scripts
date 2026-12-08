// Drives lib/Server.js under Node against a small fake network, for network
// discovery, the queries, and when a server is and is not cracked.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';

import { fakeNetwork } from './lib/fake-network.mjs';
import { repoDir } from './lib/game-source.mjs';

const { Server, crackNetwork, discoverNetwork } = await import(join(repoDir, 'lib', 'Server.js'));
const { ownedOpenerPrograms } = await import(join(repoDir, 'lib', 'snapshot.js'));

/** home links to two servers that link to each other, and on to a third. */
function network() {
    return {
        home: { links: ['n00dles', 'foodnstuff', 'hacknet-server-0'], rooted: true, maxRam: 8, usedRam: 3 },
        n00dles: { links: ['home', 'foodnstuff'], ports: 0, level: 1, maxRam: 4 },
        foodnstuff: { links: ['home', 'n00dles', 'iron-gym'], ports: 1, level: 10, maxRam: 16, usedRam: 2 },
        'iron-gym': { links: ['foodnstuff'], ports: 2, level: 100, maxRam: 32 },
        'hacknet-server-0': { links: ['home'], rooted: true, hacknet: true, maxRam: 1 },
    };
}

test('discovery finds every server once, home first', () => {
    const { ns } = fakeNetwork(network());

    const names = discoverNetwork(ns).map((server) => server.hostname);

    assert.deepEqual(names, ['home', 'n00dles', 'foodnstuff', 'hacknet-server-0', 'iron-gym']);
});

test('the queries report what the game holds for the server', () => {
    const { ns } = fakeNetwork(network());
    const server = new Server(ns, 'foodnstuff');

    assert.equal(server.isRooted(), false);
    assert.equal(server.maxRamGb(), 16);
    assert.equal(server.usedRamGb(), 2);
    assert.equal(server.freeRamGb(), 14);
    assert.equal(server.portsNeeded(), 1);
    assert.equal(server.hackLevelNeeded(), 10);
});

test('only the port openers on home are owned', () => {
    const { ns } = fakeNetwork(network(), ['NUKE.exe', 'relaySMTP.exe', 'BruteSSH.exe']);

    assert.deepEqual(ownedOpenerPrograms(ns), ['BruteSSH.exe', 'relaySMTP.exe']);
});

test('enough openers: ports are opened, then the server is nuked', () => {
    const hosts = network();
    const { ns, calls } = fakeNetwork(hosts, ['NUKE.exe', 'BruteSSH.exe', 'FTPCrack.exe']);

    assert.equal(new Server(ns, 'iron-gym').crack(), true);
    assert.equal(hosts['iron-gym'].rooted, true);
    assert.deepEqual(calls, [
        ['brutessh', 'iron-gym'],
        ['ftpcrack', 'iron-gym'],
        ['nuke', 'iron-gym'],
    ]);
});

test('too few openers: the server is left untouched', () => {
    const hosts = network();
    const { ns, calls } = fakeNetwork(hosts, ['NUKE.exe', 'BruteSSH.exe']);
    const server = new Server(ns, 'iron-gym');

    assert.equal(server.canCrack(), false);
    assert.equal(server.crack(), false);
    assert.equal(hosts['iron-gym'].rooted, undefined);
    assert.deepEqual(calls, []);
});

test('a rooted server is not cracked again, and a hacknet server is never asked for ports', () => {
    const { ns, calls } = fakeNetwork(network(), ['NUKE.exe', 'BruteSSH.exe']);

    assert.equal(new Server(ns, 'hacknet-server-0').crack(), false);
    assert.equal(new Server(ns, 'home').canCrack(), false);
    assert.deepEqual(calls, []);
});

test('the network crack returns only what it rooted this time', () => {
    const hosts = network();
    const { ns } = fakeNetwork(hosts, ['NUKE.exe', 'BruteSSH.exe']);

    const first = crackNetwork(ns).map((server) => server.hostname);
    const second = crackNetwork(ns).map((server) => server.hostname);

    assert.deepEqual(first, ['n00dles', 'foodnstuff']);
    assert.deepEqual(second, []);
    assert.equal(hosts['iron-gym'].rooted, undefined);
});
