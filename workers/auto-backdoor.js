// Backdoors one server by typing into the Terminal, then asks minder.js to
// refresh the snapshot. Unofficial: it takes over the Terminal and works
// only while the Terminal is showing; otherwise it does nothing.
import { BACKDOOR_TIME_SHARE } from '../data/game.js';
import { BACKDOOR_MARGIN_MS, BACKDOOR_POLL_MS } from '../data/settings.js';
import { claimServer } from '../lib/instances.js';
import { backdoorTargets, readSnapshot, requestRefresh } from '../lib/snapshot.js';
import { terminalState, typeCommand } from '../lib/terminal.js';

/** @param {NS} ns */
export async function main(ns) {
    if (claimServer(ns, ns.ps(), ns.kill) === null) return;

    const snapshot = readSnapshot(ns);

    if (snapshot === null) return ns.print('INFO: There is no network snapshot yet.');

    const [target] = backdoorTargets(snapshot, ns.getHackingLevel());

    if (!target) return ns.print('INFO: No server is ready for a backdoor.');

    const waitMs = ns.getHackTime(target.hostname) * BACKDOOR_TIME_SHARE + BACKDOOR_MARGIN_MS;

    // The game runs `a;b;c` in order, each command waiting for the one before,
    // and drops the rest if one is cancelled, so `home` never interrupts it.
    if (!typeCommand(`${target.route};backdoor;home`))
        return ns.print('INFO: The Terminal is not showing or is busy, so nothing was typed.');

    ns.print(`INFO: Backdooring ${target.hostname}.`);

    // The input stays disabled until the whole line has run. Leaving the
    // Terminal page does not stop it, so a missing input means keep waiting.
    let waited = 0;

    do {
        await ns.sleep(BACKDOOR_POLL_MS);
        waited += BACKDOOR_POLL_MS;
    } while (terminalState() !== 'idle' && waited < waitMs);

    requestRefresh(ns);
}
