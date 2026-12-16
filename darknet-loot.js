// Opens every .cache file on the darknet server it runs on, reports to the
// collector on home, runs STORM_SEED.exe if it is here (unless
// --no-storm-seed), and exits. darknet-crawler.js starts it when a cache or
// a seed is there; it holds openCache's RAM only while it runs. Freeing
// blocked RAM is darknet-free-ram.js's.
import { getConfiguration } from './helpers.js';
import { DEFAULT_REPORT_PORT, STORM_SEED, sendReport } from './lib/darknet.js';

/** @type {[string, string | number | boolean | string[]][]} */
const argsSchema = [
    ['report-port', DEFAULT_REPORT_PORT], // The crawler's --report-port
    ['no-storm-seed', false], // Leave STORM_SEED.exe alone; see darknet-crawler.js --no-storm-seed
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

    const seed = !options['no-storm-seed'] && ns.fileExists(STORM_SEED, host);
    const events = messages.map((message) => ({ at: Date.now(), server: host, message: `opened ${message}` }));

    if (seed) events.push({ at: Date.now(), server: host, message: `unleashed the storm seed on ${host}` });

    if (events.length === 0) return ns.print('Nothing to open or unleash.');

    // Sent first: the storm restarts this server unless it is stationary or
    // stasis-linked, which kills this script.
    sendReport(ns, Number(options['report-port']), {
        from: host,
        at: Date.now(),
        loot: { [host]: { caches: messages.length, messages } },
        events,
    });

    if (!seed) return;

    ns.print(`Unleashing ${STORM_SEED}.`);
    ns.dnet.unleashStormSeed();
}
