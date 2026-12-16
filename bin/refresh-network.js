// Walks the network, writes the snapshot other scripts read, and exits.
// It holds the 2 GB of getServer only while it runs.
import { gatherSnapshot, writeSnapshot } from '../lib/snapshot.js';

/** @param {NS} ns */
export async function main(ns) {
    const snapshot = gatherSnapshot(ns);

    writeSnapshot(ns, snapshot);

    ns.print(`INFO: Recorded ${snapshot.servers.length} servers.`);
}
