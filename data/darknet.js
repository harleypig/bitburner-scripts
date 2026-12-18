// The darknet scripts' own values: their file names, the ports they talk
// on, the defaults of their arguments, and the limits their solvers work
// to. Change a default here, or override it with the argument it names.
// Data only: no functions, no imports, no `ns`.
//
// This file is in CRAWLER_FILES, so changing anything here means bumping
// CRAWLER_VERSION.

/**
 * The version of the darknet scripts. Bump it whenever any file in
 * CRAWLER_FILES changes: a copy replaces a neighbour's crawler, and that
 * server's helper scripts, when they run a lower version or none, because
 * a running script keeps the code it started with when its file is
 * overwritten.
 */
export const CRAWLER_VERSION = 10;

/**
 * Under Temp/, so cleanup.js deletes it, cracked passwords included; the
 * crawler cracks again. See lib/darknet.js for what it holds.
 */
export const DETAILS_FILE = 'Temp/darknet-servers.txt';

/** Under Temp/; volatile by nature, see lib/darknet.js. */
export const TREE_FILE = 'Temp/darknet-tree.txt';

/**
 * Notable events from every copy, one line each, oldest first; the copy on
 * home appends to it and trims it to its --event-log-lines.
 */
export const EVENT_LOG_FILE = 'Temp/darknet-log.txt';

/** The version of the copy running on home, so a newer one can replace it. */
export const HOME_VERSION_FILE = 'Temp/darknet-crawler-version.txt';

/** Bumped when a file's shape changes; another version reads as missing. */
export const DETAILS_VERSION = 1;
export const TREE_VERSION = 1;

export const CRAWLER_SCRIPT = 'bin/darknet-crawler.js';
export const LOOT_SCRIPT = 'workers/darknet-loot.js';
export const FREE_RAM_SCRIPT = 'workers/darknet-free-ram.js';
export const PHISH_SCRIPT = 'workers/darknet-phish.js';
export const STASIS_SCRIPT = 'workers/darknet-stasis.js';
export const MIGRATE_SCRIPT = 'workers/darknet-migrate.js';

/** What runs on a darknet server for the crawler, the crawler included. */
export const DARKNET_SCRIPTS = [
    CRAWLER_SCRIPT,
    FREE_RAM_SCRIPT,
    LOOT_SCRIPT,
    PHISH_SCRIPT,
    STASIS_SCRIPT,
    MIGRATE_SCRIPT,
];

/**
 * Everything a copy needs on the server it runs on: the darknet scripts and
 * every file they import.
 */
export const CRAWLER_FILES = [
    CRAWLER_SCRIPT,
    LOOT_SCRIPT,
    FREE_RAM_SCRIPT,
    PHISH_SCRIPT,
    STASIS_SCRIPT,
    MIGRATE_SCRIPT,
    'lib/darknet.js',
    'lib/darknet-solvers.js',
    'data/darknet.js',
    'data/game.js',
    'data/game-passwords.js',
    'lib/config.js',
];

/** Default --report-port: the port copies report to the collector on home. */
export const DEFAULT_REPORT_PORT = 20;

/** Default --keeper-port: the port home publishes the keepers on. */
export const DEFAULT_KEEPER_PORT = 21;

/** The cache messages kept per server in the details file, the newest. */
export const LOOT_MESSAGES_KEPT = 10;

// Defaults of bin/darknet-crawler.js's arguments, each described in its
// argsSchema under the argument named.

/** --interval, ms */
export const CRAWL_INTERVAL_MS = 5000;

/** --collect-interval, ms */
export const COLLECT_INTERVAL_MS = 1000;

/** --max-attempts */
export const MAX_ATTEMPTS = 1000;

/** --timeout-retries */
export const TIMEOUT_RETRIES = 3;

/** --heartbleed-logs */
export const HEARTBLEED_LOG_LINES = 8;

/** --retry-delay, ms */
export const RETRY_DELAY_MS = 300000;

/** --phish-reserve-ram, GB */
export const PHISH_RESERVE_RAM = 0;

/** --free-neighbour-share, 0 to 1 */
export const FREE_NEIGHBOUR_SHARE = 0.5;

/** --keeper-base */
export const KEEPER_BASE = 0.1;

/** --keeper-step */
export const KEEPER_STEP = 0.05;

/** --keeper-margin */
export const KEEPER_MARGIN = 1.25;

/** --event-log-lines */
export const EVENT_LOG_LINES = 500;

// Limits the solvers in lib/darknet-solvers.js work to.

/**
 * BigMo%od: prime powers whose product, about 1.44e14, exceeds the largest
 * password (13 digits). Each must be at most 32, where the server's reply
 * to a guess n reduces to password % n.
 */
export const MODULO_PROBES = [32, 27, 25, 7, 11, 13, 17, 19, 23, 29, 31];

/** KingOfTheHill: steps toward the main peak before giving up. */
export const HILL_CLIMB_STEPS = 30;

/** Packet sniffer: traffic captures read before giving up. */
export const SNIFF_CAPTURES = 20;
