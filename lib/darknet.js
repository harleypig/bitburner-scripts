// What the darknet crawler learns, kept under Temp/ in two files for other
// scripts to read for 0 GB, as lib/snapshot.js keeps the network snapshot:
//
// - DETAILS_FILE: the durable knowledge, one record per darknet server
//   keyed by hostname (model, hint, password once cracked, loot, ...).
// - TREE_FILE: the connections each crawler last saw. The darknet moves
//   and restarts servers all the time, so a reader treats it as a sighting,
//   never as a map that still holds.
//
// Copies of the crawler on darknet servers send what they see to a port;
// the copy on home is the only writer of both files. Everything here is a
// top-level function so an importer pays RAM only for what it reaches.

/**
 * Under Temp/, so cleanup.js deletes it, cracked passwords included; the
 * crawler cracks again.
 */
export const DETAILS_FILE = 'Temp/darknet-servers.txt';

/** Under Temp/; volatile by nature, see the header. */
export const TREE_FILE = 'Temp/darknet-tree.txt';

/**
 * Notable events from every copy, one line each, oldest first; the copy on
 * home appends to it and trims it to its --event-log-lines.
 */
export const EVENT_LOG_FILE = 'Temp/darknet-log.txt';

/** The version of the copy running on home, so a newer one can replace it. */
export const HOME_VERSION_FILE = 'Temp/darknet-crawler-version.txt';

/**
 * The version of the darknet scripts. Bump it whenever any file in
 * CRAWLER_FILES changes: a copy replaces a neighbour's crawler, and that
 * server's helper scripts, when they run a lower version or none, because
 * a running script keeps the code it started with when its file is
 * overwritten.
 */
export const CRAWLER_VERSION = 2;

/** Bumped when a file's shape changes; another version reads as missing. */
export const DETAILS_VERSION = 1;
export const TREE_VERSION = 1;

/**
 * Darknet access, bought from the TOR router or in Chongqing
 * (src/Programs/Enums.ts).
 */
export const DARKSCAPE_NAVIGATOR = 'DarkscapeNavigator.exe';

/** The webstorm program unleashStormSeed runs (src/Programs/Enums.ts). */
export const STORM_SEED = 'STORM_SEED.exe';

export const CRAWLER_SCRIPT = 'darknet-crawler.js';
export const LOOT_SCRIPT = 'darknet-loot.js';
export const FREE_RAM_SCRIPT = 'darknet-free-ram.js';
export const PHISH_SCRIPT = 'darknet-phish.js';
export const STASIS_SCRIPT = 'darknet-stasis.js';
export const MIGRATE_SCRIPT = 'darknet-migrate.js';

/** What runs on a darknet server for the crawler, the crawler included. */
export const DARKNET_SCRIPTS = [
    CRAWLER_SCRIPT,
    FREE_RAM_SCRIPT,
    LOOT_SCRIPT,
    PHISH_SCRIPT,
    STASIS_SCRIPT,
    MIGRATE_SCRIPT,
];

/** Everything a copy needs on the server it runs on. */
export const CRAWLER_FILES = [
    CRAWLER_SCRIPT,
    LOOT_SCRIPT,
    FREE_RAM_SCRIPT,
    PHISH_SCRIPT,
    STASIS_SCRIPT,
    MIGRATE_SCRIPT,
    'lib/darknet.js',
    'lib/darknet-solvers.js',
    'helpers.js',
];

/** What ns.port.read returns for an empty port (src/NetscriptPort.ts). */
export const EMPTY_PORT = 'NULL PORT DATA';

/**
 * Response codes the crawler acts on (src/DarkNet/Enums.ts ResponseCodeEnum).
 */
export const AUTH_FAILURE = 401;
export const REQUEST_TIMEOUT = 408;

/**
 * Loot taken from one server, as running totals.
 * @typedef {object} Loot
 * @property {number} caches .cache files opened
 * @property {number} reallocations memoryReallocation calls that freed RAM
 * @property {string[]} messages what the latest caches held, newest last
 */

/**
 * One darknet server. Every field but hostname may be missing until seen.
 * @typedef {object} DarknetRecord
 * @property {string} hostname
 * @property {boolean} [online] false once getServerDetails reports it offline
 * @property {string} [modelId]
 * @property {string} [passwordHint]
 * @property {string} [data] the hint's data, if any
 * @property {string} [passwordFormat]
 * @property {number} [passwordLength]
 * @property {string | null} [password] null until cracked; '' is a real password
 * @property {'cracked' | 'no-solver' | 'failed' | 'offline'} [status]
 * @property {string[]} [logs] heartbleed logs captured while it stays uncracked
 * @property {string} [lastError] why the last crack stopped, if the game said
 * @property {number} [difficulty]
 * @property {number} [depth]
 * @property {number} [maxRam] GB
 * @property {number} [blockedRam] GB still held by the server's owner
 * @property {number} [requiredCharisma]
 * @property {boolean} [isStationary]
 * @property {number} [logTrafficInterval] seconds between the server's own log lines
 * @property {Loot} [loot]
 * @property {boolean} [stasis] a stasis link was applied by us
 * @property {number} [firstSeen] milliseconds since the epoch
 * @property {number} [lastSeen]
 */

/**
 * @typedef {object} DarknetDetails
 * @property {number} version
 * @property {number} updatedAt
 * @property {Record<string, DarknetRecord>} servers
 */

/**
 * @typedef {object} DarknetTree
 * @property {number} version
 * @property {number} updatedAt
 * @property {Record<string, { neighbours: string[], seenAt: number }>} links
 *   what a probe from each server last returned
 */

/**
 * What a crawler sends home each loop.
 * @typedef {object} Report
 * @property {string} from the server the reporting crawler runs on
 * @property {number} at
 * @property {string[]} [neighbours] its probe result
 * @property {Record<string, Partial<DarknetRecord>>} [servers] fields to merge
 * @property {Record<string, Partial<Loot>>} [loot] amounts to add to each server's totals
 * @property {DarknetEvent[]} [events] notable events for EVENT_LOG_FILE
 */

//----------------------------------------------------------------------------
/**
 * Parses a versioned file.
 * @param {NS} ns
 * @param {string} file
 * @param {number} version
 */
function readVersioned(ns, file, version) {
    const text = ns.read(file);

    if (text === '') return null;

    try {
        const parsed = JSON.parse(text);
        return parsed?.version === version ? parsed : null;
    } catch {
        return null;
    }
}

//----------------------------------------------------------------------------
/**
 * @param {NS} ns
 * @returns {DarknetDetails | null} null if missing, unreadable, or another version
 */
export function readDetails(ns) {
    return readVersioned(ns, DETAILS_FILE, DETAILS_VERSION);
}

//----------------------------------------------------------------------------
/**
 * @param {NS} ns
 * @returns {DarknetTree | null} null if missing, unreadable, or another version
 */
export function readTree(ns) {
    return readVersioned(ns, TREE_FILE, TREE_VERSION);
}

//----------------------------------------------------------------------------
/**
 * @param {NS} ns
 * @param {DarknetDetails} details
 * @param {DarknetTree} tree
 */
export function writeDarknetFiles(ns, details, tree) {
    ns.write(DETAILS_FILE, JSON.stringify(details), 'w');
    ns.write(TREE_FILE, JSON.stringify(tree), 'w');
}

//----------------------------------------------------------------------------
/** @returns {DarknetDetails} */
export function emptyDetails() {
    return { version: DETAILS_VERSION, updatedAt: 0, servers: {} };
}

//----------------------------------------------------------------------------
/** @returns {DarknetTree} */
export function emptyTree() {
    return { version: TREE_VERSION, updatedAt: 0, links: {} };
}

//----------------------------------------------------------------------------
/**
 * The record fields getServerDetails gives.
 * @param {DarknetServerDetails & { isOnline: boolean }} details
 * @returns {Partial<DarknetRecord>}
 */
export function fieldsFromDetails(details) {
    if (!details.isOnline) return { online: false, status: 'offline' };

    return {
        online: true,
        modelId: details.modelId,
        passwordHint: details.passwordHint,
        data: details.data,
        passwordFormat: details.passwordFormat,
        passwordLength: details.passwordLength,
        difficulty: details.difficulty,
        depth: details.depth,
        blockedRam: details.blockedRam,
        requiredCharisma: details.requiredCharismaSkill,
        isStationary: details.isStationary,
        logTrafficInterval: details.logTrafficInterval,
    };
}

//----------------------------------------------------------------------------
/**
 * Merges one report into the details and the tree. A field missing from the
 * report leaves the record's value alone.
 * @param {DarknetDetails} details
 * @param {DarknetTree} tree
 * @param {Report} report
 */
export function applyReport(details, tree, report) {
    const at = report.at;

    const recordFor = (hostname) => {
        details.servers[hostname] ??= { hostname, firstSeen: at };
        return details.servers[hostname];
    };

    if (report.neighbours) tree.links[report.from] = { neighbours: report.neighbours, seenAt: at };

    for (const [hostname, fields] of Object.entries(report.servers ?? {})) {
        const record = recordFor(hostname);

        for (const [key, value] of Object.entries(fields)) if (value !== undefined) record[key] = value;

        record.lastSeen = at;
    }

    for (const [hostname, amounts] of Object.entries(report.loot ?? {})) {
        const record = recordFor(hostname);
        const loot = record.loot ?? { caches: 0, reallocations: 0, messages: [] };

        loot.caches += amounts.caches ?? 0;
        loot.reallocations += amounts.reallocations ?? 0;
        loot.messages = [...loot.messages, ...(amounts.messages ?? [])].slice(-10);
        record.loot = loot;
    }

    details.updatedAt = Math.max(details.updatedAt, at);
    tree.updatedAt = Math.max(tree.updatedAt, at);
}

/**
 * One line of EVENT_LOG_FILE.
 * @typedef {object} DarknetEvent
 * @property {number} at milliseconds since the epoch
 * @property {string} server where it happened
 * @property {string} message
 */

//----------------------------------------------------------------------------
/**
 * Appends events to EVENT_LOG_FILE, one line each, and keeps only the last
 * `maxLines`.
 * @param {NS} ns
 * @param {DarknetEvent[]} events
 * @param {number} maxLines
 */
export function appendEventLog(ns, events, maxLines) {
    if (events.length === 0) return;

    const lines = ns
        .read(EVENT_LOG_FILE)
        .split('\n')
        .filter((line) => line !== '');

    for (const event of events) lines.push(`${new Date(event.at).toISOString()} ${event.server} ${event.message}`);

    ns.write(EVENT_LOG_FILE, `${lines.slice(-maxLines).join('\n')}\n`, 'w');
}

//----------------------------------------------------------------------------
/**
 * Sends a report to the collector on home.
 * @param {NS} ns
 * @param {number} port
 * @param {Report} report
 */
export function sendReport(ns, port, report) {
    ns.port.write(port, JSON.stringify(report));
}

//----------------------------------------------------------------------------
/**
 * Every report waiting on the port; unreadable ones are dropped.
 * @param {NS} ns
 * @param {number} port
 * @returns {Report[]}
 */
export function takeReports(ns, port) {
    const reports = [];

    for (let text = ns.port.read(port); text !== EMPTY_PORT; text = ns.port.read(port)) {
        try {
            reports.push(JSON.parse(text));
        } catch {
            // Not ours; another script shares the port.
        }
    }

    return reports;
}
