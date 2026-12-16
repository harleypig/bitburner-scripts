import { SCRIPT_EXTENSIONS } from '../data/game.js';
import { KEPT_SCRIPTS } from '../data/settings.js';

/** @type {[string, boolean][]} */
const argsSchema = [
    ['yes', false], // Delete without asking for confirmation first
];

export function autocomplete(data, args) {
    data.flags(argsSchema);
    return [];
}

/** @param {NS} ns
 * Deletes every script in home's root folder. Scripts in subfolders, and
 * files that are not scripts (programs, text files, literature, contracts),
 * are left alone. **/
export async function main(ns) {
    const options = ns.flags(argsSchema);
    // This script stays because the game refuses to remove a script while
    // it runs.
    const keep = [...KEPT_SCRIPTS, ns.getScriptName()];
    const rootFiles = ns.ls('home').filter((file) => !file.includes('/'));
    const targets = rootFiles.filter(
        (file) => SCRIPT_EXTENSIONS.some((ext) => file.endsWith(ext)) && !keep.includes(file),
    );

    if (targets.length === 0) return ns.tprint('INFO: There are no scripts to delete in the root folder.');

    ns.tprint(`These ${targets.length} script(s) will be deleted: ${targets.join(', ')}`);

    if (!options.yes && !(await ns.prompt(`Delete ${targets.length} script(s) from the root folder of home?`)))
        return ns.tprint('INFO: Nothing was deleted.');

    const running = ns.ps('home').map((proc) => proc.filename);
    let deleted = 0;

    for (const file of targets) {
        if (running.includes(file)) ns.tprint(`WARNING: Could not delete ${file}: it is running.`);
        else if (!ns.rm(file, 'home'))
            ns.tprint(`WARNING: Could not delete ${file}: the game refused (see this script's log for its reason).`);
        else deleted++;
    }

    ns.tprint(`INFO: Deleted ${deleted} script(s), kept ${rootFiles.length - deleted} file(s) in the root folder.`);
}
