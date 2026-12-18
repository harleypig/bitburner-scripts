// Forces a neighbouring darknet server to migrate, with the crawler copy on
// it, to another part of the darknet, then exits. Started by
// darknet-crawler.js only with --migrate; see that flag for the cost.
import { log } from '../lib/config.js';

/** @param {NS} ns */
export async function main(ns) {
    const [target] = ns.args;

    if (typeof target !== 'string') return log(ns, 'ERROR: Pass the server to migrate.', true);

    // Charge builds with each call; the server moves at 100%.
    while (true) {
        const result = await ns.dnet.induceServerMigration(target);

        if (!result.success || result.progress >= 1) return;
    }
}
