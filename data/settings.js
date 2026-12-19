// Our scripts' own values, the darknet scripts' aside (data/darknet.js): file
// names, versions, the defaults of their arguments and the limits they work
// to. Change a default here, or override it with the argument it names.
// Data only: no functions, no imports, no `ns`.

// The network snapshot (lib/snapshot.js).

/** Under Temp/, so cleanup.js can delete it; readers treat that as missing. */
export const SNAPSHOT_FILE = 'Temp/network-snapshot.txt';

/** Any non-empty content asks minder.js to refresh the snapshot. */
export const REFRESH_REQUEST_FILE = 'Temp/network-refresh-request.txt';

/** Bumped when the record shape changes; another version reads as missing. */
export const SNAPSHOT_VERSION = 2;

// minder.js

/** What minder.js runs to write the snapshot. */
export const REFRESHER_SCRIPT = 'bin/refresh-network.js';

export const AUTO_BACKDOOR_SCRIPT = 'workers/auto-backdoor.js';

/** --interval, ms */
export const MINDER_INTERVAL_MS = 10000;

/** --darknet: launch the darknet crawler once it can reach the darknet. */
export const MINDER_LAUNCHES_DARKNET = true;

/** Least time between two launches of auto-backdoor.js. */
export const BACKDOOR_RETRY_MS = 30000;

/** Least time between two launches of the darknet crawler, should it exit. */
export const DARKNET_RETRY_MS = 30000;

/** How often minder.js checks whether the refresher has finished. */
export const REFRESH_POLL_MS = 100;

/**
 * --netmap: open the network map once per run, and keep its snapshot current
 * until every server is rooted and backdoored.
 */
export const MINDER_SHOWS_NETMAP = true;

/** The network map minder.js opens under --netmap. */
export const NETMAP_SCRIPT = 'bin/netmap.js';

/**
 * Under --netmap, the least time from one refresh's end to the next, until a
 * refresh finds every server rooted and backdoored.
 */
export const NETMAP_REFRESH_MS = 3000;

/** Least time between two tries to open the network map, until one opens it. */
export const NETMAP_RETRY_MS = 30000;

/**
 * GB of RAM home must have before minder.js opens the network map: minder.js,
 * the map and the refresher together, so the map never keeps the refresher
 * out. script-ram.test.mjs fails when it is not their measured sum.
 */
export const NETMAP_HOME_RAM = 10.6;

// What a script listed here does when it starts while another copy of it
// runs on the same server, with any arguments. When the running copy is an
// older version, or its version was never recorded, the new copy replaces
// it. When it is a newer version, the new copy exits: going back a version
// means killing every script and starting again. When it is the same
// version, `policy` decides: 'reject' exits, 'replace' kills the running
// copy and carries on. lib/instances.js applies it; each script listed
// calls it at the top of its main.
//
// Bump a script's `version` whenever it, or any lib/ file it imports,
// changes: a running script keeps the code it started with, so without the
// bump a 'reject' script keeps the old code running. instances.test.mjs
// fails when one of those files changes and the version does not.

/** @type {Record<string, { policy: 'reject' | 'replace', version: number }>} */
export const INSTANCE_POLICY = {
    // Running it again is how its options are changed.
    'minder.js': { policy: 'replace', version: 3 },
    // One window is enough: run by hand beside an open map, it leaves that
    // one open and exits. Closing its window stops it.
    'bin/netmap.js': { policy: 'reject', version: 2 },
    // A second walk at the same time writes the same snapshot twice. It
    // passes no ns.kill (RAM: it must fit beside minder.js on an 8 GB home),
    // so it exits even beside an older copy; it runs for moments.
    'bin/refresh-network.js': { policy: 'reject', version: 2 },
    // It types into the Terminal; a second copy would type over the first.
    'workers/auto-backdoor.js': { policy: 'reject', version: 2 },
    // Not here: bin/darknet-crawler.js keeps a copy on home of its own
    // version or newer and replaces an older one, by CRAWLER_VERSION; its
    // rule is at the top of its main.
};

/** Under Temp/: each listed script's version, as its running copy wrote it. */
export const INSTANCE_VERSIONS_FILE = 'Temp/script-versions.txt';

// workers/auto-backdoor.js

/** How often it checks whether the Terminal is free again. */
export const BACKDOOR_POLL_MS = 250;

/** Added to the backdoor's own time to cover the connects before it. */
export const BACKDOOR_MARGIN_MS = 5000;

// bin/netmap.js

/** --interval, ms */
export const NETMAP_INTERVAL_MS = 2000;

/** The tail window's size, and its gap from the screen's right and top. */
export const NETMAP_WIDTH = 640;
export const NETMAP_HEIGHT = 520;
export const NETMAP_RIGHT_GAP = 20;
export const NETMAP_TOP = 40;

export const ROOTED_COLOUR = '#6f3';
export const UNROOTED_COLOUR = '#080';
export const BACKDOOR_COLOUR = '#0ff';
export const LOCKED_BACKDOOR_COLOUR = '#666';
export const LEVEL_COLOUR = 'red';

// tools/delete-scripts.js

/**
 * Scripts it never deletes: git-pull.js, so the scripts can be downloaded
 * again. It also keeps itself, whatever its name.
 */
export const KEPT_SCRIPTS = ['git-pull.js'];

/**
 * Folders whose scripts it never deletes: Temp/ holds the files and
 * temporary scripts that running scripts write and use.
 */
export const KEPT_FOLDERS = ['Temp/'];
