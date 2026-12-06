/** @param {NS} ns
 * Wait until an appointed time and then execute a manual hack. */
export async function main(ns) {
    // Destructure the arguments (default values should never be used and should just provide type hints)
    const [
        /*args[0]*/ _target = "",
        /*args[1]*/ start_time = 0,
        /*args[2]*/ expectedDuration = 0,
        /*args[3]*/ _description = "",
        /*args[4]*/ _manipulateStock = 0, // N/A for manual hacks
        /*args[5]*/ disableToastWarnings = 0,
        /*args[6]*/ loop = 0
    ] = /** @type {[string, number, number, string, number, number, number]} */ (ns.args); // Cast: the arg types daemon.js launches this with
    const sleepDuration = start_time - Date.now();
    let cycleTime = expectedDuration * 4;
    if (cycleTime < 100) cycleTime = Math.max(1, Math.min(5, cycleTime * 2)); // For fast hacking loops, inject a delay on hack in case grow/weaken are running a bit slow.
    if (sleepDuration > 0)
        await ns.sleep(sleepDuration);
    do {
        if (!await ns.singularity.manualHack() && !disableToastWarnings)
            ns.toast(`Warning, hack stole 0 money. Might be a misfire. ${JSON.stringify(ns.args)}`, 'warning');
        if (loop) await ns.sleep(cycleTime - expectedDuration);
    } while (loop);
}