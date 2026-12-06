// Loads the game's own coding-contract definitions (generators and answer
// checkers) from its TypeScript source, so solver tests are judged by the
// game's code rather than by a copy of it.

import { join } from 'node:path';
import { build } from 'esbuild';

import { gameSourceDir } from './game-source.mjs';

// The contract code reports internal errors through a UI dialog module that
// drags in React and the whole player state. Rethrowing keeps such an error
// visible as a test failure without loading any of that.
const stubUiAlert = {
    name: 'stub-ui-alert',
    setup(bundler) {
        bundler.onResolve({ filter: /\/exceptionAlert$/ }, () => ({ path: 'exceptionAlert', namespace: 'stub' }));

        bundler.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
            contents: 'export function exceptionAlert(error) { throw error; }',
        }));
    },
};

/**
 * The definitions are loaded without the game's CodingContract class around
 * them: that class reaches into the game's file-path code and its third-party
 * dependencies, which would have to be installed to bundle it.
 * @returns {Promise<{
 *   CodingContractTypes: Record<string, {
 *     generate(): unknown,
 *     getData?(state: unknown): unknown,
 *     convertAnswer(answer: string): unknown,
 *     validateAnswer(answer: unknown): boolean,
 *     solver(state: unknown, answer: unknown): boolean,
 *   }>,
 *   CodingContractName: Record<string, string>,
 * }>}
 */
export async function loadGameContracts() {
    const gameDir = gameSourceDir();

    const result = await build({
        stdin: {
            contents: [
                'export { CodingContractTypes } from "./src/CodingContract/ContractTypes";',
                'export { CodingContractName } from "./src/CodingContract/Enums";',
            ].join('\n'),
            resolveDir: gameDir,
            loader: 'ts',
        },
        // The game's tsconfig supplies its "@enums"-style import aliases.
        tsconfig: join(gameDir, 'tsconfig.json'),
        bundle: true,
        format: 'esm',
        platform: 'node',
        write: false,
        plugins: [stubUiAlert],
        logLevel: 'silent',
    });

    const bundle = Buffer.from(result.outputFiles[0].contents).toString('base64');

    return import(`data:text/javascript;base64,${bundle}`);
}
