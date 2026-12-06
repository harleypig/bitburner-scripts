// Drives Tasks/contractor.js and crime.js under Node with a fake `ns`, for
// the issue #14 script fixes that need no running game.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const repoDir = fileURLToPath(new URL('..', import.meta.url));

const script = (name) => import(`${repoDir}${name}`);

const helpers = await script('helpers.js');

const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;

/**
 * A fake `ns` carrying the game functions in `game`. Its `run` executes the temp
 * scripts helpers.js writes for getNsDataThroughFile, with every helpers.js
 * export in scope; any other script it is asked to run is recorded in `runs`.
 */
function fakeNs(game, args = []) {
    const files = {};
    const runs = [];
    const path = (f) => f.replace(/^\//, '');
    let pid = 0;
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
        read: (f) => files[path(f)] ?? '',
        write: (f, data) => {
            files[path(f)] = data;
        },
        ui: {
            getGameInfo: () => ({ version: '3.0.2' }),
            openTail: () => {},
            windowSize: () => [1600, 900],
            resizeTail: () => {},
            moveTail: () => {},
        },
        ps: () => [],
        run: (f, _options, ...runArgs) => {
            const source = files[path(f)];
            if (source === undefined) {
                runs.push([f, ...runArgs]);
                return ++pid;
            }
            const body = source.replace(/^export async function main\(ns\) \{/, '').replace(/\}$/, '');
            const names = Object.keys(helpers);
            new AsyncFunction('ns', ...names, body)({ ...ns, args: runArgs }, ...names.map((n) => helpers[n]));
            return ++pid;
        },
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
    assert.doesNotMatch(karma[1], /Committing crime/);
    assert.match(karma[1], /"Mug"/);
});
