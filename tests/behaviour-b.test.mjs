// Drives go.js and stockmaster.js `main` under Node with a fake `ns`. Both
// scripts fetch most of their data through helpers.js temp scripts, so the
// fake runs each generated temp script against itself, the way the game does.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { repoDir } from './lib/game-source.mjs';

const script = (name) => import(join(repoDir, name));

const stop = new Error('stop the test loop');

const AsyncFunction = (async () => {}).constructor;

/**
 * Builds a fake `ns` from `api`, adding the file system and the `run` that
 * helpers.js needs to evaluate its temp scripts.
 * @returns {{ns: object, prints: string[]}}
 */
async function fakeNs(scriptName, api) {
    const helpers = await script('helpers.js');
    const files = { 'helpers.js': readFileSync(join(repoDir, 'helpers.js'), 'utf8') };
    const path = (f) => f.replace(/^\//, '');
    const prints = [];
    let pid = 1;
    const ns = {
        args: [],
        ui: { getGameInfo: () => ({ version: '3.0.2', versionNumber: 44 }) },
        getScriptName: () => scriptName,
        flags: (schema) => ({ ...Object.fromEntries(schema), _: [] }),
        print: (message) => prints.push(message),
        printf: () => {},
        tprint: () => {},
        toast: () => {},
        clearLog: () => {},
        disableLog: () => {},
        ps: () => [{ filename: scriptName, pid: 1 }],
        getResetInfo: () => ({ currentNode: 1, lastNodeReset: Date.now() }),
        read: (f) => files[path(f)] ?? '',
        write: (f, data) => {
            files[path(f)] = data;
        },
        // A temp script is `[import { a, b } from 'helpers.js'\n]export async function main(ns) { body }`.
        run: (f, _options, ...args) => {
            const [, imports, body] = files[path(f)].match(
                /^(?:import \{ (.*) \} from 'helpers\.js'\n)?export async function main\(ns\) \{ ([\s\S]*) \}$/,
            );
            const names = imports ? imports.split(', ') : [];
            new AsyncFunction('ns', ...names, body)({ ...ns, args }, ...names.map((n) => helpers[n]));
            return pid++;
        },
        ...api,
    };
    return { ns, prints };
}

/** A 13x13 grid with `value` everywhere, or `fn(x, y)` where given. */
const grid = (value, fn = null) =>
    Array.from({ length: 13 }, (_, x) => Array.from({ length: 13 }, (_, y) => (fn ? fn(x, y) : value)));

test('go starts each new game with that game, not the last one', async (t) => {
    const { main } = await script('go.js');

    // Game one allows every point but (2, 2) and ends on its third turn.
    // Game two allows only (2, 2), so any other move in it was carried over.
    const games = [
        { valid: grid(true, (x, y) => !(x === 2 && y === 2)), opponent: 'Netburners' },
        { valid: grid(false, (x, y) => x === 2 && y === 2) },
    ];
    let game = 0;
    let turn = 0;
    let done = false;
    let resetAt = -1;
    const opponentReads = [];
    const gameTwoMoves = [];
    const endGameTwo = (move) => {
        gameTwoMoves.push(move);
        done = true;
        throw stop;
    };
    const { ns } = await fakeNs('go.js', {
        sleep: async () => {
            if (done) throw stop;
        },
        exit: () => {
            throw new Error('go.js exited');
        },
        go: {
            getBoardState: () => Array(13).fill('.'.repeat(13)),
            getOpponent: () => {
                opponentReads.push(game);
                return games[game].opponent;
            },
            opponentNextTurn: async () => ({ type: 'move', x: null, y: null }),
            resetBoardState: (opponent) => {
                games[1].opponent = opponent;
                game = 1;
                turn = 0;
                resetAt = opponentReads.length;
            },
            makeMove: async (x, y) => {
                turn++;
                if (game === 1 && turn > 2) endGameTwo([x, y]);
                return { type: game === 0 && turn === 3 ? 'gameOver' : 'move', x, y };
            },
            passTurn: async () => {
                if (game === 1) endGameTwo('pass');
                return { type: 'gameOver', x: null, y: null };
            },
            analysis: {
                getControlledEmptyNodes: () => Array(13).fill('?'.repeat(13)),
                getValidMoves: () => games[game].valid,
                getLiberties: () => grid(-1),
                getChains: () => grid(null),
            },
        },
    });

    await main(ns).catch((err) => assert.equal(err, stop));

    assert.equal(game, 1, 'expected the first game to end and a second to start');
    assert.equal(gameTwoMoves.length, 1, 'expected one move past the opening in game two');

    await t.test('it does not reuse the last game moves', () => {
        assert.ok(
            gameTwoMoves[0] === 'pass' || (gameTwoMoves[0][0] === 2 && gameTwoMoves[0][1] === 2),
            `game two played ${JSON.stringify(gameTwoMoves[0])}, which is only valid in game one`,
        );
    });

    await t.test('it reads the new opponent to choose its play style', () => {
        assert.ok(
            opponentReads.slice(resetAt).includes(1),
            'the opponent was not read again after the board was reset',
        );
    });
});

/**
 * Runs stockmaster.js --mock with 4S data and shorting unlocked, against
 * `stocks` ({sym: {maxShares, prob(tick)}}), for `ticks` passes of its loop.
 * @returns {Promise<string[]>} everything the script printed
 */
async function runStockmaster(stocks, ticks) {
    const { main } = await script('stockmaster.js');
    let tick = 1;
    const { ns, prints } = await fakeNs('stockmaster.js', {
        flags: (schema) => ({ ...Object.fromEntries(schema), mock: true, _: [] }),
        sleep: async (ms) => {
            if (ms !== 1000) return;
            if (++tick > ticks) throw stop;
        },
        getPlayer: () => ({ money: 1e12 }),
        getBitNodeMultipliers: () => ({ FourSigmaMarketDataCost: 1, FourSigmaMarketDataApiCost: 1 }),
        singularity: {
            getOwnedSourceFiles: () => [
                { n: 5, lvl: 1 },
                { n: 8, lvl: 2 },
            ],
        },
        stock: {
            hasTixApiAccess: () => true,
            has4SDataTixApi: () => true,
            getSymbols: () => Object.keys(stocks),
            getMaxShares: (sym) => stocks[sym].maxShares,
            // Prices move every tick, which is how the script tells that the market ticked.
            getAskPrice: () => 100.1 + tick / 1000,
            getBidPrice: () => 99.9 + tick / 1000,
            getVolatility: () => 0.01,
            getForecast: (sym) => stocks[sym].prob(tick),
            getPosition: () => {
                throw new Error('mock mode read a real position');
            },
        },
    });

    await main(ns).catch((err) => assert.equal(err, stop));

    return prints;
}

test('stockmaster --mock keeps a short position between passes', async () => {
    const prints = await runStockmaster({ AAA: { maxShares: 1e6, prob: () => 0.3 } }, 2);

    const shorts = prints.filter((p) => p.startsWith('INFO: Shorting'));
    assert.equal(shorts.length, 1, `expected one short, got:\n${shorts.join('\n')}`);
    assert.ok(
        prints.some((p) => p.startsWith('Long 0, Short 1 of 1 stocks')),
        'the second pass did not report the short as held',
    );
});

test('stockmaster explains a skipped purchase without claiming 0 shares held', async () => {
    const prints = await runStockmaster({ BBB: { maxShares: 1000, prob: () => 0.3 } }, 1);

    const notBought = prints.filter((p) => p.includes('BBB was not bought'));
    assert.equal(notBought.length, 1, 'expected the purchase to be skipped and explained');
    assert.doesNotMatch(notBought[0], /We currently have/);
});

test('stockmaster keeps the market cycle threshold at or below 14', async () => {
    // Six stocks invert on every tick after the first: the cycle is detected on
    // tick 2, and tick 3's equally strong agreement resets the clock again.
    const stocks = Object.fromEntries(
        ['A1', 'A2', 'A3', 'A4', 'A5', 'A6'].map((sym) => [
            sym,
            { maxShares: 1000, prob: (tick) => (tick % 2 ? 0.7 : 0.3) },
        ]),
    );
    const prints = await runStockmaster(stocks, 3);

    assert.ok(
        prints.some((p) => p.includes('met (6 >= 6). Changing current market tick from 2 to 0')),
        'expected the cycle to be detected on tick 2',
    );
    assert.ok(
        prints.some((p) => p.includes('met (6 >= 6). Changing current market tick from 1 to 0')),
        'six inversions on tick 3 did not reset the cycle clock',
    );
});
