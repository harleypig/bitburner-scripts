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
export const SNAPSHOT_VERSION = 1;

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
