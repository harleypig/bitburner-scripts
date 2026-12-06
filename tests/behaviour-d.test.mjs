// Drives helpers.js, the contract runner and stanek.js.create.js under Node
// with a fake `ns`, for the issue #12 fixes that need no running game.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';

import { repoDir } from './lib/game-source.mjs';

const script = (name) => import(join(repoDir, name));

test('getConfiguration names an unrecognised config-file key', async () => {
    const { getConfiguration } = await script('helpers.js');
    const printed = [];
    const ns = {
        getScriptName: () => 'some-script.js',
        read: (f) => (f === 'some-script.js.config.txt' ? '{ "bogus-key": 1 }' : ''),
        print: (m) => printed.push(m),
        tprint: () => {},
        toast: () => {},
    };

    const result = getConfiguration(ns, [['real-key', 0]]);

    assert.equal(result, null);
    assert.match(printed.join('\n'), /Unrecognized key "bogus-key"/);
});

/** Runs the contract runner over `contracts` and returns what it printed, toasted and tailed. */
async function runSolver(contracts, attempt) {
    const { main } = await script('Tasks/contractor.js.solver.js');
    const out = { tprinted: [], toasts: [], tails: 0 };
    const ns = {
        args: [JSON.stringify(contracts)],
        pid: 1,
        read: () => '',
        write: () => {},
        print: () => {},
        tprint: (m) => out.tprinted.push(m),
        toast: (...a) => out.toasts.push(a),
        sleep: async () => {},
        codingcontract: { attempt },
        ui: {
            openTail: () => {
                out.tails++;
            },
            windowSize: () => [1000, 1000],
            resizeTail: () => {},
            moveTail: () => {},
        },
    };

    await main(ns);

    return out;
}

const primeContract = (name) => ({
    contract: name,
    hostname: 'n00dles',
    type: 'Find Largest Prime Factor',
    dataJson: '15',
});

test('contract runner reports a real error and suppresses a missing contract', async () => {
    const { tprinted } = await runSolver([primeContract('broken.cct'), primeContract('gone.cct')], (_answer, name) => {
        if (name === 'broken.cct') throw new Error('solver answer was the wrong shape');
        throw new Error("Cannot find contract 'gone.cct' on server 'n00dles'");
    });

    const all = tprinted.join('\n');
    assert.match(all, /wrong shape/);
    assert.doesNotMatch(all, /Cannot find contract/);
});

test('contract runner counts wrong answers and missing solvers as failures', async () => {
    // More than 20 contracts switches the runner to its quiet mode, which ends with the summary.
    const contracts = Array.from({ length: 21 }, (_, i) =>
        i === 0 ? { ...primeContract('x.cct'), type: 'No Such Contract Type' } : primeContract(`c${i}.cct`),
    );

    const { tprinted, tails } = await runSolver(contracts, () => '');

    assert.match(tprinted.at(-1), /0 succeeded, and 21 failed/);
    assert.equal(tails, 1);
});

test('stanek.js.create.js stops with a message when no layout fits the grid', async () => {
    const { main } = await script('stanek.js.create.js');
    const tprinted = [];
    const ns = {
        args: ['--clear', '--force-height', 2, '--force-width', 2],
        getScriptName: () => 'stanek.js.create.js',
        read: () => '',
        flags: (schema) => ({ ...Object.fromEntries(schema), clear: true, 'force-height': 2, 'force-width': 2, _: [] }),
        print: () => {},
        tprint: (m) => tprinted.push(m),
        toast: () => {},
    };

    await main(ns);

    assert.match(tprinted.join('\n'), /None of the saved layouts fits/);
});
