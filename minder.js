// Supervisor for a fresh game or a freshly destroyed bitnode: no singularity,
// no source files, a small home. It works from the network snapshot, which
// refresh-network.js writes, so it pays for no scanning of its own. Each loop
// it roots whatever the owned port openers can now open and launches any
// service that is due.
import { CRAWLER_SCRIPT } from './data/darknet.js';
import {
    AUTO_BACKDOOR_SCRIPT,
    BACKDOOR_RETRY_MS,
    DARKNET_RETRY_MS,
    MINDER_INTERVAL_MS,
    MINDER_LAUNCHES_DARKNET,
    REFRESH_POLL_MS,
    REFRESHER_SCRIPT,
} from './data/settings.js';
import { getConfiguration, log } from './lib/config.js';
import {
    backdoorTargets,
    crackFromSnapshot,
    ownedOpenerPrograms,
    readSnapshot,
    takeRefreshRequest,
    writeSnapshot,
} from './lib/snapshot.js';

/** @type {[string, string | number | boolean | string[]][]} */
const argsSchema = [
    ['interval', MINDER_INTERVAL_MS], // Milliseconds between loops
    // Launch darknet-crawler.js once DarkscapeNavigator.exe is on home. A
    // boolean flag cannot be switched off from the command line; set
    // "darknet": false in minder.js.config.txt to keep the crawler off.
    ['darknet', MINDER_LAUNCHES_DARKNET],
];

/**
 * A script to keep launched on home.
 * @typedef {object} Service
 * @property {string} script
 * @property {(string | number | boolean)[]} args
 * @property {number} intervalMs least time between two launch attempts
 * @property {(ns: NS) => boolean} shouldRun checked only once it is due
 */

//----------------------------------------------------------------------------
/**
 * Whether the snapshot holds a server auto-backdoor.js would take.
 * @param {NS} ns
 */
export function backdoorWanted(ns) {
    const snapshot = readSnapshot(ns);

    return snapshot !== null && backdoorTargets(snapshot, ns.getHackingLevel()).length > 0;
}

//----------------------------------------------------------------------------
/**
 * Whether the darknet can be reached: the crawler's ns.dnet calls need
 * DarkscapeNavigator.exe on home.
 * @param {NS} ns
 */
export function darknetReachable(ns) {
    // ICEBOX: 2026-12-08, #28 - singularity route deferred. Darknet access,
    // DarkscapeNavigator, buy program, purchaseProgram, TOR router, BitNode
    // 15, source file 15. The game also grants darknet access in BitNode 15
    // or with its source file (hasDarknetAccess in darknetAuthUtils.ts), and
    // Singularity can buy the program. Prefer those routes once the owner
    // has them; until then only the program on home counts.
    return ns.fileExists(ns.enums.ProgramName.darkscape, 'home');
}

/** @type {Service[]} */
export const services = [
    { script: AUTO_BACKDOOR_SCRIPT, args: [], intervalMs: BACKDOOR_RETRY_MS, shouldRun: backdoorWanted },
    { script: CRAWLER_SCRIPT, args: [], intervalMs: DARKNET_RETRY_MS, shouldRun: darknetReachable },
];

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
/**
 * Runs the refresher and waits for it to exit.
 * @param {NS} ns
 */
async function refreshSnapshot(ns) {
    const pid = ns.run(REFRESHER_SCRIPT);

    if (pid === 0) {
        log(ns, `WARNING: Could not launch ${REFRESHER_SCRIPT} to refresh the network snapshot.`, true);
        return;
    }

    while (ns.isRunning(pid)) await ns.sleep(REFRESH_POLL_MS);
}

//----------------------------------------------------------------------------
/** @param {NS} ns */
export async function main(ns) {
    const options = getConfiguration(ns, argsSchema);

    if (!options) return;

    ns.disableLog('ALL');

    const lastAttempt = new Map();
    let starting = true;
    const table = options.darknet ? services : services.filter((service) => service.script !== CRAWLER_SCRIPT);

    while (true) {
        // Taken first so a request made before startup is not run twice.
        const asked = takeRefreshRequest(ns);

        if (asked || starting || readSnapshot(ns) === null) await refreshSnapshot(ns);

        starting = false;

        const snapshot = readSnapshot(ns);

        if (snapshot === null) {
            log(ns, 'WARNING: There is no network snapshot, so nothing was cracked.');
        } else {
            const programs = ownedOpenerPrograms(ns);
            const rooted = crackFromSnapshot(ns, snapshot, programs);

            if (rooted.length > 0 || programs.join() !== snapshot.openers.join()) {
                snapshot.openers = programs;
                writeSnapshot(ns, snapshot);
            }

            for (const server of rooted) log(ns, `SUCCESS: Rooted ${server.hostname}.`, true);
        }

        launchDueServices(ns, table, lastAttempt, Date.now());

        await ns.sleep(Number(options.interval));
    }
}
