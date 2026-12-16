// Names and values the game defines, for code that cannot read them from
// ns.enums: the game has no enum for them, the code has no `ns` at hand, or
// another script imports the name. Game data: correct a value only to match
// the game. Data only: no functions, no imports, no `ns`.
// tests/data-modules.test.mjs checks each against the game's source.

/**
 * Darknet access, bought from the TOR router or in Chongqing
 * (src/Programs/Enums.ts). Upstream's daemon.js and Tasks/program-manager.js
 * import it through lib/darknet.js.
 */
export const DARKSCAPE_NAVIGATOR = 'DarkscapeNavigator.exe';

/** What ns.port.read returns for an empty port (src/NetscriptPort.ts). */
export const EMPTY_PORT = 'NULL PORT DATA';

/** A backdoor here destroys the bitnode (src/Server/data/SpecialServers.ts). */
export const WORLD_DAEMON = 'w0r1d_d43m0n';

/** The share of the hack time a backdoor takes (src/Terminal/commands/backdoor.ts). */
export const BACKDOOR_TIME_SHARE = 0.25;

/** What a script's name ends in (src/Paths/ScriptFilePath.ts). */
export const SCRIPT_EXTENSIONS = ['.js', '.jsx', '.ts', '.tsx', '.script'];

/** What a darknet cache file's name ends in (src/Paths/CacheFilePath.ts). */
export const CACHE_EXTENSION = '.cache';
