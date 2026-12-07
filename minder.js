// Supervisor for a fresh game or a freshly destroyed bitnode: no singularity,
// no source files, a small home. Each loop it roots whatever has become
// crackable and launches any service that is due.
import { getConfiguration, log } from './helpers.js';
import { crackNetwork } from './lib/Server.js';

/** @type {[string, string | number | boolean | string[]][]} */
const argsSchema = [
    ['interval', 10000], // Milliseconds between loops
];

/**
 * A script to keep launched on home.
 * @typedef {object} Service
 * @property {string} script
 * @property {(string | number | boolean)[]} args
 * @property {number} intervalMs least time between two launch attempts
 * @property {(ns: NS) => boolean} shouldRun checked only once it is due
 */

/** Empty until the first services are chosen. @type {Service[]} */
export const services = [];

export function autocomplete(data) {
    data.flags(argsSchema);
    return [];
}

//----------------------------------------------------------------------------
/**
 * Launches every service in `table` that is due, not already running, and
 * wants to run. A failed launch still counts as an attempt, so a script that
 * does not fit in RAM is retried once per interval rather than every loop.
 * @param {NS} ns
 * @param {Service[]} table
 * @param {Map<Service, number>} lastAttempt when each service was last tried
 * @param {number} now milliseconds, on the same clock as `lastAttempt`
 */
export function launchDueServices(ns, table, lastAttempt, now) {
    for (const service of table) {
        const last = lastAttempt.get(service);

        if (last !== undefined && now - last < service.intervalMs) continue;

        if (ns.isRunning(service.script, 'home', ...service.args)) continue;

        if (!service.shouldRun(ns)) continue;

        lastAttempt.set(service, now);

        if (ns.run(service.script, 1, ...service.args) === 0) {
            log(ns, `WARNING: Could not launch ${service.script} (see this script's log for the game's reason).`, true);
        } else {
            log(ns, `INFO: Launched ${service.script} ${service.args.join(' ')}`.trimEnd());
        }
    }
}

//----------------------------------------------------------------------------
/** @param {NS} ns */
export async function main(ns) {
    const options = getConfiguration(ns, argsSchema);

    if (!options) return;

    ns.disableLog('ALL');

    const lastAttempt = new Map();

    while (true) {
        for (const server of crackNetwork(ns)) log(ns, `SUCCESS: Rooted ${server.hostname}.`, true);

        launchDueServices(ns, services, lastAttempt, Date.now());

        await ns.sleep(Number(options.interval));
    }
}
