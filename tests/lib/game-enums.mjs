// The game's own enums that scripts read through ns.enums, loaded from its
// source at the targeted version, so the fakes and the data-module test use
// the game's values rather than a copy of them.
import { build } from 'esbuild';

import { gameSourceDir } from './game-source.mjs';

/** Bundles one game source file and returns its exports. */
async function loadGameModule(path) {
    const result = await build({
        entryPoints: [`${gameSourceDir()}/${path}`],
        bundle: true,
        format: 'esm',
        platform: 'node',
        write: false,
        logLevel: 'silent',
    });
    const bundle = Buffer.from(result.outputFiles[0].contents).toString('base64');

    return import(`data:text/javascript;base64,${bundle}`);
}

/** ns.enums.ProgramName at runtime: the game's CompletedProgramName. */
export const ProgramName = (await loadGameModule('src/Programs/Enums.ts')).CompletedProgramName;

/** ns.enums.DarknetResponseCode at runtime (src/NetscriptFunctions.ts). */
export const DarknetResponseCode = (await loadGameModule('src/DarkNet/Enums.ts')).ResponseCodeEnum;
