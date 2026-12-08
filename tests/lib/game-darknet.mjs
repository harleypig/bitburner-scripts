// Loads the game's own darknet password code (server generators, the
// password checker and the attempt logger) from its TypeScript source, so
// solver tests are judged by the game's code rather than by a copy of it.
import { join } from 'node:path';
import { build } from 'esbuild';

import { gameSourceDir } from './game-source.mjs';

// The password code sits beside the game's server objects, player state and
// UI. Each module below is replaced by the little the password code takes
// from it; the server is a plain object the test builds, and its logs are
// kept per hostname as the game's DarknetState keeps them.
const stubs = {
    exceptionAlert: 'export function exceptionAlert(error) { throw error; }',
    DarknetServerOptions:
        'export const DnetServerBuilder = (o) => o; export const isPasswordResponse = (v) => typeof v === "object";' +
        ' export const generateDarknetServerName = () => "some-server";',
    effects:
        'export const hasFullDarknetAccess = () => true;' +
        ' export const handleFailedAuth = () => {}; export const handleSuccessfulAuth = () => {};',
    labyrinth:
        'export const isLabyrinthServer = () => false; export const isLocationStatus = () => false;' +
        ' export const handleLabyrinthPassword = () => { throw new Error("not a labyrinth"); };',
    DarknetState:
        'const states = new Map(); export const DarknetState = {};' +
        ' export const getServerState = (host) => { if (!states.has(host)) states.set(host,' +
        ' { serverLogs: [], authenticatedPIDs: [] }); return states.get(host); };',
    darknetServerUtils:
        'export const getDarknetServer = () => null;' +
        ' export const getDarknetServerOrThrow = () => { throw new Error("no server"); };',
    darknetNetworkUtils: 'export const getAllMovableDarknetServers = () => [];',
    BitNodeUtils: 'export const canAccessBitNodeFeature = () => true;',
    Directory: 'export const oneInvalidCharacter = "[ ]";',
    SpecialServers: 'export const SpecialServers = { DarkWeb: "darkweb" };',
    player: 'export const Player = {};',
};

const stubbed = new RegExp(`(?:^|/)(${Object.keys(stubs).join('|')})$`);

const stubPlugin = {
    name: 'stub-darknet-surroundings',
    setup(bundler) {
        bundler.onResolve({ filter: stubbed }, (args) => ({ path: args.path.match(stubbed)[1], namespace: 'stub' }));
        bundler.onResolve({ filter: /^@player$/ }, () => ({ path: 'player', namespace: 'stub' }));
        bundler.onLoad({ filter: /.*/, namespace: 'stub' }, (args) => ({ contents: stubs[args.path] }));
    },
};

/** @returns {Promise<Record<string, any>>} the game modules' exports */
export async function loadGameDarknet() {
    const gameDir = gameSourceDir();

    const result = await build({
        stdin: {
            contents: [
                'export { checkPassword } from "./src/DarkNet/effects/authentication";',
                'export { logPasswordAttempt, getServerLogs } from "./src/DarkNet/models/packetSniffing";',
                'export { getServerState } from "./src/DarkNet/models/DarknetState";',
                'export * from "./src/DarkNet/controllers/ServerGenerator";',
                'export * as dictionaries from "./src/DarkNet/models/dictionaryData";',
                'export { ModelIds, ResponseCodeEnum } from "./src/DarkNet/Enums";',
            ].join('\n'),
            resolveDir: gameDir,
            loader: 'ts',
        },
        tsconfig: join(gameDir, 'tsconfig.json'),
        bundle: true,
        format: 'esm',
        platform: 'node',
        write: false,
        plugins: [stubPlugin],
        logLevel: 'silent',
    });

    const bundle = Buffer.from(result.outputFiles[0].contents).toString('base64');

    return import(`data:text/javascript;base64,${bundle}`);
}
