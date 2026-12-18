// Puts a stasis link on the darknet server it runs on, or with --unlink
// takes it off, reports the result, and exits. darknet-crawler.js starts it
// on a keeper to link it and on a linked server that is no longer a keeper
// to free the link. Unlinking also takes the server's backdoor flag off
// (src/DarkNet/effects/effects.ts). The 12 GB of setStasisLink is held only
// while it runs, up to 30 s.
import { DEFAULT_REPORT_PORT } from '../data/darknet.js';
import { getConfiguration, log } from '../lib/config.js';
import { sendReport } from '../lib/darknet.js';

/** @type {[string, string | number | boolean | string[]][]} */
const argsSchema = [
    ['report-port', DEFAULT_REPORT_PORT], // The crawler's --report-port
    ['unlink', false], // Take this server's stasis link off instead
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
    const link = !options.unlink;

    if (link && ns.dnet.getStasisLinkedServers().length >= ns.dnet.getStasisLinkLimit())
        return log(ns, 'INFO: Every stasis link the game allows is in use.');

    const result = await ns.dnet.setStasisLink(link);

    if (!result.success)
        return log(ns, `WARNING: Stasis link not ${link ? 'set' : 'removed'} on ${host}: ${result.message}`);

    sendReport(ns, Number(options['report-port']), {
        from: host,
        at: Date.now(),
        servers: { [host]: { stasis: link } },
    });
}
