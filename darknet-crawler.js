// Maps the darknet, cracks every neighbour it has a solver for, copies
// itself onward, and loots the server it runs on. minder.js launches it on
// home once DarkscapeNavigator.exe exists; it also runs from the terminal.
//
// The copy on home crawls its own neighbour (darkweb) and is the collector:
// copies on darknet servers send a report to a port each loop, and it
// merges them into the two files in lib/darknet.js. A copy on a darknet
// server leaves cache opening to darknet-loot.js, freeing blocked RAM (its
// own or a neighbour's) to darknet-free-ram.js and spare RAM to
// darknet-phish.js, so the looping script stays small.
import { getConfiguration, log } from './helpers.js';
import {
    AUTH_FAILURE,
    applyReport,
    CRAWLER_FILES,
    CRAWLER_SCRIPT,
    DETAILS_FILE,
    emptyDetails,
    emptyTree,
    FREE_RAM_SCRIPT,
    fieldsFromDetails,
    LOOT_SCRIPT,
    MIGRATE_SCRIPT,
    PHISH_SCRIPT,
    REQUEST_TIMEOUT,
    readDetails,
    readTree,
    STASIS_SCRIPT,
    sendReport,
    takeReports,
    writeDarknetFiles,
} from './lib/darknet.js';
import { feedbackFor, solvers } from './lib/darknet-solvers.js';

// Boolean flags can only be switched on from the command line, so a
// behaviour that is on by default is turned off by a `no-` flag.
/** @type {[string, string | number | boolean | string[]][]} */
export const argsSchema = [
    ['interval', 5000], // Milliseconds between crawl loops
    ['collect-interval', 1000], // On home: milliseconds between reads of the report port while waiting
    ['report-port', 20], // Port the copies report on; any free port number
    ['max-attempts', 1000], // Password attempts on one server before giving up on it for --retry-delay
    ['timeout-retries', 3], // Retries of one attempt that timed out from darknet instability
    ['heartbleed-logs', 8], // Log lines read back after a failed attempt to find its feedback
    ['retry-delay', 300000], // Milliseconds before a server that could not be cracked is tried again
    ['phish-reserve-ram', 0], // GB of a cracked server's RAM to leave free of phishing
    // Share, 0 to 1, of a darknet server's spare RAM (with what its phishers
    // hold) that may free blocked neighbours; the rest phishes. 1 gives
    // freeing all of it, 0 frees no neighbour. Its own block is always freed
    // first, with every thread that fits.
    ['free-neighbour-share', 0.5],
    ['no-spread', false], // Do not copy this script onto cracked servers
    ['no-loot', false], // Do not run darknet-loot.js (open .cache files)
    ['keep-blocked-ram', false], // Do not run darknet-free-ram.js (memoryReallocation)
    ['no-phish', false], // Do not fill spare RAM with darknet-phish.js
    // Stasis link: darknet-stasis.js costs 12 GB of RAM for setStasisLink,
    // takes up to 30 s, and spends one of the few links the game allows at
    // once (getStasisLinkLimit). The server stops moving and going offline
    // and gets a backdoor, which links leave out of the instability penalty.
    ['stasis-link', false],
    // Forced migration: darknet-migrate.js costs 4 GB of RAM and 6 s per
    // induceServerMigration call, and moves a cracked neighbour, with the
    // copy on it, to another part of the darknet; the copies around it lose
    // that connection. Used only where nothing is left to crack.
    ['migrate', false],
    // Backdoors: each one past max(2, cracked servers / 24) makes every
    // authentication 7% slower (1.07 per surplus backdoor) and each past two
    // adds 3% to the chance an authentication times out (capped at 50%).
    // Not acted on yet; see the ICEBOX note in main.
    ['backdoor', false],
    // Storm seed: unleashStormSeed uses up STORM_SEED.exe and starts a
    // webstorm that deletes about 60% of the movable darknet servers, moves
    // 60% of the rest and restarts every darknet server: every copy of this
    // script is killed and every cracked password changes.
    ['storm-seed', false],
    ['self-password', ''], // Set by the copy that launched this one: the password of this server
];

export function autocomplete(data) {
    data.flags(argsSchema);
    return [];
}

/** Thrown through a solver when the crawler stops trying a server. */
class GiveUp extends Error {}

//----------------------------------------------------------------------------
/**
 * The arguments for a copy: these, with this server's password swapped for
 * the target's.
 * @param {(string | number | boolean)[]} args
 * @param {string} password
 */
export function childArgs(args, password) {
    const kept = [];

    for (let i = 0; i < args.length; i++) {
        if (args[i] === '--self-password') i++;
        else kept.push(args[i]);
    }

    return [...kept, '--self-password', password];
}

//----------------------------------------------------------------------------
/**
 * Passwords this copy knows: its own copy of the details file, then what
 * it cracked itself this run.
 * @param {NS} ns
 * @param {Map<string, string>} cracked
 */
function knownPasswords(ns, cracked) {
    const known = new Map();

    for (const record of Object.values(readDetails(ns)?.servers ?? {}))
        if (typeof record.password === 'string') known.set(record.hostname, record.password);

    for (const [hostname, password] of cracked) known.set(hostname, password);

    return known;
}

//----------------------------------------------------------------------------
/**
 * One password attempt, retried while it times out, with the server's
 * reply read back from its logs when asked for.
 * @param {NS} ns
 * @param {Record<string, string | number | boolean>} options flags, as getConfiguration returns them
 * @param {string} target
 * @param {string} guess
 * @param {boolean} wantFeedback
 * @param {{ used: number, logs: string[], error: string }} budget
 */
async function tryPassword(ns, options, target, guess, wantFeedback, budget) {
    if (budget.used >= Number(options['max-attempts'])) throw new GiveUp('attempts used up');

    budget.used++;

    let result = await ns.dnet.authenticate(target, guess);

    for (let retry = 0; retry < Number(options['timeout-retries']) && result.code === REQUEST_TIMEOUT; retry++)
        result = await ns.dnet.authenticate(target, guess);

    if (result.success) return { success: true, feedback: null };

    if (result.code !== AUTH_FAILURE) {
        budget.error = result.message;
        throw new GiveUp(result.message);
    }

    if (!wantFeedback) return { success: false, feedback: null };

    const bled = await ns.dnet.heartbleed(target, { peek: true, logsToCapture: Number(options['heartbleed-logs']) });

    if (!bled.success) {
        budget.error = bled.message;
        return { success: false, feedback: null };
    }

    budget.logs = bled.logs;

    return { success: false, feedback: feedbackFor(bled.logs, guess) };
}

//----------------------------------------------------------------------------
/**
 * Gets this script a session on `target`: it may have one, a known password
 * may still work, or a solver may crack it. Records what happened in
 * `fields`.
 * @param {NS} ns
 * @param {Record<string, string | number | boolean>} options flags, as getConfiguration returns them
 * @param {string} target
 * @param {DarknetServerDetails} details
 * @param {string | undefined} known
 * @param {Partial<import('./lib/darknet.js').DarknetRecord>} fields
 * @param {Set<string>} logsTaken servers whose logs were captured this run
 * @returns {Promise<{ ok: boolean, password?: string }>} password is missing when the session came without one
 */
async function gainSession(ns, options, target, details, known, fields, logsTaken) {
    if (details.hasSession) return { ok: true, password: known };

    if (known !== undefined && ns.dnet.connectToSession(target, known).success) return { ok: true, password: known };

    const solver = solvers[details.modelId];
    const budget = { used: 0, logs: [], error: '' };

    if (!solver) {
        fields.status = 'no-solver';

        if (logsTaken.has(target)) return { ok: false };

        logsTaken.add(target);

        try {
            await tryPassword(ns, options, target, '', true, budget);
        } catch (error) {
            if (!(error instanceof GiveUp)) throw error;
        }

        fields.logs = budget.logs;

        return { ok: false };
    }

    const ctx = {
        hostname: target,
        details,
        tryPassword: (guess, wantFeedback = false) => tryPassword(ns, options, target, guess, wantFeedback, budget),
    };
    let password = null;

    try {
        password = await solver(ctx);
    } catch (error) {
        if (!(error instanceof GiveUp) && !error?.giveUp) throw error;
    }

    if (password !== null) return { ok: true, password };

    fields.status = 'failed';
    fields.logs = budget.logs;

    if (budget.error) fields.lastError = budget.error;

    return { ok: false };
}

//----------------------------------------------------------------------------
/**
 * Copies this script onto a server it has a session with and starts it,
 * unless a copy already runs there.
 * @param {NS} ns
 * @param {string} target
 * @param {string | undefined} password
 */
function spread(ns, target, password) {
    // From home, so every copy runs the latest scripts and passwords.
    if (!ns.fileExists(CRAWLER_SCRIPT, target)) ns.scp(CRAWLER_FILES, target, 'home');

    ns.scp(DETAILS_FILE, target, 'home');

    return ns.exec(CRAWLER_SCRIPT, target, { preventDuplicates: true }, ...childArgs(ns.args, password ?? ''));
}

//----------------------------------------------------------------------------
/**
 * Probes the neighbours, cracks and spreads to each one it can.
 * @param {NS} ns
 * @param {Record<string, string | number | boolean>} options flags, as getConfiguration returns them
 * @param {string} host
 * @param {CrawlState} state
 * @returns {Promise<import('./lib/darknet.js').Report>}
 */
export async function crawlOnce(ns, options, host, state) {
    const now = Date.now();
    const neighbours = ns.dnet.probe();
    const report = { from: host, at: now, neighbours, servers: {} };
    const known = knownPasswords(ns, state.cracked);

    for (const target of neighbours) {
        if ((state.retryAt.get(target) ?? 0) > now) continue;

        const details = ns.dnet.getServerDetails(target);
        const fields = fieldsFromDetails(details);

        report.servers[target] = fields;

        if (!details.isOnline) continue;

        fields.maxRam = ns.getServerMaxRam(target);

        const session = await gainSession(ns, options, target, details, known.get(target), fields, state.logsTaken);

        if (!session.ok) {
            state.retryAt.set(target, now + Number(options['retry-delay']));
            continue;
        }

        fields.status = 'cracked';

        if (session.password !== undefined) {
            fields.password = session.password;
            state.cracked.set(target, session.password);
        }

        if (!options['no-spread']) spread(ns, target, session.password);
    }

    return report;
}

//----------------------------------------------------------------------------
/**
 * The cracked neighbours this copy should free: blocked, and without room
 * for a crawler and a thread of their own to free themselves, which
 * includes one blocked entirely.
 * @param {NS} ns
 * @param {string} host
 * @param {import('./lib/darknet.js').Report} report this loop's
 */
function neighboursToFree(ns, host, report) {
    const selfHelp = ns.getScriptRam(CRAWLER_SCRIPT, host) + ns.getScriptRam(FREE_RAM_SCRIPT, host);

    return Object.entries(report.servers)
        .filter(
            ([name, fields]) =>
                name !== host &&
                fields.status === 'cracked' &&
                (fields.blockedRam ?? 0) > 0 &&
                ns.getServerMaxRam(name) - ns.getServerUsedRam(name) < selfHelp,
        )
        .map(([name]) => name);
}

//----------------------------------------------------------------------------
/** The server a darknet-free-ram.js process frees, from its arguments. */
function freerTarget(process) {
    return process.args[process.args.indexOf('--target') + 1];
}

//----------------------------------------------------------------------------
/**
 * Splits this server's spare RAM, and what its phishers hold, between
 * freeing neighbours and phishing: --free-neighbour-share of it at most to
 * freeing, the rest to phishing. Phishers that hold more than their part
 * are stopped and started again smaller; when a freer exits, the next loop
 * gives its RAM back to phishing. One neighbour is freed at a time: the
 * first that needs it takes the whole share, the rest wait for it to exit.
 * @param {NS} ns
 * @param {Record<string, string | number | boolean>} options flags, as getConfiguration returns them
 * @param {string} host
 * @param {string} port
 * @param {boolean} phishing whether phishing may run this loop
 * @param {import('./lib/darknet.js').Report} report this loop's
 */
function shareRam(ns, options, host, port, phishing, report) {
    const cap = Number(options['free-neighbour-share']);
    const reserve = Number(options['phish-reserve-ram']);
    const freeRam = ns.getScriptRam(FREE_RAM_SCRIPT, host);
    const phishRam = ns.getScriptRam(PHISH_SCRIPT, host);
    const running = ns.ps(host);
    const phishers = running.filter((process) => process.filename === PHISH_SCRIPT);
    const freers = running.filter((process) => process.filename === FREE_RAM_SCRIPT && freerTarget(process) !== host);
    const needy =
        options['keep-blocked-ram'] || cap <= 0
            ? []
            : neighboursToFree(ns, host, report).filter((name) => !freers.some((p) => freerTarget(p) === name));
    const freerHeld = freers.reduce((sum, process) => sum + process.threads * freeRam, 0);
    const pool =
        ns.getServerMaxRam(host) -
        ns.getServerUsedRam(host) +
        phishers.reduce((sum, process) => sum + process.threads * phishRam, 0);
    let threads = 0;

    if (needy.length > 0) {
        threads = Math.floor(Math.max(0, cap * (pool + freerHeld) - freerHeld) / freeRam);

        // Below a share of 1, phishing keeps room for one thread where the
        // pool holds that and a freer thread both.
        if (phishing && cap < 1) threads = Math.min(threads, Math.floor((pool - reserve - phishRam) / freeRam));

        // Where the pool cannot hold both, the freer wins: freed RAM goes on
        // earning on the neighbour, while a phishing thread earns only here.
        if (threads < 1 && freerHeld === 0 && pool >= freeRam) threads = 1;
    }

    if (phishing) {
        const phishThreads = Math.floor((pool - threads * freeRam - reserve) / phishRam);

        if (phishers.reduce((sum, process) => sum + process.threads, 0) > phishThreads)
            for (const process of phishers) ns.kill(process.pid);
    }

    if (threads > 0)
        ns.exec(
            FREE_RAM_SCRIPT,
            host,
            { threads, preventDuplicates: true },
            '--target',
            needy[0],
            '--report-port',
            port,
        );

    if (!phishing) return;

    const phishThreads = Math.floor((ns.getServerMaxRam(host) - ns.getServerUsedRam(host) - reserve) / phishRam);

    if (phishThreads > 0) ns.exec(PHISH_SCRIPT, host, phishThreads);
}

//----------------------------------------------------------------------------
/**
 * On a darknet server: open any caches, free its own blocked RAM with every
 * thread that fits, the default-off actions, then share what is left
 * between freeing a neighbour and, once nothing is left to loot here,
 * phishing (shareRam). Freeing the block drops one more cache, which the
 * next loop opens. A cache that appears later (phishing drops one now and
 * then) stops the phishers so the opener fits; the loop after that starts
 * them again.
 * @param {NS} ns
 * @param {Record<string, string | number | boolean>} options flags, as getConfiguration returns them
 * @param {string} host
 * @param {CrawlState} state
 * @param {import('./lib/darknet.js').Report} report this loop's
 */
export function tendSelf(ns, options, host, state, report) {
    const port = String(options['report-port']);
    const spare = () => ns.getServerMaxRam(host) - ns.getServerUsedRam(host);
    const blocked = !options['keep-blocked-ram'] && ns.dnet.getServerDetails(host).blockedRam > 0;
    const caches = !options['no-loot'] && ns.ls(host, '.cache').length > 0;
    const running = ns.ps(host);

    if (caches && !running.some((process) => process.filename === LOOT_SCRIPT)) {
        const lootArgs = ['--report-port', port];

        if (options['storm-seed']) lootArgs.push('--storm-seed');

        if (spare() < ns.getScriptRam(LOOT_SCRIPT, host))
            for (const process of running) if (process.filename === PHISH_SCRIPT) ns.kill(process.pid);

        ns.exec(LOOT_SCRIPT, host, { preventDuplicates: true }, ...lootArgs);
    }

    if (blocked) {
        const threads = Math.floor(spare() / ns.getScriptRam(FREE_RAM_SCRIPT, host));
        const freeArgs = ['--target', host, '--report-port', port];

        if (threads > 0) ns.exec(FREE_RAM_SCRIPT, host, { threads, preventDuplicates: true }, ...freeArgs);
    }

    if (options['stasis-link'] && !state.stasisTried)
        state.stasisTried = ns.exec(STASIS_SCRIPT, host, { preventDuplicates: true }, '--report-port', port) !== 0;

    if (options.migrate) {
        const online = Object.entries(report.servers).filter(([, fields]) => fields.online);
        const done = online.every(([, fields]) => fields.status === 'cracked');
        const movable = online.find(([name, fields]) => !fields.isStationary && !state.migrating.has(name));

        if (done && movable && ns.exec(MIGRATE_SCRIPT, host, { preventDuplicates: true }, movable[0]) !== 0)
            state.migrating.add(movable[0]);
    }

    shareRam(ns, options, host, port, !options['no-phish'] && !caches && !blocked, report);
}

//----------------------------------------------------------------------------
/**
 * On home: merges every waiting report into the two files. They are read
 * fresh each time, so a cleanup.js run starts them over.
 * @param {NS} ns
 * @param {number} port
 */
export function collectReports(ns, port) {
    const reports = takeReports(ns, port);

    if (reports.length === 0) return 0;

    const details = readDetails(ns) ?? emptyDetails();
    const tree = readTree(ns) ?? emptyTree();

    for (const report of reports) applyReport(details, tree, report);

    writeDarknetFiles(ns, details, tree);

    return reports.length;
}

/**
 * What one run of the crawler remembers between loops.
 * @typedef {object} CrawlState
 * @property {Map<string, number>} retryAt when a server that could not be cracked is tried again
 * @property {Map<string, string>} cracked passwords this run found or confirmed
 * @property {Set<string>} logsTaken servers with no solver whose logs were captured
 * @property {boolean} stasisTried
 * @property {Set<string>} migrating
 */

//----------------------------------------------------------------------------
/** @param {NS} ns */
export async function main(ns) {
    const options = getConfiguration(ns, argsSchema);

    if (!options) return;

    ns.disableLog('ALL');

    const host = ns.getHostname();
    const atHome = host === 'home';
    const port = Number(options['report-port']);

    if (atHome && ns.ps('home').some((process) => process.filename === CRAWLER_SCRIPT && process.pid !== ns.pid))
        return log(ns, `INFO: ${CRAWLER_SCRIPT} already runs on home, which is the one collector.`);

    // A session on its own server lets this copy start scripts here.
    if (!atHome) ns.dnet.connectToSession(host, String(options['self-password']));

    // ICEBOX: 2026-12-08, #28 - singularity route deferred. Darknet
    // backdoor, install backdoor, backdoor darknet server, remote exec,
    // connect from terminal. Terminal `backdoor` does work on a darknet
    // server with admin rights (src/Terminal/commands/backdoor.ts), but
    // reaching one by typed `connect`s walks a tree that mutates mid-walk,
    // and a failed connect leaves `backdoor` to run on whatever server the
    // terminal stopped at. Prefer Singularity (connect + installBackdoor)
    // once the owner has it; until then --backdoor is recorded and ignored.
    if (options.backdoor && atHome) log(ns, 'WARNING: --backdoor is not acted on yet; no backdoor was installed.');

    /** @type {CrawlState} */
    const state = {
        retryAt: new Map(),
        cracked: new Map(),
        logsTaken: new Set(),
        stasisTried: false,
        migrating: new Set(),
    };

    while (true) {
        const report = await crawlOnce(ns, options, host, state);

        sendReport(ns, port, report);

        if (!atHome) {
            tendSelf(ns, options, host, state, report);
            await ns.sleep(Number(options.interval));
            continue;
        }

        const step = Math.max(Number(options['collect-interval']), 1);

        for (let waited = 0; waited < Number(options.interval); waited += step) {
            collectReports(ns, port);
            await ns.sleep(step);
        }
    }
}
