import { ALIASES } from '../data/aliases.js';

/** @param {NS} ns
 * Sets every alias in data/aliases.js as a normal alias through
 * `ns.ui.alias`, then prints one line naming them. An alias already set is
 * overwritten, so running this again after the list changes brings the
 * game's aliases up to date. A name that has left the list keeps its alias,
 * since nothing tells this script which aliases are the player's own;
 * `unalias <name>` removes one. **/
export async function main(ns) {
    for (const [name, command] of ALIASES) ns.ui.alias(name, command);

    ns.tprint(`INFO: Set ${ALIASES.length} alias(es): ${ALIASES.map(([name]) => name).join(', ')}.`);
}
