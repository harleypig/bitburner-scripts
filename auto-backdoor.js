// Backdoors one server by typing into the Terminal, then asks minder.js to
// refresh the snapshot. Unofficial: it takes over the Terminal and works
// only while the Terminal is showing; otherwise it does nothing.
import { backdoorTargets, readSnapshot, requestRefresh } from './lib/snapshot.js';
import { terminalState, typeCommand } from './lib/terminal.js';

const POLL_MS = 250;

// A backdoor takes a quarter of the hack time
// (src/Terminal/commands/backdoor.ts); the margin covers the connects.
const MARGIN_MS = 5000;

/** @param {NS} ns */
export async function main(ns) {
    const snapshot = readSnapshot(ns);

    if (snapshot === null) return ns.print('INFO: There is no network snapshot yet.');

    const [target] = backdoorTargets(snapshot, ns.getHackingLevel());

    if (!target) return ns.print('INFO: No server is ready for a backdoor.');

    const waitMs = ns.getHackTime(target.hostname) / 4 + MARGIN_MS;

    // The game runs `a;b;c` in order, each command waiting for the one before,
    // and drops the rest if one is cancelled, so `home` never interrupts it.
    if (!typeCommand(`${target.route};backdoor;home`))
        return ns.print('INFO: The Terminal is not showing or is busy, so nothing was typed.');

    ns.print(`INFO: Backdooring ${target.hostname}.`);

    // The input stays disabled until the whole line has run. Leaving the
    // Terminal page does not stop it, so a missing input means keep waiting.
    let waited = 0;

    do {
        await ns.sleep(POLL_MS);
        waited += POLL_MS;
    } while (terminalState() !== 'idle' && waited < waitMs);

    requestRefresh(ns);
}
