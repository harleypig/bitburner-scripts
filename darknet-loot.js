// Opens every .cache file on the darknet server it runs on, reports to the
// collector on home, and exits. darknet-crawler.js starts it when a cache is
// there; it holds openCache's RAM only while it runs. Freeing blocked RAM is
// darknet-free-ram.js's.
import { getConfiguration } from './helpers.js';
import { STORM_SEED, sendReport } from './lib/darknet.js';

/** @type {[string, string | number | boolean | string[]][]} */
const argsSchema = [
    ['report-port', 20], // The crawler's --report-port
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

    for (const message of messages) ns.print(message);

    if (options['storm-seed'] && ns.fileExists(STORM_SEED, host)) {
        ns.dnet.unleashStormSeed();
        messages.push(`${STORM_SEED}: unleashed`);
    }

    if (messages.length === 0) return ns.print('No .cache files to open.');

    sendReport(ns, Number(options['report-port']), {
        from: host,
        at: Date.now(),
        loot: { [host]: { caches: messages.length, messages } },
        events: messages.map((message) => ({ at: Date.now(), server: host, message: `opened ${message}` })),
    });
}
