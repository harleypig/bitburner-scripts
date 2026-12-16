// Drives ownedOpenerPrograms in lib/snapshot.js under Node against a small
// fake network.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';

import { fakeNetwork } from './lib/fake-network.mjs';
import { repoDir } from './lib/game-source.mjs';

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

test('only the port openers on home are owned', () => {
    const { ns } = fakeNetwork(network(), ['NUKE.exe', 'relaySMTP.exe', 'BruteSSH.exe']);

    assert.deepEqual(ownedOpenerPrograms(ns), ['BruteSSH.exe', 'relaySMTP.exe']);
});
