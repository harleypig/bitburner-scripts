// The network snapshot: one JSON record per server, gathered by
// refresh-network.js and read back by any script for 0 GB. Everything here
// is a top-level function, because the game charges an importer only for
// the top-level functions it reaches; keep it that way, or a script that
// only reads the snapshot pays for the calls that gather it. The file names
// and version are in data/settings.js.

import { WORLD_DAEMON } from '../data/game.js';
import { REFRESH_REQUEST_FILE, SNAPSHOT_FILE, SNAPSHOT_VERSION } from '../data/settings.js';

/**
 * @typedef {object} ServerRecord
 * @property {string} hostname
 * @property {string | null} parent null for home
 * @property {string} route terminal commands that connect to it from anywhere
 * @property {number} portsNeeded
 * @property {number} hackLevelNeeded
 * @property {number} maxMoney
 * @property {number} minSecurity
 * @property {number} maxRam GB
 * @property {boolean} rooted
 * @property {boolean} backdoored
 * @property {boolean} ours bought by the player, home included
 */

/**
 * @typedef {object} Snapshot
 * @property {number} version
 * @property {number} takenAt milliseconds since the epoch
 * @property {string[]} openers port-opener programs owned, as of the last minder loop
 * @property {ServerRecord[]} servers home first, each after its parent
 * @property {boolean} completed nothing left to root or backdoor, as of the
 *   walk that wrote it (networkCompleted); minder.js stops its regular
 *   refreshes while it is true
 */

//----------------------------------------------------------------------------
/**
 * Every server reachable from home, mapped to the server it was found from,
 * in breadth-first order from home.
 * @param {NS} ns
 * @returns {Map<string, string | null>}
 */
export function networkParents(ns) {
    const parents = new Map([['home', null]]);

    for (const host of parents.keys())
        for (const neighbour of ns.scan(host)) if (!parents.has(neighbour)) parents.set(neighbour, host);

    return parents;
}

//----------------------------------------------------------------------------
/**
 * Fills in each record's route. A backdoored server is one `connect` from
 * anywhere, so its route and every route below it start there.
 * @param {ServerRecord[]} servers each after its parent
 */
export function addRoutes(servers) {
    const routes = new Map();

    for (const server of servers) {
        if (server.parent === null) server.route = server.hostname;
        else if (server.backdoored) server.route = `connect ${server.hostname}`;
        else server.route = `${routes.get(server.parent)};connect ${server.hostname}`;

        routes.set(server.hostname, server.route);
    }
}

//----------------------------------------------------------------------------
/**
 * The port-opener programs, owned or not.
 * @param {NS} ns
 * @returns {string[]}
 */
export function openerPrograms(ns) {
    const { bruteSsh, ftpCrack, relaySmtp, httpWorm, sqlInject } = ns.enums.ProgramName;

    return [bruteSsh, ftpCrack, relaySmtp, httpWorm, sqlInject];
}

//----------------------------------------------------------------------------
/**
 * The port openers the player has on home.
 * @param {NS} ns
 * @returns {string[]}
 */
export function ownedOpenerPrograms(ns) {
    return openerPrograms(ns).filter((program) => ns.fileExists(program, 'home'));
}

//----------------------------------------------------------------------------
/**
 * Walks the network and records every server. Costs 2 GB for getServer, so
 * only the short-lived refresher should call it.
 * @param {NS} ns
 * @returns {Snapshot}
 */
export function gatherSnapshot(ns) {
    const servers = [];

    for (const [hostname, parent] of networkParents(ns)) {
        const info = ns.getServer(hostname);

        servers.push({
            hostname,
            parent,
            route: '',
            portsNeeded: info.numOpenPortsRequired ?? 0,
            hackLevelNeeded: info.requiredHackingSkill ?? 0,
            maxMoney: info.moneyMax ?? 0,
            minSecurity: info.minDifficulty ?? 0,
            maxRam: info.maxRam,
            rooted: info.hasAdminRights,
            backdoored: info.backdoorInstalled ?? false,
            ours: info.purchasedByPlayer,
        });
    }

    addRoutes(servers);

    return {
        version: SNAPSHOT_VERSION,
        takenAt: Date.now(),
        openers: ownedOpenerPrograms(ns),
        servers,
        completed: networkCompleted({ servers }),
    };
}

//----------------------------------------------------------------------------
/**
 * @param {NS} ns
 * @returns {Snapshot | null} null if the file is missing, unreadable, or
 *   from another version
 */
export function readSnapshot(ns) {
    const text = ns.read(SNAPSHOT_FILE);

    if (text === '') return null;

    try {
        const snapshot = JSON.parse(text);
        return snapshot?.version === SNAPSHOT_VERSION ? snapshot : null;
    } catch {
        return null;
    }
}

//----------------------------------------------------------------------------
/**
 * @param {NS} ns
 * @param {Snapshot} snapshot
 */
export function writeSnapshot(ns, snapshot) {
    ns.write(SNAPSHOT_FILE, JSON.stringify(snapshot), 'w');
}

//----------------------------------------------------------------------------
/** @param {NS} ns */
export function requestRefresh(ns) {
    ns.write(REFRESH_REQUEST_FILE, 'refresh', 'w');
}

//----------------------------------------------------------------------------
/**
 * Whether a refresh was asked for; clears the request.
 * @param {NS} ns
 */
export function takeRefreshRequest(ns) {
    if (ns.read(REFRESH_REQUEST_FILE) === '') return false;

    ns.write(REFRESH_REQUEST_FILE, '', 'w');

    return true;
}

//----------------------------------------------------------------------------
/**
 * Runs one port-opener program on `host`.
 * @param {NS} ns
 * @param {string} program one of openerPrograms
 * @param {string} host
 */
export function runPortOpener(ns, program, host) {
    const { bruteSsh, ftpCrack, relaySmtp, httpWorm, sqlInject } = ns.enums.ProgramName;

    switch (program) {
        case bruteSsh:
            return ns.brutessh(host);
        case ftpCrack:
            return ns.ftpcrack(host);
        case relaySmtp:
            return ns.relaysmtp(host);
        case httpWorm:
            return ns.httpworm(host);
        case sqlInject:
            return ns.sqlinject(host);
        default:
            throw new Error(`Not a port-opener program: ${program}`);
    }
}

//----------------------------------------------------------------------------
/**
 * Roots every server the snapshot says enough `programs` can open, without
 * rescanning, and marks each one rooted in `snapshot`.
 * @param {NS} ns
 * @param {Snapshot} snapshot
 * @param {string[]} programs owned port openers
 * @returns {ServerRecord[]} the servers this call rooted
 */
export function crackFromSnapshot(ns, snapshot, programs) {
    const rooted = [];

    for (const server of snapshot.servers) {
        if (server.rooted || server.portsNeeded > programs.length) continue;

        for (const program of programs) runPortOpener(ns, program, server.hostname);

        if (ns.nuke(server.hostname)) {
            server.rooted = true;
            rooted.push(server);
        }
    }

    return rooted;
}

//----------------------------------------------------------------------------
/**
 * Whether the game would accept `backdoor` on this server now.
 * @param {ServerRecord} server
 * @param {number} hackLevel the player's current hacking level
 */
export function canBackdoor(server, hackLevel) {
    return server.rooted && !server.backdoored && !server.ours && server.hackLevelNeeded <= hackLevel;
}

//----------------------------------------------------------------------------
/**
 * The servers auto-backdoor.js may take, quickest first: the lowest level
 * needed makes the shortest backdoor.
 * @param {{ servers: ServerRecord[] }} snapshot
 * @param {number} hackLevel
 * @returns {ServerRecord[]}
 */
export function backdoorTargets(snapshot, hackLevel) {
    return (
        snapshot.servers
            // A backdoor on the world daemon destroys the bitnode, so it is never
            // automated.
            .filter((server) => server.hostname !== WORLD_DAEMON && canBackdoor(server, hackLevel))
            .sort((a, b) => a.hackLevelNeeded - b.hackLevelNeeded)
    );
}

//----------------------------------------------------------------------------
/**
 * Whether nothing is left to root or backdoor: every server not ours is
 * rooted, and none is left that auto-backdoor.js would take at any hacking
 * level. A server that needs more port openers, or a higher level, is still
 * left to do.
 * @param {{ servers: ServerRecord[] }} snapshot
 */
export function networkCompleted(snapshot) {
    return (
        snapshot.servers.every((server) => server.ours || server.rooted) &&
        backdoorTargets(snapshot, Number.POSITIVE_INFINITY).length === 0
    );
}
