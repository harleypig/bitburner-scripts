// Loots the darknet server it runs on, once, then exits: opens every .cache
// file, frees the RAM the server's owner holds, opens what that leaves
// behind, and reports to the collector on home. darknet-crawler.js starts
// it each loop; it holds openCache's and memoryReallocation's RAM only
// while it runs.
import { getConfiguration } from './helpers.js';
import { STORM_SEED, sendReport } from './lib/darknet.js';

/** @type {[string, string | number | boolean | string[]][]} */
const argsSchema = [
    ['report-port', 20], // The crawler's --report-port
    ['keep-blocked-ram', false], // Do not call memoryReallocation
    ['storm-seed', false], // Run STORM_SEED.exe if it is here; see darknet-crawler.js --storm-seed for the cost
];

export function autocomplete(data) {
    data.flags(argsSchema);
    return [];
}

//----------------------------------------------------------------------------
/**
 * Opens every .cache file on `host`.
 * @param {NS} ns
 * @param {string} host
 * @returns {string[]} what each held
 */
function openCaches(ns, host) {
    return ns.ls(host, '.cache').map((file) => `${file}: ${ns.dnet.openCache(file, true).message}`);
}

//----------------------------------------------------------------------------
/** @param {NS} ns */
export async function main(ns) {
    const options = getConfiguration(ns, argsSchema);

    if (!options) return;

    ns.disableLog('ALL');

    const host = ns.getHostname();
    const messages = openCaches(ns, host);
    let reallocations = 0;

    // Each call frees part of the block; the last one leaves caches behind.
    while (!options['keep-blocked-ram'] && ns.dnet.getServerDetails(host).blockedRam > 0) {
        if (!(await ns.dnet.memoryReallocation(host)).success) break;

        reallocations++;
    }

    messages.push(...openCaches(ns, host));

    if (options['storm-seed'] && ns.fileExists(STORM_SEED, host)) {
        ns.dnet.unleashStormSeed();
        messages.push(`${STORM_SEED}: unleashed`);
    }

    if (messages.length === 0 && reallocations === 0) return;

    sendReport(ns, Number(options['report-port']), {
        from: host,
        at: Date.now(),
        loot: { [host]: { caches: messages.length, reallocations, messages } },
    });
}
