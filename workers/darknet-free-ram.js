// Frees the RAM a darknet server's owner holds, then exits and reports how
// many calls it took. darknet-crawler.js starts it with as many threads as
// fit, on the blocked server itself or on a neighbour of it; each call frees
// more with more threads (src/DarkNet/effects/ramblock.ts). It holds only
// memoryReallocation, so one thread fits beside the crawler.
import { DEFAULT_REPORT_PORT } from '../data/darknet.js';
import { getConfiguration } from '../lib/config.js';
import { sendReport } from '../lib/darknet.js';

/** @type {[string, string | number | boolean | string[]][]} */
const argsSchema = [
    ['target', ''], // The blocked server: this one, or a cracked one directly connected to it
    ['report-port', DEFAULT_REPORT_PORT], // The crawler's --report-port
];

export function autocomplete(data) {
    data.flags(argsSchema);
    return [];
}

//----------------------------------------------------------------------------
/** @param {NS} ns */
export async function main(ns) {
    const options = getConfiguration(ns, argsSchema);

    if (!options) return;

    ns.disableLog('ALL');

    const target = String(options.target);
    let reallocations = 0;

    // Required rather than defaulted: ns.getHostname would cost 0.05 GB
    // more, and one thread of this script must fit in what the crawler
    // leaves on a server.
    if (target === '') return ns.print('ERROR: Pass --target, the server to free.');

    ns.print(`Freeing the blocked RAM on ${target}.`);

    // A call fails once nothing is left to free, or the target is gone.
    for (;;) {
        const result = await ns.dnet.memoryReallocation(target);

        if (!result.success) {
            ns.print(`Stopped after ${reallocations} call(s): ${result.message}`);
            break;
        }

        reallocations++;
        ns.print(result.message);
    }

    if (reallocations === 0) return;

    sendReport(ns, Number(options['report-port']), {
        from: target,
        at: Date.now(),
        loot: { [target]: { reallocations } },
        events: [{ at: Date.now(), server: target, message: `freer stopped after ${reallocations} call(s)` }],
    });
}
