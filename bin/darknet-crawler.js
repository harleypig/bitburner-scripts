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
import {
    COLLECT_INTERVAL_MS,
    CRAWL_INTERVAL_MS,
    CRAWLER_FILES,
    CRAWLER_SCRIPT,
    CRAWLER_VERSION,
    DARKNET_SCRIPTS,
    DEFAULT_KEEPER_PORT,
    DEFAULT_REPORT_PORT,
    DETAILS_FILE,
    EVENT_LOG_LINES,
    FREE_NEIGHBOUR_SHARE,
    FREE_RAM_SCRIPT,
    HEARTBLEED_LOG_LINES,
    HOME_VERSION_FILE,
    KEEPER_BASE,
    KEEPER_MARGIN,
    KEEPER_STEP,
    LOOT_SCRIPT,
    MAX_ATTEMPTS,
    MIGRATE_SCRIPT,
    PHISH_RESERVE_RAM,
    PHISH_SCRIPT,
    RETRY_DELAY_MS,
    STASIS_SCRIPT,
    TIMEOUT_RETRIES,
} from '../data/darknet.js';
import { CACHE_EXTENSION } from '../data/game.js';
import { getConfiguration, log } from '../lib/config.js';
import {
    appendEventLog,
    applyReport,
    chooseKeepers,
    dropGone,
    emptyDetails,
    emptyTree,
    fieldsFromDetails,
    publishKeepers,
    readDetails,
    readKeepers,
    readTree,
    sendReport,
    syncStasis,
    takeReports,
    writeDarknetFiles,
} from '../lib/darknet.js';
import { feedbackFor, solvers } from '../lib/darknet-solvers.js';

// Boolean flags can only be switched on from the command line, so a
// behaviour that is on by default is turned off by a `no-` flag.
/** @type {[string, string | number | boolean | string[]][]} */
export const argsSchema = [
    ['interval', CRAWL_INTERVAL_MS], // Milliseconds between crawl loops
    ['collect-interval', COLLECT_INTERVAL_MS], // On home: milliseconds between reads of the report port while waiting
    ['report-port', DEFAULT_REPORT_PORT], // Port the copies report on; any free port number
    ['max-attempts', MAX_ATTEMPTS], // Password attempts on one server before giving up on it for --retry-delay
    ['timeout-retries', TIMEOUT_RETRIES], // Retries of one attempt that timed out from darknet instability
    ['heartbleed-logs', HEARTBLEED_LOG_LINES], // Log lines read back after a failed attempt to find its feedback
    ['retry-delay', RETRY_DELAY_MS], // Milliseconds before a server that could not be cracked is tried again
    ['phish-reserve-ram', PHISH_RESERVE_RAM], // GB of a cracked server's RAM to leave free of phishing
    // Share, 0 to 1, of a darknet server's spare RAM (with what its phishers
    // hold) that may free blocked neighbours; the rest phishes. 1 gives
    // freeing all of it, 0 frees no neighbour. Its own block is always freed
    // first, with every thread that fits.
    ['free-neighbour-share', FREE_NEIGHBOUR_SHARE],
    ['no-spread', false], // Do not copy this script onto cracked servers
    ['no-loot', false], // Do not run darknet-loot.js (open .cache files)
    ['keep-blocked-ram', false], // Do not run darknet-free-ram.js (memoryReallocation)
    ['no-phish', false], // Do not fill spare RAM with darknet-phish.js
    // Stasis links: a linked server is not movable, so a webstorm neither
    // deletes, moves nor restarts it
    // (src/DarkNet/utils/darknetNetworkUtils.ts); the link also sets its
    // backdoor flag, which allows remote access to it.
    // The game allows 1 link, plus 1 each for The Broken Wings, The Hammer
    // and The Staff (src/DarkNet/effects/effects.ts). darknet-stasis.js
    // costs 12 GB for setStasisLink and takes up to 30 s to link or unlink.
    // Home keeps the links on the keepers: the cracked, movable servers
    // scoring highest by maxRam × (--keeper-base + --keeper-step × depth),
    // a linked one kept until a challenger beats it by --keeper-margin.
    ['no-stasis-link', false],
    ['keeper-port', DEFAULT_KEEPER_PORT], // Port home publishes the keepers on; any free port number but --report-port
    ['keeper-base', KEEPER_BASE], // Keeper score per GB at depth 0
    ['keeper-step', KEEPER_STEP], // Keeper score per GB added by each level of depth
    ['keeper-margin', KEEPER_MARGIN], // Times a linked server's score a challenger must beat to take its link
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
    // Storm seed: by default darknet-loot.js runs STORM_SEED.exe wherever
    // one turns up. The webstorm touches only darknet servers: it deletes
    // every frozen one, about 60% of the movable ones, moves about 60% of
    // the rest and restarts every movable one, which kills its scripts and
    // drops sessions but keeps its password. Stationary and stasis-linked
    // servers are not movable. A seed appears only when a block is cleared,
    // at most once per 30 minutes (src/DarkNet/effects/ramblock.ts).
    ['no-storm-seed', false],
    ['no-event-log', false], // Send no events home, and on home write none to Temp/darknet-log.txt
    ['event-log-lines', EVENT_LOG_LINES], // On home: lines Temp/darknet-log.txt keeps, the newest
    ['self-password', ''], // Set by the copy that launched this one: the password of this server
    ['crawler-version', 0], // Set by the copy that launched this one: its CRAWLER_VERSION; 0 is unversioned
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
 * the target's and this version's number.
 * @param {(string | number | boolean)[]} args
 * @param {string} password
 */
export function childArgs(args, password) {
    const kept = [];

    for (let i = 0; i < args.length; i++) {
        if (args[i] === '--self-password' || args[i] === '--crawler-version') i++;
        else kept.push(args[i]);
    }

    return [...kept, '--self-password', password, '--crawler-version', CRAWLER_VERSION];
}

//----------------------------------------------------------------------------
/** The CRAWLER_VERSION a running crawler was started with; 0 if none. */
function versionOf(process) {
    const at = process.args.indexOf('--crawler-version');

    return at === -1 ? 0 : Number(process.args[at + 1]);
}

//----------------------------------------------------------------------------
/** GB, as the game rounds it. */
function gb(amount) {
    return `${Math.round(amount * 100) / 100} GB`;
}

//----------------------------------------------------------------------------
/**
 * Prints a notable event and, unless --no-event-log, queues it for the
 * event log on home. A message repeated under the same key is printed but
 * not queued again, so a condition that holds every loop is logged once.
 * @param {NS} ns
 * @param {CrawlState} state
 * @param {string} key what the message is about
 * @param {string} message
 */
function event(ns, state, key, message) {
    ns.print(message);

    if (state.quiet || state.said.get(key) === message) return;

    state.said.set(key, message);
    state.events.push({ at: Date.now(), server: state.host, message });
}

//----------------------------------------------------------------------------
/**
 * exec, with what happened recorded as an event: what started and with how
 * many threads, or why it did not. A script that does not fit says what it
 * needs and has; any other failure gives the game's own reason, from this
 * script's log, where it logged one.
 * @param {NS} ns
 * @param {CrawlState} state
 * @param {string} file
 * @param {string} target
 * @param {number} threads
 * @param {(string | number | boolean)[]} args
 * @param {boolean} [preventDuplicates]
 * @returns {number} the PID, 0 if it did not start
 */
function launch(ns, state, file, target, threads, args, preventDuplicates = true) {
    const key = `start ${file} ${target} ${args.join(' ')}`;
    const pid = ns.exec(file, target, { threads, preventDuplicates }, ...args);

    if (pid !== 0) {
        event(ns, state, key, `started ${file} on ${target}, ${threads} thread(s) ${args.join(' ')}`.trim());
        return pid;
    }

    const needs = ns.getScriptRam(file, state.host) * threads;
    const has = ns.getServerMaxRam(target) - ns.getServerUsedRam(target);
    const gameSays = ns.getScriptLogs().at(-1) ?? '';
    const reason =
        needs > has + 0.001
            ? `does not fit: needs ${gb(needs)}, has ${gb(has)}`
            : gameSays.startsWith('exec:')
              ? gameSays
              : 'exec returned 0';

    event(ns, state, key, `did not start ${file} on ${target} (${threads} thread(s)): ${reason}`);

    return 0;
}

//----------------------------------------------------------------------------
/**
 * The RAM one thread of `file` costs here. The game answers 0 for a script
 * that is not on the server, so a missing one is fetched, with the rest of
 * the crawler files to keep the set from one version, before asking again.
 * @param {NS} ns
 * @param {CrawlState} state
 * @param {string} file
 * @returns {number} 0 if it is still missing
 */
function scriptRamHere(ns, state, file) {
    const ram = ns.getScriptRam(file, state.host);

    if (ram > 0) return ram;

    // A script may always scp onto its own server; home's files are the
    // current ones.
    if (state.host !== 'home') ns.scp(CRAWLER_FILES, state.host, 'home');

    const fetched = ns.getScriptRam(file, state.host);

    event(
        ns,
        state,
        `missing ${file}`,
        fetched > 0
            ? `${file} was missing here; copied the crawler files from home`
            : `${file} is missing here and could not be copied from home; not running it`,
    );

    return fetched;
}

//----------------------------------------------------------------------------
/**
 * Threads of `file` that fit in `ram` GB: a whole number, 0 when none fit
 * or the script is missing here.
 * @param {NS} ns
 * @param {CrawlState} state
 * @param {string} file
 * @param {number} ram
 */
function threadsFor(ns, state, file, ram) {
    const perThread = scriptRamHere(ns, state, file);
    const threads = perThread > 0 ? Math.floor(ram / perThread) : 0;

    return Number.isFinite(threads) && threads > 0 ? threads : 0;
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

    for (
        let retry = 0;
        retry < Number(options['timeout-retries']) && result.code === ns.enums.DarknetResponseCode.RequestTimeOut;
        retry++
    )
        result = await ns.dnet.authenticate(target, guess);

    if (result.success) return { success: true, feedback: null };

    if (result.code !== ns.enums.DarknetResponseCode.AuthFailure) {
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
 * @param {Partial<import('../lib/darknet.js').DarknetRecord>} fields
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
 * Puts the current crawler on a server it has a session with. One already
 * running this version or a newer one is left alone; an older or
 * unversioned one is stopped with the server's other darknet scripts,
 * which are as old, before the current files are copied on and started.
 * @param {NS} ns
 * @param {CrawlState} state
 * @param {string} target
 * @param {string | undefined} password
 */
function spread(ns, state, target, password) {
    // From home, so every copy has the latest passwords.
    ns.scp(DETAILS_FILE, target, 'home');

    const running = ns.ps(target);
    const crawlers = running.filter((process) => process.filename === CRAWLER_SCRIPT);
    const newest = Math.max(-1, ...crawlers.map(versionOf));

    if (newest >= CRAWLER_VERSION) {
        ns.print(`  ${target}: crawler version ${newest} runs there; left alone`);
        return;
    }

    if (crawlers.length > 0) {
        for (const process of running) if (DARKNET_SCRIPTS.includes(process.filename)) ns.kill(process.pid);

        event(
            ns,
            state,
            `replace ${target}`,
            `replaced crawler version ${newest} on ${target} with version ${CRAWLER_VERSION}`,
        );
    }

    // From home, so every copy runs the latest scripts.
    if (!ns.scp(CRAWLER_FILES, target, 'home'))
        event(ns, state, `copy ${target}`, `could not copy the crawler files to ${target}`);

    launch(ns, state, CRAWLER_SCRIPT, target, 1, childArgs(ns.args, password ?? ''));
}

//----------------------------------------------------------------------------
/**
 * Probes the neighbours, cracks and spreads to each one it can.
 * @param {NS} ns
 * @param {Record<string, string | number | boolean>} options flags, as getConfiguration returns them
 * @param {string} host
 * @param {CrawlState} state
 * @returns {Promise<import('../lib/darknet.js').Report>}
 */
export async function crawlOnce(ns, options, host, state) {
    const now = Date.now();
    const neighbours = ns.dnet.probe();

    ns.print(`${host}: neighbours ${neighbours.join(', ') || 'none'}`);
    const report = { from: host, at: now, neighbours, servers: {} };
    const known = knownPasswords(ns, state.cracked);

    for (const target of neighbours) {
        if ((state.retryAt.get(target) ?? 0) > now) continue;

        const details = ns.dnet.getServerDetails(target);
        const fields = fieldsFromDetails(details);

        report.servers[target] = fields;

        if (!details.isOnline) {
            ns.print(`  ${target}: offline`);
            continue;
        }

        fields.maxRam = ns.getServerMaxRam(target);

        const session = await gainSession(ns, options, target, details, known.get(target), fields, state.logsTaken);

        if (!session.ok) {
            state.retryAt.set(target, now + Number(options['retry-delay']));
            event(ns, state, `crack ${target}`, `could not crack ${target} (${details.modelId}): ${fields.status}`);
            continue;
        }

        fields.status = 'cracked';

        if (session.password !== undefined) {
            fields.password = session.password;

            if (!state.cracked.has(target))
                event(ns, state, `crack ${target}`, `cracked ${target} (${details.modelId})`);

            state.cracked.set(target, session.password);
        }

        if (options['no-spread']) ns.print(`  ${target}: cracked; not spreading (--no-spread)`);
        else spread(ns, state, target, session.password);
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
 * @param {import('../lib/darknet.js').Report} report this loop's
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
 * @param {CrawlState} state
 * @param {string} port
 * @param {string} why phishing may not run this loop, or '' if it may
 * @param {import('../lib/darknet.js').Report} report this loop's
 */
function shareRam(ns, options, state, port, why, report) {
    const host = state.host;
    const cap = Number(options['free-neighbour-share']);
    const reserve = Number(options['phish-reserve-ram']);
    const freeRam = scriptRamHere(ns, state, FREE_RAM_SCRIPT);
    const phishRam = scriptRamHere(ns, state, PHISH_SCRIPT);
    const running = ns.ps(host);
    const phishers = running.filter((process) => process.filename === PHISH_SCRIPT);
    const freers = running.filter((process) => process.filename === FREE_RAM_SCRIPT && freerTarget(process) !== host);
    const candidates = options['keep-blocked-ram'] || cap <= 0 ? [] : neighboursToFree(ns, host, report);
    const needy = candidates.filter((name) => !freers.some((p) => freerTarget(p) === name));
    const freerHeld = freers.reduce((sum, process) => sum + process.threads * freeRam, 0);
    const pool =
        ns.getServerMaxRam(host) -
        ns.getServerUsedRam(host) +
        phishers.reduce((sum, process) => sum + process.threads * phishRam, 0);
    const phishing = why === '' && phishRam > 0;
    let threads = 0;

    for (const process of freers) ns.print(`  freeing ${freerTarget(process)}: ${process.threads} thread(s) running`);

    if (needy.length > 0 && freeRam > 0) {
        threads = threadsFor(ns, state, FREE_RAM_SCRIPT, Math.max(0, cap * (pool + freerHeld) - freerHeld));

        // Below a share of 1, phishing keeps room for one thread where the
        // pool holds that and a freer thread both.
        if (phishing && cap < 1)
            threads = Math.min(threads, threadsFor(ns, state, FREE_RAM_SCRIPT, pool - reserve - phishRam));

        // Where the pool cannot hold both, the freer wins: freed RAM goes on
        // earning on the neighbour, while a phishing thread earns only here.
        if (threads < 1 && freerHeld === 0 && pool >= freeRam) threads = 1;

        if (threads < 1) ns.print(`  not freeing ${needy[0]}: no room (${gb(pool)} to share)`);
    }

    if (phishing) {
        const phishThreads = threadsFor(ns, state, PHISH_SCRIPT, pool - threads * freeRam - reserve);
        const held = phishers.reduce((sum, process) => sum + process.threads, 0);

        if (held > phishThreads) {
            for (const process of phishers) ns.kill(process.pid);

            event(ns, state, 'phish resize', `stopped ${held} phishing thread(s) to make room; restarting smaller`);
        }
    }

    if (threads > 0) launch(ns, state, FREE_RAM_SCRIPT, host, threads, ['--target', needy[0], '--report-port', port]);

    if (!phishing) {
        ns.print(`  not phishing: ${why || `${PHISH_SCRIPT} is missing here`}`);
        return;
    }

    const spare = ns.getServerMaxRam(host) - ns.getServerUsedRam(host) - reserve;
    const phishThreads = threadsFor(ns, state, PHISH_SCRIPT, spare);

    if (phishThreads > 0) launch(ns, state, PHISH_SCRIPT, host, phishThreads, [], false);
    else ns.print(`  not adding phishing: needs ${gb(phishRam)} a thread, ${gb(spare)} spare`);
}

//----------------------------------------------------------------------------
/**
 * Brings this server's stasis link in line with the keepers home last
 * published: links it when it is a keeper, unlinks it when it is not, and
 * does nothing before home has published. One darknet-stasis.js at a time;
 * a later loop tries again until the link matches. Phishers are stopped to
 * make room for it only when that is enough to fit it.
 * @param {NS} ns
 * @param {Record<string, string | number | boolean>} options flags, as getConfiguration returns them
 * @param {CrawlState} state
 * @param {string} port the report port
 */
function tendStasis(ns, options, state, port) {
    const host = state.host;
    const keepers = readKeepers(ns, Number(options['keeper-port']));

    if (keepers === null) return;

    const keeper = keepers.includes(host);

    if (ns.dnet.getStasisLinkedServers().includes(host) === keeper) return;

    const running = ns.ps(host);

    if (running.some((process) => process.filename === STASIS_SCRIPT)) {
        ns.print(`  ${STASIS_SCRIPT} is already running`);
        return;
    }

    const stasisRam = scriptRamHere(ns, state, STASIS_SCRIPT);

    if (stasisRam <= 0) return;

    const phishers = running.filter((process) => process.filename === PHISH_SCRIPT);
    const phishHeld = phishers.reduce((sum, process) => sum + process.threads * ns.getScriptRam(PHISH_SCRIPT, host), 0);
    const spare = ns.getServerMaxRam(host) - ns.getServerUsedRam(host);
    const what = keeper ? 'link' : 'unlink';

    if (spare + phishHeld < stasisRam) {
        ns.print(`  not ${what}ing stasis: needs ${gb(stasisRam)}, has ${gb(spare)} with ${gb(phishHeld)} phishing`);
        return;
    }

    if (spare < stasisRam) {
        for (const process of phishers) ns.kill(process.pid);

        event(ns, state, 'phish stop stasis', `stopped phishing so ${STASIS_SCRIPT} fits to ${what} ${host}`);
    }

    launch(ns, state, STASIS_SCRIPT, host, 1, keeper ? ['--report-port', port] : ['--report-port', port, '--unlink']);
}

//----------------------------------------------------------------------------
/**
 * On home: drops from the details file the records of servers the game no
 * longer has. getServerDetails reports a server the darknet deleted as
 * offline, and throws on a hostname the game does not know at all, as
 * every old one is after an augment install replaces the darknet.
 * @param {NS} ns
 * @param {CrawlState} state
 */
function forgetGone(ns, state) {
    const details = readDetails(ns);

    if (details === null) return;

    const gone = dropGone(details, (hostname) => {
        try {
            return ns.dnet.getServerDetails(hostname).isOnline;
        } catch {
            return false;
        }
    });

    if (gone.length === 0) return;

    writeDarknetFiles(ns, details, readTree(ns) ?? emptyTree());
    event(ns, state, 'gone', `forgot ${gone.length} server(s) the darknet no longer has: ${gone.join(', ')}`);
}

//----------------------------------------------------------------------------
/**
 * On home: chooses the keepers from the details file and publishes them on
 * --keeper-port for the copies, and keeps each record's `stasis` true to
 * the game.
 * @param {NS} ns
 * @param {Record<string, string | number | boolean>} options flags, as getConfiguration returns them
 * @param {CrawlState} state
 */
function keepStasis(ns, options, state) {
    const linked = ns.dnet.getStasisLinkedServers();
    const details = readDetails(ns) ?? emptyDetails();

    if (syncStasis(details, linked)) writeDarknetFiles(ns, details, readTree(ns) ?? emptyTree());

    // forgetGone ran just before, so every record is of a server that exists.
    const keepers = chooseKeepers(details.servers, linked, ns.dnet.getStasisLinkLimit(), {
        base: Number(options['keeper-base']),
        step: Number(options['keeper-step']),
        margin: Number(options['keeper-margin']),
    });

    publishKeepers(ns, Number(options['keeper-port']), keepers);
    event(ns, state, 'keepers', `stasis link keepers: ${keepers.join(', ') || 'none'}`);
}

//----------------------------------------------------------------------------
/**
 * On a darknet server: open any caches, free its own blocked RAM with every
 * thread that fits, the stasis link and the default-off actions, then share
 * what is left between freeing a neighbour and, once nothing is left to
 * loot here, phishing (shareRam). Freeing the block drops one more cache,
 * which the next loop opens. A cache that appears later (phishing drops one
 * now and then) stops the phishers so the opener fits; the loop after that
 * starts them again.
 * @param {NS} ns
 * @param {Record<string, string | number | boolean>} options flags, as getConfiguration returns them
 * @param {string} host
 * @param {CrawlState} state
 * @param {import('../lib/darknet.js').Report} report this loop's
 */
export function tendSelf(ns, options, host, state, report) {
    const port = String(options['report-port']);
    const spare = () => ns.getServerMaxRam(host) - ns.getServerUsedRam(host);
    const blockedRam = ns.dnet.getServerDetails(host).blockedRam;
    const blocked = !options['keep-blocked-ram'] && blockedRam > 0;
    // One ls lists caches and programs alike (src/NetscriptFunctions.ts ls).
    const files = options['no-loot'] ? [] : ns.ls(host);
    const caches = files.filter((file) => file.endsWith(CACHE_EXTENSION));
    const seed = !options['no-storm-seed'] && files.includes(ns.enums.ProgramName.stormSeed);
    const running = ns.ps(host);
    const looting = running.some((process) => process.filename === LOOT_SCRIPT);

    ns.print(
        `${host}: RAM max ${gb(ns.getServerMaxRam(host))}, used ${gb(ns.getServerUsedRam(host))} ` +
            `(blocked ${gb(blockedRam)}), spare ${gb(spare())}`,
    );

    if ((caches.length > 0 || seed) && !looting) {
        const lootRam = scriptRamHere(ns, state, LOOT_SCRIPT);
        const lootArgs = ['--report-port', port];

        if (options['no-storm-seed']) lootArgs.push('--no-storm-seed');

        if (lootRam > 0 && spare() < lootRam) {
            for (const process of running) if (process.filename === PHISH_SCRIPT) ns.kill(process.pid);

            event(ns, state, 'phish stop', `stopped phishing so ${LOOT_SCRIPT} fits for ${caches.length} cache(s)`);
        }

        if (lootRam > 0) launch(ns, state, LOOT_SCRIPT, host, 1, lootArgs);
    } else if (caches.length > 0 || seed) ns.print(`  ${LOOT_SCRIPT} is already running`);
    else ns.print('  nothing to loot');

    if (blocked && !running.some((process) => process.filename === FREE_RAM_SCRIPT && freerTarget(process) === host)) {
        const threads = threadsFor(ns, state, FREE_RAM_SCRIPT, spare());

        if (threads > 0) launch(ns, state, FREE_RAM_SCRIPT, host, threads, ['--target', host, '--report-port', port]);
        else ns.print(`  not freeing own ${gb(blockedRam)} block: no room (${gb(spare())} spare)`);
    }

    if (!options['no-stasis-link']) tendStasis(ns, options, state, port);

    if (options.migrate) {
        const online = Object.entries(report.servers).filter(([, fields]) => fields.online);
        const done = online.every(([, fields]) => fields.status === 'cracked');
        const movable = online.find(([name, fields]) => !fields.isStationary && !state.migrating.has(name));

        if (done && movable && launch(ns, state, MIGRATE_SCRIPT, host, 1, [movable[0]]) !== 0)
            state.migrating.add(movable[0]);
    }

    let why = '';

    if (options['no-phish']) why = '--no-phish';
    else if (caches.length > 0) why = `waiting on ${caches.length} cache(s) to be opened`;
    else if (blocked) why = `waiting on the ${gb(blockedRam)} block to be freed`;

    shareRam(ns, options, state, port, why, report);
}

//----------------------------------------------------------------------------
/**
 * On home: merges every waiting report into the two files. They are read
 * fresh each time, so a cleanup.js run starts them over.
 * @param {NS} ns
 * @param {number} port
 * @param {Record<string, string | number | boolean>} options flags, as getConfiguration returns them
 */
export function collectReports(ns, port, options) {
    const reports = takeReports(ns, port);

    if (reports.length === 0) return 0;

    const details = readDetails(ns) ?? emptyDetails();
    const tree = readTree(ns) ?? emptyTree();

    for (const report of reports) applyReport(details, tree, report);

    writeDarknetFiles(ns, details, tree);

    if (!options['no-event-log'])
        appendEventLog(
            ns,
            reports.flatMap((report) => report.events ?? []),
            Number(options['event-log-lines']),
        );

    return reports.length;
}

/**
 * What one run of the crawler remembers between loops.
 * @typedef {object} CrawlState
 * @property {Map<string, number>} retryAt when a server that could not be cracked is tried again
 * @property {Map<string, string>} cracked passwords this run found or confirmed
 * @property {Set<string>} logsTaken servers with no solver whose logs were captured
 * @property {Set<string>} migrating
 * @property {string} host the server this copy runs on
 * @property {boolean} quiet --no-event-log
 * @property {import('../lib/darknet.js').DarknetEvent[]} events queued for the next report
 * @property {Map<string, string>} said the last event message queued under each key
 */

//----------------------------------------------------------------------------
/** @param {NS} ns */
export async function main(ns) {
    const options = getConfiguration(ns, argsSchema);

    if (!options) return;

    ns.disableLog('ALL');
    // The game writes why an exec failed to this script's log.
    ns.enableLog('exec');

    const host = ns.getHostname();
    const atHome = host === 'home';
    const port = Number(options['report-port']);

    if (atHome) {
        const others = ns.ps('home').filter((process) => process.filename === CRAWLER_SCRIPT && process.pid !== ns.pid);
        const theirs = Number(ns.read(HOME_VERSION_FILE)) || 0;

        if (others.length > 0 && theirs >= CRAWLER_VERSION)
            return log(
                ns,
                `INFO: ${CRAWLER_SCRIPT} version ${theirs} already runs on home, which is the one collector.`,
            );

        // The one running is older, or from before versions were recorded.
        for (const process of others) ns.kill(process.pid);

        if (others.length > 0)
            log(
                ns,
                `INFO: Replaced the older ${CRAWLER_SCRIPT} on home (version ${theirs}) with version ${CRAWLER_VERSION}.`,
            );

        ns.write(HOME_VERSION_FILE, String(CRAWLER_VERSION), 'w');
    }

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
        migrating: new Set(),
        host,
        quiet: Boolean(options['no-event-log']),
        events: [],
        said: new Map(),
    };

    while (true) {
        const report = await crawlOnce(ns, options, host, state);

        if (!atHome) {
            tendSelf(ns, options, host, state, report);
            report.events = state.events.splice(0);
            sendReport(ns, port, report);
            await ns.sleep(Number(options.interval));
            continue;
        }

        sendReport(ns, port, report);

        forgetGone(ns, state);

        if (!options['no-stasis-link']) keepStasis(ns, options, state);

        if (!state.quiet) appendEventLog(ns, state.events.splice(0), Number(options['event-log-lines']));

        const step = Math.max(Number(options['collect-interval']), 1);

        for (let waited = 0; waited < Number(options.interval); waited += step) {
            collectReports(ns, port, options);
            await ns.sleep(step);
        }
    }
}
