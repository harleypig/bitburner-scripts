// Drives crime.js under Node with a fake `ns` that runs the temporary
// scripts helpers.js writes, so `getNsDataThroughFile` calls reach a small
// simulated game: the player's current work, and crimes that repeat until
// something else replaces them, as CrimeWork does in 3.0.2.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';

import { repoDir } from './lib/game-source.mjs';

const stop = new Error('stop the test loop');

const crimeTime = 3000;

/**
 * Returns a fake `ns` and the game state it acts on. `onSleep(ms, game)` runs on every `ns.sleep`; throw `stop` from
 * it to end the script's loop.
 */
function fakeGame(args, onSleep) {
    const game = { work: null, commits: [], prints: [], tprints: [], sleeps: [] };
    const files = {};
    const ns = {
        args,
        pid: 1,
        getScriptName: () => 'crime.js',
        print: (...a) => game.prints.push(a.join('')),
        tprint: (...a) => game.tprints.push(a.join('')),
        toast: () => {},
        disableLog: () => {},
        read: (f) => files[f] ?? '',
        write: (f, data) => {
            files[f] = data;
        },
        sleep: async (ms) => {
            game.sleeps.push(ms);
            await onSleep(ms, game);
        },
        ui: {
            getGameInfo: () => ({ version: '3.0.2', versionNumber: 44 }),
            openTail: () => {},
            windowSize: () => [1600, 900],
            resizeTail: () => {},
            moveTail: () => {},
        },
        heart: { break: () => -100 },
        ps: () => [],
        getPlayer: () => ({
            numPeopleKilled: 0,
            skills: { strength: 1, defense: 1, dexterity: 1, agility: 1, hacking: 1 },
        }),
        singularity: {
            isBusy: () => game.work !== null,
            getCurrentWork: () => game.work,
            getCrimeChance: () => 0.5,
            commitCrime: (crime) => {
                game.commits.push(crime);
                game.work = { type: 'CRIME', crimeType: crime, cyclesWorked: 0 };
                return crimeTime;
            },
        },
        // Runs a temporary script the way the game would: its `main` gets this ns with the script's own args.
        run: (file, _options, ...runArgs) => {
            const body = /export async function main\(ns\) \{([\s\S]*)\}\s*$/.exec(files[file])[1];
            new Function('ns', 'jsonReplacer', body)({ ...ns, args: runArgs }, undefined);
            return 2;
        },
    };
    return { ns, game };
}

const karmaLogs = (game) => game.prints.filter((p) => p.startsWith('Karma:'));

test('crime.js with no arguments commits a crime instead of crashing', async () => {
    const { main } = await import(join(repoDir, 'crime.js'));
    const { ns, game } = fakeGame([], (ms) => {
        if (ms >= crimeTime) throw stop;
    });

    await assert.rejects(main(ns), (err) => err === stop);

    assert.deepEqual(game.commits, ['Homicide']);
});

test('crime.js with no arguments restarts an interrupted crime', async () => {
    const { main } = await import(join(repoDir, 'crime.js'));
    let crimeSleeps = 0;
    const { ns, game } = fakeGame([], (ms, g) => {
        if (ms < crimeTime) return;
        if (++crimeSleeps === 2) throw stop;
        g.work = { type: 'CLASS', classType: 'Leadership' }; // The player went off to study
    });

    await assert.rejects(main(ns), (err) => err === stop);

    assert.deepEqual(game.commits, ['Homicide', 'Homicide']);
});

test('crime.js with a crime keeps logging while it repeats, and stops once the player does something else', async () => {
    const { main } = await import(join(repoDir, 'crime.js'));
    let crimeSleeps = 0;
    const { ns, game } = fakeGame(['Mug'], (ms, g) => {
        if (ms < crimeTime) return;
        if (++crimeSleeps === 3) g.work = { type: 'CLASS', classType: 'Leadership' };
    });

    await main(ns);

    assert.deepEqual(game.commits, ['Mug'], 'a repeating crime is not recommitted');
    assert.equal(karmaLogs(game).length, 3);
    assert.match(game.tprints.join('\n'), /busy for too long/);
});

test('crime.js with a crime commits it again once other work ends', async () => {
    const { main } = await import(join(repoDir, 'crime.js'));
    let crimeSleeps = 0;
    let busySleeps = 0;
    const { ns, game } = fakeGame(['Mug'], (ms, g) => {
        if (ms >= crimeTime) {
            if (++crimeSleeps === 3) throw stop;
            if (crimeSleeps === 1) g.work = { type: 'CLASS', classType: 'Leadership' };
        } else if (++busySleeps === 5) g.work = null; // The class ends a little later
    });

    await assert.rejects(main(ns), (err) => err === stop);

    assert.deepEqual(game.commits, ['Mug', 'Mug']);
    assert.equal(game.tprints.length, 0);
});
