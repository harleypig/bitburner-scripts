// Walks the network, writes the snapshot other scripts read, and exits.
// It holds the 2 GB of getServer only while it runs.
import { claimServer } from '../lib/instances.js';
import { gatherSnapshot, writeSnapshot } from '../lib/snapshot.js';

/** @param {NS} ns */
export async function main(ns) {
    // No ns.kill: its 0.5 GB would stop it fitting beside minder.js on an
    // 8 GB home. It runs for moments, so it rejects even an older copy.
    if (claimServer(ns, ns.ps()) === null) return;

    const snapshot = gatherSnapshot(ns);

    writeSnapshot(ns, snapshot);

    ns.print(`INFO: Recorded ${snapshot.servers.length} servers.`);
}
