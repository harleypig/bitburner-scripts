import { SCRIPT_EXTENSIONS } from '../data/game.js';
import { KEPT_FOLDERS, KEPT_SCRIPTS } from '../data/settings.js';
import { getConfiguration } from '../lib/config.js';

/** @type {[string, boolean][]} */
const argsSchema = [
    ['yes', false], // Delete without asking for confirmation first
];

export function autocomplete(data, args) {
    data.flags(argsSchema);
    return [];
}

/** @param {NS} ns
 * Deletes every script on home outside the KEPT_FOLDERS folders, the
 * opposite of git-pull.js. Files that are not scripts (programs, text files,
 * literature, contracts) are left alone. **/
export async function main(ns) {
    const options = getConfiguration(ns, argsSchema);

    if (!options) return;

    // This script stays because the game refuses to remove a script while
    // it runs.
    const keep = [...KEPT_SCRIPTS, ns.getScriptName()];
    const files = ns.ls('home');
    const targets = files.filter(
        (file) =>
            SCRIPT_EXTENSIONS.some((ext) => file.endsWith(ext)) &&
            !keep.includes(file) &&
            !KEPT_FOLDERS.some((folder) => file.startsWith(folder)),
    );
    const keptFolders = KEPT_FOLDERS.join(', ');

    if (targets.length === 0) return ns.tprint(`INFO: There are no scripts to delete on home outside ${keptFolders}.`);

    ns.tprint(`These ${targets.length} script(s) will be deleted: ${targets.join(', ')}`);

    if (
        !options.yes &&
        !(await ns.prompt(`Delete ${targets.length} script(s) from home? Scripts in ${keptFolders} are kept.`))
    )
        return ns.tprint('INFO: Nothing was deleted.');

    const running = ns.ps('home').map((proc) => proc.filename);
    let deleted = 0;

    for (const file of targets) {
        if (running.includes(file)) ns.tprint(`WARNING: Could not delete ${file}: it is running.`);
        else if (!ns.rm(file, 'home'))
            ns.tprint(`WARNING: Could not delete ${file}: the game refused (see this script's log for its reason).`);
        else deleted++;
    }

    ns.tprint(`INFO: Deleted ${deleted} script(s), kept ${files.length - deleted} file(s) on home.`);
}
