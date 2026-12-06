// The file system and `run` a fake `ns` needs so that helpers.js's
// getNsDataThroughFile works under Node: helpers.js writes a temp script,
// runs it, and reads back the file the script wrote.
import { join } from 'node:path';

import { repoDir } from './game-source.mjs';

const helpers = await import(join(repoDir, 'helpers.js'));

const AsyncFunction = (async () => {}).constructor;

/**
 * Returns `read`, `write` and `run` for a fake `ns`, over an in-memory file
 * system seeded with `files`. `run` evaluates a temp script helpers.js wrote
 * against `scriptNs()` with the run's own args, resolving the script's
 * helpers.js imports from the real module; a run of any file not written is
 * recorded in `runs` as `[file, ...args]`.
 *
 * `jsonReplacer` is always in scope: the temp script uses it, and helpers.js
 * only imports it when it can read its own source, which a fake whose
 * `files` lack helpers.js cannot.
 */
export function tempScriptRunner(scriptNs, files = {}) {
    const runs = [];
    const path = (f) => f.replace(/^\//, '');
    let pid = 0;
    return {
        runs,
        read: (f) => files[path(f)] ?? '',
        write: (f, data) => {
            files[path(f)] = data;
        },
        // A temp script is `[import { a, b } from 'helpers.js'\n]export async function main(ns) { body }`.
        run: (f, _options, ...args) => {
            const source = files[path(f)];
            if (source === undefined) {
                runs.push([f, ...args]);
                return ++pid;
            }
            const [, imports, body] = source.match(
                /^(?:import \{ (.*) \} from 'helpers\.js'\n)?export async function main\(ns\) \{ ([\s\S]*) \}$/,
            );
            const names = imports ? imports.split(', ') : [];
            if (!names.includes('jsonReplacer')) names.push('jsonReplacer');
            new AsyncFunction('ns', ...names, body)({ ...scriptNs(), args }, ...names.map((n) => helpers[n]));
            return ++pid;
        },
    };
}
