// Every darknet password solver must crack servers the game itself
// generates, judged by the game's own password checker, reading its
// feedback from log lines the game's own logger wrote.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';

import { loadGameDarknet } from './lib/game-darknet.mjs';
import { repoDir } from './lib/game-source.mjs';

const solverLib = await import(join(repoDir, 'lib', 'darknet-solvers.js'));
const { feedbackFor, solvers } = solverLib;

const game = await loadGameDarknet();

// Generators are random, so each model is tried across difficulties.
const DIFFICULTIES = [0, 1, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 24, 30, 40, 50];
const ROUNDS = 3;

/**
 * As the crawler's --heartbleed-logs default; noise and other attempts share
 * the log.
 */
const LOG_LINES = 8;

/** The crawler's --max-attempts default: no solver may need more. */
const MAX_ATTEMPTS = 1000;

const LABYRINTH = game.ModelIds.labyrinth;

/** The game's generator for each model, found by calling every get*Config. */
const generators = new Map();

for (const [name, value] of Object.entries(game)) {
    if (!/^get\w+Config$/.test(name) || typeof value !== 'function') continue;

    try {
        generators.set(value(1).modelId, value);
    } catch {
        // getDictionaryAttackConfig needs a dictionary; it backs the others.
    }
}

let hostCount = 0;

/**
 * Runs one solver against one generated server.
 * @returns {Promise<{ found: string | null, password: string, attempts: number, server: object }>}
 */
async function crack(modelId, difficulty) {
    const config = generators.get(modelId)(difficulty);
    // Traffic every second puts the game's own noise into the logs.
    const server = {
        hostname: `dnet-${hostCount++}`,
        difficulty,
        logTrafficInterval: 1,
        serversOnNetwork: [],
        ...config,
    };
    let attempts = 0;

    const ctx = {
        hostname: server.hostname,
        details: {
            modelId,
            passwordHint: server.staticPasswordHint,
            data: server.passwordHintData ?? '',
            passwordLength: server.password.length,
            passwordFormat: game.getPasswordType(server.password),
            difficulty,
        },
        tryPassword: async (guess, wantFeedback = false) => {
            attempts++;
            assert.ok(attempts <= MAX_ATTEMPTS, `more than ${MAX_ATTEMPTS} attempts`);

            const response = game.checkPassword(server, guess, 1, 50);

            game.logPasswordAttempt(server, response, 1);

            if (response.code === game.ResponseCodeEnum.Success) return { success: true, feedback: null };

            if (!wantFeedback) return { success: false, feedback: null };

            // As heartbleed with peek returns them
            // (NetscriptFunctions/Darknet.ts).
            const logs = game
                .getServerLogs(server, LOG_LINES, true)
                .map((log) => (typeof log.message === 'string' ? log.message : JSON.stringify(log.message)));

            return { success: false, feedback: feedbackFor(logs, guess) };
        },
    };

    const found = await solvers[modelId](ctx);

    return { found, password: server.password, attempts, server };
}

test('the game source defines the darknet models, and each has a generator', () => {
    const models = Object.values(game.ModelIds);

    assert.ok(models.length >= 20, `expected at least 20 models, found ${models.length}`);

    assert.deepEqual(
        models.filter((model) => model !== LABYRINTH && !generators.has(model)),
        [],
    );
});

test('every model in the game has a solver, except the Labyrinth, and no solver names a missing model', () => {
    const models = Object.values(game.ModelIds);

    assert.deepEqual(
        models.filter((model) => model !== LABYRINTH && !(model in solvers)),
        [],
        'models with no solver',
    );
    assert.deepEqual(
        Object.keys(solvers).filter((model) => !models.includes(model)),
        [],
        'solvers for models the game does not have',
    );
    assert.equal(LABYRINTH in solvers, false, 'the Labyrinth is a maze, not a password');
});

test("the copied dictionaries and prime lists match the game's", () => {
    const { dictionaries } = game;

    assert.deepEqual(solverLib.DEFAULT_PASSWORDS, [...dictionaries.defaultSettingsDictionary]);
    assert.deepEqual(solverLib.DOG_NAMES, [...dictionaries.dogNameDictionary]);
    assert.deepEqual(solverLib.EU_COUNTRIES, [...dictionaries.EUCountries]);
    assert.deepEqual(solverLib.COMMON_PASSWORDS, [...dictionaries.commonPasswordDictionary]);
    assert.deepEqual(solverLib.SMALL_PRIMES, game.smallPrimes);
    assert.deepEqual(solverLib.LARGE_PRIMES, game.largePrimes);
    assert.equal(solverLib.DIGITS, dictionaries.numbers);
    assert.equal(solverLib.LETTERS, dictionaries.letters);
});

test('the game rejects a wrong password and the solver harness sees it', async () => {
    const server = { hostname: 'check', difficulty: 1, logTrafficInterval: -1, ...game.getEchoVulnConfig(1) };
    const response = game.checkPassword(server, `${server.password}0`, 1);

    assert.equal(response.code, game.ResponseCodeEnum.AuthFailure);
    assert.equal(game.checkPassword(server, server.password, 1).code, game.ResponseCodeEnum.Success);
});

test('feedbackFor picks the line for the guess out of noise and other attempts', () => {
    const logs = [
        'Connection established...',
        JSON.stringify({ code: 401, message: 'nope', data: 'other', passwordAttempted: 'abc' }),
        JSON.stringify({ code: 401, message: 'Hint: 2 symbols', data: '2,1', passwordAttempted: '123' }),
        JSON.stringify({ code: 401, message: 'older', data: '0,0', passwordAttempted: '123' }),
    ];

    assert.deepEqual(feedbackFor(logs, '123'), { message: 'Hint: 2 symbols', data: '2,1' });
    assert.deepEqual(feedbackFor(logs, '999'), null);
    assert.deepEqual(feedbackFor([JSON.stringify({ message: 'm', passwordAttempted: '' })], ''), {
        message: 'm',
        data: '',
    });
});

for (const modelId of Object.values(game.ModelIds)) {
    if (modelId === LABYRINTH) continue;

    test(`solver: ${modelId}`, async () => {
        for (const difficulty of DIFFICULTIES) {
            for (let round = 0; round < ROUNDS; round++) {
                const { found, password, server } = await crack(modelId, difficulty);

                assert.notEqual(
                    found,
                    null,
                    `no password found at difficulty ${difficulty}: ${JSON.stringify({ ...server, password })}`,
                );
                assert.equal(
                    game.checkPassword(server, found, 1).code,
                    game.ResponseCodeEnum.Success,
                    `wrong password ${JSON.stringify(found)} for ${JSON.stringify(server)}`,
                );
            }
        }
    });
}
