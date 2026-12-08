// Puts a stasis link on the darknet server it runs on, if the game's limit
// allows another, reports it, and exits. Started by darknet-crawler.js only
// with --stasis-link; the 12 GB of setStasisLink is held only while it runs.
import { getConfiguration, log } from './helpers.js';
import { sendReport } from './lib/darknet.js';

/** @type {[string, string | number | boolean | string[]][]} */
const argsSchema = [
    ['report-port', 20], // The crawler's --report-port
];

export function autocomplete(data) {
    data.flags(argsSchema);
    return [];
}

/** @param {NS} ns */
export async function main(ns) {
    const options = getConfiguration(ns, argsSchema);

    if (!options) return;

    const host = ns.getHostname();

    if (ns.dnet.getStasisLinkedServers().length >= ns.dnet.getStasisLinkLimit())
        return log(ns, 'INFO: Every stasis link the game allows is in use.');

    const result = await ns.dnet.setStasisLink(true);

    if (!result.success) return log(ns, `WARNING: No stasis link on ${host}: ${result.message}`);

    sendReport(ns, Number(options['report-port']), {
        from: host,
        at: Date.now(),
        servers: { [host]: { stasis: true } },
    });
}
