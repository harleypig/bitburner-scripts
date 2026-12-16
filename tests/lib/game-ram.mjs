// Loads the game's own static RAM calculator (src/Script/RamCalculations.ts
// and its cost table) from its TypeScript source, so a script's RAM is
// measured the way the game measures it rather than estimated.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';

import { gameSourceDir, repoDir } from './game-source.mjs';

// The calculator parses .js with acorn only. Babel and SWC are for JSX and
// TypeScript, and lodash is one regex escape in the path code. The player
// is read only for Singularity costs (SF4Cost in RamCostGenerator.ts): this
// one is in BitNode 1 with no SF4, so every Singularity function costs 16
// times its base, as with SF4.1. A player with SF4.2 pays 4 times, and with
// SF4.3 or in BitNode 4 once, so a Singularity script measures high for them.
const stubs = {
    '@babel/standalone': 'export const packages = {};',
    '@swc/wasm-web': 'export const transformSync = () => { throw new Error("no swc"); };',
    lodash: 'export const escapeRegExp = (s) => s.replace(/[.*+?^{}$()|[\\]\\\\]/g, "\\\\$&");',
    player: 'export const Player = { bitNodeN: 1, activeSourceFileLvl: () => 0 };',
};

const stubPlugin = {
    name: 'stub-ram-surroundings',
    setup(bundler) {
        bundler.onResolve({ filter: /^(@babel\/standalone|@swc\/wasm-web|lodash)$/ }, (args) => ({
            path: args.path,
            namespace: 'stub',
        }));
        bundler.onResolve({ filter: /^@player$/ }, () => ({ path: 'player', namespace: 'stub' }));
        bundler.onLoad({ filter: /.*/, namespace: 'stub' }, (args) => ({ contents: stubs[args.path] }));
    },
};

let calculator;

async function loadCalculator() {
    const gameDir = gameSourceDir();

    const result = await build({
        stdin: {
            contents: 'export { calculateRamUsage } from "./src/Script/RamCalculations";',
            resolveDir: gameDir,
            loader: 'ts',
        },
        tsconfig: join(gameDir, 'tsconfig.json'),
        bundle: true,
        format: 'esm',
        platform: 'node',
        write: false,
        plugins: [stubPlugin],
        // acorn and acorn-walk come from tests/node_modules, at the versions
        // the game's package-lock.json pins.
        nodePaths: [join(repoDir, 'tests', 'node_modules')],
        logLevel: 'silent',
    });

    const bundle = Buffer.from(result.outputFiles[0].contents).toString('base64');

    return import(`data:text/javascript;base64,${bundle}`);
}

/**
 * The static RAM, in GB, the game charges for one thread of a script in this
 * repository, imports included.
 * @param {string} script path from the repository root, such as 'bin/darknet-crawler.js'
 * @returns {Promise<{ cost: number, entries: { type: string, name: string, cost: number }[] }>}
 */
export async function scriptRam(script) {
    calculator ??= await loadCalculator();

    // The calculator reads imports from the other scripts "on the server";
    // it asks only for the paths it reaches, so a lazy map serves them.
    const otherScripts = {
        get(filename) {
            try {
                return { filename, server: 'home', code: readFileSync(join(repoDir, filename), 'utf8') };
            } catch {
                return undefined;
            }
        },
    };

    const code = readFileSync(join(repoDir, script), 'utf8');
    const result = calculator.calculateRamUsage(code, script, 'home', otherScripts);

    if (result.errorCode !== undefined) throw new Error(`${script}: ${result.errorMessage}`);

    // Rounded as src/Script/Script.ts rounds the RAM a script is charged.
    return { ...result, cost: Math.round(result.cost * 100) / 100 };
}
