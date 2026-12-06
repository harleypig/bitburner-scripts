// Every coding-contract solver in the scripts must produce answers the game
// accepts, for contracts the game itself generates.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { jsonReplacer, jsonReviver } from '../helpers.js';
import { codingContractTypesMetadata } from '../Tasks/contractor.js.solver.js';
import { loadGameContracts } from './lib/game-contracts.mjs';
import { GAME_TAG } from './lib/game-source.mjs';

// Contracts are generated at random, so each type is tried many times to
// reach its edge cases. A failure prints the contract's data to reproduce it.
const ROUNDS = 50;

const { CodingContractTypes, CodingContractName } = await loadGameContracts();

const gameTypes = Object.values(CodingContractName);

/** The same lookup and data handling as findAnswer in the solver script. */
function solve(type, dataJson) {
    const entry = codingContractTypesMetadata.find((metadata) => metadata.name === type);

    return entry ? entry.solver(JSON.parse(dataJson, jsonReviver)) : null;
}

/**
 * Judge an answer the way the game does on ns.codingcontract.attempt: a
 * string answer is converted first, the format is validated, then the
 * contract's own checker decides. Mirrors CodingContract.isSolution.
 */
function gameAccepts(type, state, answer) {
    const definition = CodingContractTypes[type];

    if (typeof answer === 'string') answer = definition.convertAnswer(answer);

    return definition.validateAnswer(answer) && definition.solver(state, answer);
}

test(`the game source defines the contract types of Bitburner ${GAME_TAG}`, () => {
    assert.ok(gameTypes.length >= 30, `expected at least 30 contract types, found ${gameTypes.length}`);

    for (const type of gameTypes) assert.equal(typeof CodingContractTypes[type]?.generate, 'function', type);
});

test('every contract type in the game has a solver', () => {
    const ours = codingContractTypesMetadata.map((metadata) => metadata.name);

    assert.deepEqual(
        gameTypes.filter((type) => !ours.includes(type)),
        [],
        'game contract types with no solver',
    );
    assert.deepEqual(
        ours.filter((type) => !gameTypes.includes(type)),
        [],
        'solvers for types the game does not have',
    );
});

test('the game rejects a wrong answer', () => {
    const type = CodingContractName.FindLargestPrimeFactor;

    assert.equal(gameAccepts(type, 15, 5), true);
    assert.equal(gameAccepts(type, 15, 3), false);
    assert.equal(gameAccepts(type, 15, 'five'), false);
});

for (const type of gameTypes) {
    test(`solver: ${type}`, () => {
        const definition = CodingContractTypes[type];

        for (let round = 0; round < ROUNDS; round++) {
            const state = definition.generate();
            const data = definition.getData ? definition.getData(state) : state;

            // The scripts read contract data in one temp script and solve it
            // in another, passing it between them as JSON.
            const dataJson = JSON.stringify(data, jsonReplacer);
            const answer = solve(type, dataJson);

            assert.ok(
                gameAccepts(type, state, answer),
                `the game rejected the answer ${JSON.stringify(answer, jsonReplacer)} for data ${dataJson}`,
            );
        }
    });
}
