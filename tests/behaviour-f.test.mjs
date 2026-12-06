// Drives Tasks/contractor.js and crime.js under Node with a fake `ns`, for
// the issue #14 script fixes that need no running game.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { repoDir } from './lib/game-source.mjs';
import { tempScriptRunner } from './lib/temp-script-runner.mjs';

const script = (name) => import(join(repoDir, name));

/**
 * A fake `ns` carrying the game functions in `game`. Its `run` executes the temp
 * scripts helpers.js writes for getNsDataThroughFile; any other script it is
 * asked to run is recorded in `runs`.
 */
function fakeNs(game, args = []) {
    const files = { 'helpers.js': readFileSync(join(repoDir, 'helpers.js'), 'utf8') };
    const { runs, read, write, run } = tempScriptRunner(() => ns, files);
    const ns = {
        ...game,
        args,
        pid: 1,
        getScriptName: () => 'test-script.js',
        print: () => {},
        tprint: () => {},
        toast: () => {},
        disableLog: () => {},
        sleep: async () => {},
        read,
        write,
        ui: {
            getGameInfo: () => ({ version: '3.0.2', versionNumber: 44 }),
            openTail: () => {},
            windowSize: () => [1600, 900],
            resizeTail: () => {},
            moveTail: () => {},
        },
        ps: () => [],
        run,
    };
    return { ns, runs };
}

test('contractor keeps apart two contracts with the same filename on different servers', async () => {
    const { main } = await script('Tasks/contractor.js');
    const network = { home: ['n00dles', 'foodnstuff'], n00dles: ['home'], foodnstuff: ['home'] };
    const contracts = {
        n00dles: { type: 'Find Largest Prime Factor', data: 15 },
        foodnstuff: { type: 'Total Ways to Sum', data: 5 },
    };
    const game = {
        scan: (host) => network[host],
        ls: (host) => (contracts[host] ? ['contract-1.cct'] : []),
        codingcontract: {
            getContractType: (_file, host) => contracts[host].type,
            getData: (_file, host) => contracts[host].data,
        },
    };
    const { ns, runs } = fakeNs(game);

    await main(ns);

    assert.equal(runs.length, 1);
    const handedOver = JSON.parse(runs[0].at(-1));
    assert.deepEqual(
        handedOver.map((c) => [c.hostname, c.type, c.dataJson]).sort(),
        Object.entries(contracts)
            .map(([host, c]) => [host, c.type, JSON.stringify(c.data)])
            .sort(),
    );
});

test('crime.js with a crime does not say it is committing one on a cycle where it commits nothing', async () => {
    const { main } = await script('crime.js');
    const commits = [];
    const prints = [];
    const stop = new Error('stop the test loop');
    let work = null;
    let crimeSleeps = 0;
    const game = {
        heart: { break: () => -100 },
        singularity: {
            isBusy: () => work !== null,
            getCurrentWork: () => work,
            commitCrime: (crime) => {
                commits.push(crime);
                work = { type: 'CRIME', crimeType: crime };
                return 3000;
            },
        },
    };
    const { ns } = fakeNs(game, ['Mug']);
    Object.assign(ns, {
        print: (...a) => prints.push(a.join('')),
        sleep: async (ms) => {
            if (ms >= 3000 && ++crimeSleeps === 2) throw stop;
        },
    });

    await assert.rejects(main(ns), (err) => err === stop);

    const karma = prints.filter((p) => p.startsWith('Karma:'));
    assert.deepEqual(commits, ['Mug']);
    assert.equal(karma.length, 2);
    assert.match(karma[0], /Committing crime "Mug"/);
    // The second cycle may say the crime is still running, never that it was just committed.
    assert.doesNotMatch(karma[1], /(?<!still )committing crime/i);
    assert.match(karma[1], /"Mug"/);
});
