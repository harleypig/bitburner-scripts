import { ALIASES } from '../data/aliases.js';
import { terminalState, typeCommand } from '../lib/terminal.js';

/** @param {NS} ns
 * Sets every alias in data/aliases.js by typing one `alias` command for each
 * into the Terminal, all on one line; the game prints a line for each it
 * sets. An alias already set is overwritten, so running this again after the
 * list changes brings the game's aliases up to date. A name that has left
 * the list keeps its alias, since nothing tells this script which aliases
 * are the player's own; `unalias <name>` removes one. When the Terminal is
 * not showing or is busy, it types nothing, says why and exits. **/
export async function main(ns) {
    const state = terminalState();

    if (state !== 'idle') {
        const why = state === 'busy' ? 'busy' : 'not showing';

        return ns.tprint(`WARNING: No aliases were set: the Terminal is ${why}. Run this again from an idle Terminal.`);
    }

    const command = ALIASES.map(([name, aliased]) => `alias ${name}="${aliased}"`).join('; ');

    if (!typeCommand(command)) return ns.tprint('WARNING: No aliases were set: the Terminal did not take the command.');

    ns.tprint(`INFO: Typed ${ALIASES.length} alias command(s): ${ALIASES.map(([name]) => name).join(', ')}.`);
}
