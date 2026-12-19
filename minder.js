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
    MINDER_SHOWS_NETMAP,
    NETMAP_HOME_RAM,
    NETMAP_REFRESH_MS,
    NETMAP_RETRY_MS,
    NETMAP_SCRIPT,
    REFRESH_POLL_MS,
    REFRESHER_SCRIPT,
} from './data/settings.js';
import { getConfiguration, log } from './lib/config.js';
import { claimServer } from './lib/instances.js';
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
    // Launch darknet-crawler.js once DarkscapeNavigator.exe is on home.
    // --no-darknet keeps the crawler off for one run; "darknet": false in
    // minder.js.config.txt keeps it off for every run.
    ['darknet', MINDER_LAUNCHES_DARKNET],
    // Open bin/netmap.js once, when home has the RAM for it beside minder.js
    // and the refresher, and refresh the snapshot it draws every 3 seconds
    // until every server is rooted and backdoored. --no-netmap does neither.
    ['netmap', MINDER_SHOWS_NETMAP],
];

/**
 * A script to keep launched on home.
 * @typedef {object} Service
 * @property {string} script
 * @property {(string | number | boolean)[]} args
 * @property {number} intervalMs least time between two launch attempts
 * @property {(ns: NS) => boolean} shouldRun checked only once it is due
 * @property {boolean} [once] launched at most once per run of minder.js, and
 *   not at all if it is already running when first due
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

// Each run of minder.js that has said the map is waiting, by its ns. The game
// loads a script's module once for every copy it runs, so a plain flag would
// be shared between copies.
const toldMapWaits = new WeakSet();

//----------------------------------------------------------------------------
/**
 * Whether home, by the snapshot, has the RAM to keep the map open beside
 * minder.js and the refresher. Says once per run, on the terminal too, why
 * the map is waiting.
 * @param {NS} ns
 */
export function netmapFits(ns) {
    const home = readSnapshot(ns)?.servers.find((server) => server.hostname === 'home');

    if (home === undefined) return false;

    if (home.maxRam >= NETMAP_HOME_RAM) return true;

    if (!toldMapWaits.has(ns)) {
        log(
            ns,
            `INFO: The network map opens once home has ${NETMAP_HOME_RAM} GB of RAM; it has ${home.maxRam} GB.`,
            true,
        );
        toldMapWaits.add(ns);
    }

    return false;
}

/** @type {Service[]} */
export const services = [
    { script: AUTO_BACKDOOR_SCRIPT, args: [], intervalMs: BACKDOOR_RETRY_MS, shouldRun: backdoorWanted },
    { script: CRAWLER_SCRIPT, args: [], intervalMs: DARKNET_RETRY_MS, shouldRun: darknetReachable },
    { script: NETMAP_SCRIPT, args: [], intervalMs: NETMAP_RETRY_MS, shouldRun: netmapFits, once: true },
];

export function autocomplete(data) {
    data.flags(argsSchema);
    return [];
}

//----------------------------------------------------------------------------
/**
 * Launches every service in `table` that is due, not already running on
 * home with any arguments, and wants to run. A failed launch still counts as
 * an attempt, so a script that does not fit in RAM is retried once per
 * interval rather than every loop. A `once` service, once launched or found
 * running, is never due again: its last attempt is set to +Infinity.
 * @param {NS} ns
 * @param {Service[]} table
 * @param {Map<Service, number>} lastAttempt when each service was last tried
 * @param {number} now milliseconds, on the same clock as `lastAttempt`
 */
export function launchDueServices(ns, table, lastAttempt, now) {
    const running = new Set(ns.ps('home').map((process) => process.filename));

    for (const service of table) {
        const last = lastAttempt.get(service);

        if (last !== undefined && now - last < service.intervalMs) continue;

        if (running.has(service.script)) {
            if (service.once) lastAttempt.set(service, Number.POSITIVE_INFINITY);

            continue;
        }

        if (!service.shouldRun(ns)) continue;

        const launched = ns.run(service.script, 1, ...service.args) !== 0;

        lastAttempt.set(service, launched && service.once ? Number.POSITIVE_INFINITY : now);

        if (launched) {
            log(ns, `INFO: Launched ${service.script} ${service.args.join(' ')}`.trimEnd());
        } else {
            log(ns, `WARNING: Could not launch ${service.script} (see this script's log for the game's reason).`, true);
        }
    }
}

//----------------------------------------------------------------------------
/**
 * Runs the refresher and waits for it to exit. A copy that finds another
 * already running exits at once, which counts as launched.
 * @param {NS} ns
 * @returns {Promise<boolean>} false when it could not be launched
 */
async function refreshSnapshot(ns) {
    const pid = ns.run(REFRESHER_SCRIPT);

    if (pid === 0) return false;

    while (ns.isRunning(pid)) await ns.sleep(REFRESH_POLL_MS);

    return true;
}

//----------------------------------------------------------------------------
/**
 * The least time from one refresh to the next that the clock alone makes
 * due: none at all once the snapshot says nothing is left to root or
 * backdoor. A request, a start or a missing snapshot still refreshes.
 * @param {NS} ns
 * @param {number} refreshMs what --netmap asks for
 */
function regularRefreshMs(ns, refreshMs) {
    return readSnapshot(ns)?.completed ? Number.POSITIVE_INFINITY : refreshMs;
}

//----------------------------------------------------------------------------
/** @param {NS} ns */
export async function main(ns) {
    const options = getConfiguration(ns, argsSchema);

    if (!options) return;

    ns.disableLog('ALL');

    if (claimServer(ns, ns.ps(), ns.kill) === null) return;

    const interval = Number(options.interval);
    const refreshMs = options.netmap ? NETMAP_REFRESH_MS : Number.POSITIVE_INFINITY;
    const table = services.filter(
        (service) =>
            (options.darknet || service.script !== CRAWLER_SCRIPT) &&
            (options.netmap || service.script !== NETMAP_SCRIPT),
    );
    const lastAttempt = new Map();
    let starting = true;
    let refreshedAt = 0;
    let workedAt = Number.NEGATIVE_INFINITY;
    let refresherBlocked = false;

    // Each pass refreshes and works only when due, then sleeps until the
    // next of the two is due. Without --netmap, or once every server is
    // rooted and backdoored, the refresh is never due by time, so every pass
    // works and sleeps --interval.
    while (true) {
        // Taken first so a request made before startup is not run twice.
        const asked = takeRefreshRequest(ns);

        const due = Date.now() - refreshedAt >= regularRefreshMs(ns, refreshMs);

        if (asked || starting || readSnapshot(ns) === null || due) {
            if (await refreshSnapshot(ns)) {
                refresherBlocked = false;
            } else {
                // To the terminal once per run of failures, not every pass.
                log(
                    ns,
                    `WARNING: Could not launch ${REFRESHER_SCRIPT} to refresh the network snapshot.`,
                    !refresherBlocked,
                );
                refresherBlocked = true;
            }

            refreshedAt = Date.now();
        }

        starting = false;

        if (Date.now() - workedAt >= interval) {
            tend(ns, table, lastAttempt);
            workedAt = Date.now();
        }

        const nextRefresh = refreshedAt + regularRefreshMs(ns, refreshMs);

        await ns.sleep(Math.max(0, Math.min(workedAt + interval, nextRefresh) - Date.now()));
    }
}

//----------------------------------------------------------------------------
/**
 * One pass of minder's own work: root what the snapshot allows, record it,
 * and launch the services that are due.
 * @param {NS} ns
 * @param {Service[]} table
 * @param {Map<Service, number>} lastAttempt
 */
function tend(ns, table, lastAttempt) {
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
}
