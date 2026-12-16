// The suggested Terminal aliases, one per line: its name, the command it
// stands for, and what it is for. This list is the only place an alias is
// written down; tools/set-aliases.js types an `alias` command for each.
// minder.js and every script in bin/ and tools/ has a line, and
// tests/aliases.test.mjs fails when a line and the scripts disagree.
//
// Normal aliases, not global ones (`alias -g`). The game replaces a normal
// alias only as the first word of a command and keeps the words after it,
// so `netmap --interval 5000` runs `run /bin/netmap.js --interval 5000`. A
// global one is replaced wherever its word appears, so `kill netmap` would
// become `kill run /bin/netmap.js` (src/Alias.ts, applyAliases).
//
// Each command is `run` with a path from the root. `./minder.js` and
// `run bin/netmap.js` are read from the Terminal's current directory, so
// they fail after a `cd`. Like any `run`, it starts the script on the server
// the Terminal is connected to, which has to be home.
//
// A name is letters, digits and `_|!%,@-` (src/Alias.ts, aliasRegex). A
// command holds no `"`: the tool puts it between double quotes.

/** @type {[string, string, string][]} */
export const ALIASES = [
    ['minder', 'run /minder.js', 'Start everything: roots servers and keeps the other scripts running'],
    ['netmap', 'run /bin/netmap.js', 'Show the network tree in a window; click a name to connect to it'],
    ['refresh-network', 'run /bin/refresh-network.js', 'Rescan the network and rewrite the snapshot'],
    ['darknet-crawler', 'run /bin/darknet-crawler.js', 'Map, crack and loot the darknet; minder.js starts it'],
    ['delete-scripts', 'run /tools/delete-scripts.js', 'Delete every script on home outside Temp/, after asking'],
    ['set-aliases', 'run /tools/set-aliases.js', 'Set every alias in this list in the Terminal'],
];
