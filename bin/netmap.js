// Draws the network tree from the snapshot in its own log window and redraws
// it on an interval. Clicking a name types its connect route into the
// Terminal; a [backdoor] link types the route and `backdoor`. It only reads
// the snapshot, so opening it starts no scan. Closing its window stops it.
import {
    BACKDOOR_COLOUR,
    LEVEL_COLOUR,
    LOCKED_BACKDOOR_COLOUR,
    NETMAP_HEIGHT,
    NETMAP_INTERVAL_MS,
    NETMAP_RIGHT_GAP,
    NETMAP_TOP,
    NETMAP_WIDTH,
    ROOTED_COLOUR,
    UNROOTED_COLOUR,
} from '../data/settings.js';
import { getConfiguration } from '../lib/config.js';
import { claimServer } from '../lib/instances.js';
import { canBackdoor, readSnapshot } from '../lib/snapshot.js';
import { typeCommand } from '../lib/terminal.js';

/** @type {[string, string | number | boolean | string[]][]} */
const argsSchema = [
    ['interval', NETMAP_INTERVAL_MS], // Milliseconds between redraws
];

/**
 * One line of the tree.
 * @typedef {object} Row
 * @property {string} hostname
 * @property {string} tree the branch drawing before the name
 * @property {string} route
 * @property {string | null} backdoorCommand null when no backdoor is possible
 * @property {boolean} backdoorLocked rooted and not backdoored, but below its level
 * @property {boolean} rooted
 * @property {string | null} status where an unrooted server stands for root
 * @property {number | null} level hacking level needed; null once backdoored, and for ours
 */

export function autocomplete(data) {
    data.flags(argsSchema);
    return [];
}

//----------------------------------------------------------------------------
/**
 * Where an unrooted server stands: crackable now, or how many more port
 * openers it needs. A rooted one shows its colour instead of a word.
 * @param {import('../lib/snapshot.js').ServerRecord} server
 * @param {number} openerCount
 * @returns {string | null} null when rooted
 */
export function rootStatus(server, openerCount) {
    if (server.rooted) return null;

    const missing = server.portsNeeded - openerCount;

    return missing > 0 ? `needs ${missing} more` : 'crack now';
}

//----------------------------------------------------------------------------
/**
 * The tree as rows, home first and each server under its parent, drawn and
 * ordered the way scan.js draws and orders it.
 * @param {import('../lib/snapshot.js').Snapshot} snapshot
 * @param {number} hackLevel the player's current hacking level
 * @returns {Row[]}
 */
export function networkRows(snapshot, hackLevel) {
    const children = new Map();

    for (const server of snapshot.servers)
        if (server.parent !== null) children.set(server.parent, [...(children.get(server.parent) ?? []), server]);

    // scan.js's `ordering`, from the snapshot alone: a server's connections
    // are its children and its parent. Siblings arrive in scan order, and
    // the sort is stable, so a full tie keeps it, as in scan.js.
    const depths = new Map();
    const depth = (server) => {
        if (!depths.has(server.hostname)) {
            const below = children.get(server.hostname) ?? [];
            depths.set(server.hostname, below.length === 0 ? 0 : 1 + Math.max(...below.map(depth)));
        }

        return depths.get(server.hostname);
    };
    const connections = (server) => (children.get(server.hostname) ?? []).length + (server.parent === null ? 0 : 1);
    const ordering = (a, b) =>
        depth(a) - depth(b) ||
        connections(a) - connections(b) ||
        Number(b.ours) - Number(a.ours) ||
        a.hostname.slice(0, 2).toLowerCase().localeCompare(b.hostname.slice(0, 2).toLowerCase());

    const rows = [];

    const visit = (server, indent, branch) => {
        rows.push({
            hostname: server.hostname,
            tree: indent + branch,
            route: server.route,
            backdoorCommand: canBackdoor(server, hackLevel) ? `${server.route};backdoor` : null,
            backdoorLocked: canBackdoor(server, Number.POSITIVE_INFINITY) && !canBackdoor(server, hackLevel),
            rooted: server.rooted,
            status: server.ours ? null : rootStatus(server, snapshot.openers.length),
            level: server.ours || server.backdoored ? null : server.hackLevelNeeded,
        });

        const below = [...(children.get(server.hostname) ?? [])].sort(ordering);
        const childIndent = server.parent === null ? '' : indent + (branch === '┣ ' ? '┃ ' : '  ');

        for (const [i, child] of below.entries()) visit(child, childIndent, i < below.length - 1 ? '┣ ' : '┗ ');
    };

    visit(snapshot.servers[0], '', '');

    return rows;
}

//----------------------------------------------------------------------------
/**
 * Types `command`, or logs one line if the Terminal cannot take it.
 * @param {NS} ns
 * @param {string} command
 */
function typeOrSay(ns, command) {
    if (!typeCommand(command)) ns.print('INFO: Show the Terminal, and wait for it to be free, to use the links.');
}

//----------------------------------------------------------------------------
/**
 * @param {NS} ns
 * @param {Row[]} rows
 */
export function draw(ns, rows) {
    /** @type {any} */
    const React = /** @type {any} */ (globalThis).React;
    const link = { cursor: 'pointer', textDecoration: 'underline' };

    const backdoorPart = (row) => {
        if (row.backdoorCommand !== null) {
            return React.createElement(
                'span',
                { style: { ...link, color: BACKDOOR_COLOUR }, onClick: () => typeOrSay(ns, row.backdoorCommand) },
                '[backdoor]',
            );
        }

        if (row.backdoorLocked) {
            return React.createElement(
                'span',
                { style: { color: LOCKED_BACKDOOR_COLOUR, textDecoration: 'line-through' } },
                '[backdoor]',
            );
        }

        return null;
    };

    const lines = rows.map((row) => {
        const backdoor = backdoorPart(row);

        return React.createElement(
            'div',
            { key: row.hostname },
            row.tree,
            React.createElement(
                'span',
                {
                    style: { ...link, color: row.rooted ? ROOTED_COLOUR : UNROOTED_COLOUR },
                    onClick: () => typeOrSay(ns, row.route),
                },
                row.hostname,
            ),
            row.status === null ? null : `  ${row.status}`,
            row.level === null ? null : '  ',
            row.level === null
                ? null
                : React.createElement('span', { style: { color: LEVEL_COLOUR } }, `(${row.level})`),
            backdoor === null ? null : '  ',
            backdoor,
        );
    });

    ns.printRaw(
        React.createElement(
            'div',
            { style: { whiteSpace: 'pre', fontFamily: 'monospace', lineHeight: '1.25' } },
            ...lines,
        ),
    );
}

//----------------------------------------------------------------------------
/** @param {NS} ns */
export async function main(ns) {
    const options = getConfiguration(ns, argsSchema);

    if (!options) return;

    ns.disableLog('ALL');

    const replaced = claimServer(ns, ns.ps(), ns.kill);

    if (replaced === null) return;

    // A killed script's window stays open, so the old copy's is closed here.
    for (const pid of replaced) ns.ui.closeTail(pid);

    ns.ui.openTail();
    ns.ui.setTailTitle('Network');

    const [screenWidth] = ns.ui.windowSize();

    ns.ui.resizeTail(NETMAP_WIDTH, NETMAP_HEIGHT);
    ns.ui.moveTail(Math.max(0, screenWidth - NETMAP_WIDTH - NETMAP_RIGHT_GAP), NETMAP_TOP);

    // The game draws the window only after this script next waits, and
    // reports it closed until then (tailProperties is null until the window
    // is on the page), so the map stops only once it has seen it open.
    let windowSeen = false;

    while (true) {
        const snapshot = readSnapshot(ns);

        ns.clearLog();

        if (snapshot === null) {
            ns.print('There is no network snapshot yet. Run minder.js, or bin/refresh-network.js.');
        } else {
            const ageSeconds = Math.round((Date.now() - snapshot.takenAt) / 1000);

            ns.print(`Snapshot taken ${ageSeconds}s ago; ${snapshot.openers.length} port openers owned.`);

            if (snapshot.completed) {
                ns.print(
                    'Completed: every server is rooted and backdoored. minder.js rescans only at its start, or when asked.',
                );
            }

            draw(ns, networkRows(snapshot, ns.getHackingLevel()));
        }

        await ns.sleep(Number(options.interval));

        const windowOpen = Boolean(ns.getRunningScript()?.tailProperties);

        if (windowOpen) windowSeen = true;
        else if (windowSeen) return;
    }
}
