// The suggested Terminal aliases, one per line: its name, the command it
// stands for, and what it is for. This list is the only place an alias is
// written down; tools/set-aliases.js sets each through `ns.ui.alias`.
// minder.js and every script in bin/ and tools/ has a line, and
// tests/aliases.test.mjs fails when a line and the scripts disagree.
//
// Normal aliases, not global ones (`alias -g`). The game replaces a normal
// alias only as the first word of a command and keeps the words after it,
// so `netmap --interval 5000` runs
// `home; run /bin/netmap.js --interval 5000`. A global one is replaced
// wherever its word appears, so `kill netmap` would become
// `kill home; run /bin/netmap.js` (src/Alias.ts, applyAliases).
//
// Each command is `home; run` with a path from the root. `run` starts the
// script on the server the Terminal is connected to, and our scripts are on
// home, so going home first makes an alias work from any server; it also
// leaves the Terminal on home. The game splits a line on `;` again after
// replacing aliases, so the words typed after the alias go to `run`
// (src/Terminal/Parser.ts, parseCommands). The path is from the root, so
// the command never depends on the Terminal's current directory.
//
// A name is letters, digits and `_|!%,@-` (src/Alias.ts, aliasRegex);
// `ns.ui.alias` throws on any other.

/** @type {[string, string, string][]} */
export const ALIASES = [
    ['minder', 'home; run /minder.js', 'Start everything: roots servers and keeps the other scripts running'],
    ['netmap', 'home; run /bin/netmap.js', 'Show the network tree in a window; click a name to connect to it'],
    ['refresh-network', 'home; run /bin/refresh-network.js', 'Rescan the network and rewrite the snapshot'],
    ['darknet-crawler', 'home; run /bin/darknet-crawler.js', 'Map, crack and loot the darknet; minder.js starts it'],
    ['delete-scripts', 'home; run /tools/delete-scripts.js', 'Delete every script on home outside Temp/, after asking'],
    ['set-aliases', 'home; run /tools/set-aliases.js', 'Set every alias in this list in the Terminal'],
];
