// What a script does when another copy of it already runs on its server, as
// INSTANCE_POLICY in data/settings.js says. The caller passes in ns.ps's
// list and ns.kill, so this file makes no ns call that costs RAM.
import { INSTANCE_POLICY, INSTANCE_VERSIONS_FILE } from '../data/settings.js';
import { log } from './config.js';

//----------------------------------------------------------------------------
/**
 * The versions the running copies recorded; empty if the file is missing
 * or not JSON.
 * @param {NS} ns
 * @returns {Record<string, number>}
 */
function recordedVersions(ns) {
    try {
        const versions = JSON.parse(ns.read(INSTANCE_VERSIONS_FILE));

        return versions !== null && typeof versions === 'object' ? versions : {};
    } catch {
        return {};
    }
}

//----------------------------------------------------------------------------
/**
 * Applies the calling script's INSTANCE_POLICY to the other copies of it in
 * `processes`: a copy of an older or unrecorded version is replaced, one of
 * the same version is rejected or replaced as the policy says, and beside
 * a newer one this copy exits, since a downgrade needs every script
 * restarted. A copy that carries on records its version.
 *
 * A script that cannot afford ns.kill's RAM passes no `end`, and then
 * rejects whatever runs, older versions included.
 * @param {NS} ns
 * @param {ProcessInfo[]} processes ns.ps() on this server
 * @param {(pid: number) => boolean} [end] ns.kill
 * @returns {number[] | null} the pids replaced, or null when this copy must exit
 */
export function claimServer(ns, processes, end) {
    const script = ns.getScriptName();
    const entry = INSTANCE_POLICY[script];

    if (entry === undefined) throw new Error(`${script} has no INSTANCE_POLICY entry.`);

    const versions = recordedVersions(ns);
    const theirs = Number(versions[script]) || 0;
    const pids = processes
        .filter((process) => process.filename === script && process.pid !== ns.pid)
        .map((process) => process.pid);
    const replace = theirs < entry.version || entry.policy === 'replace';

    if (pids.length > 0 && theirs > entry.version) {
        log(
            ns,
            `ERROR: ${script} version ${theirs} runs here (pid ${pids.join(', ')}); version ${entry.version} ` +
                'cannot take over from a newer one. To go back a version, kill every script and start again.',
            true,
        );
        return null;
    }

    if (pids.length > 0 && (!replace || end === undefined)) {
        log(ns, `INFO: ${script} already runs here (pid ${pids.join(', ')}), so this copy exits.`, true);
        return null;
    }

    for (const pid of pids) end(pid);

    if (pids.length > 0) {
        const why = theirs < entry.version ? `version ${theirs}, older than ${entry.version}` : 'same version';

        log(ns, `INFO: ${script} replaced the copy that was running (pid ${pids.join(', ')}; ${why}).`, true);
    }

    versions[script] = entry.version;
    ns.write(INSTANCE_VERSIONS_FILE, JSON.stringify(versions), 'w');

    return pids;
}
