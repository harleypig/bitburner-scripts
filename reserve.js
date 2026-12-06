import { parseShortNumber } from './helpers.js'
/** @param {NS} ns **/
export async function main(ns) {
    // parseShortNumber also accepts a number arg, or none (its default applies)
    let parsed = parseShortNumber(/** @type {string} */ (ns.args[0]));
    await ns.write('reserve.txt', String(parsed), "w");
    ns.tprint(`Set to reserve ${parsed.toLocaleString('en')}`);
}
