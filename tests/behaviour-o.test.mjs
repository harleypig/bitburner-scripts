// Drives Tasks/program-manager.js under Node with a fake `ns`, for the
// darknet navigator it buys beside the five port crackers. What the game's
// purchaseProgram does with the money, and that daemon.js then starts the
// crawler, can only be seen in the game.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';

import { repoDir } from './lib/game-source.mjs';

const { main } = await import(join(repoDir, 'Tasks', 'program-manager.js'));
const { DARKSCAPE_NAVIGATOR } = await import(join(repoDir, 'lib', 'darknet.js'));

const CRACKERS = ['BruteSSH.exe', 'FTPCrack.exe', 'relaySMTP.exe', 'HTTPWorm.exe', 'SQLInject.exe'];

/**
 * A fake `ns` whose home holds `owned`, and whose purchaseProgram buys
 * whatever `affordable` names, recording every program it was asked for.
 */
function fakeNs({ owned = [], affordable = [], args = [] }) {
    const files = new Set(owned);
    const asked = [];
    const ns = {
        args,
        print: () => {},
        toast: () => {},
        sleep: async () => {},
        fileExists: (file, host) => host === 'home' && files.has(file),
        singularity: {
            purchaseProgram: (program) => {
                asked.push(program);
                if (!affordable.includes(program)) return false;
                files.add(program);
                return true;
            },
        },
    };
    return { ns, asked, files };
}

test('program-manager tries to buy the navigator when home lacks it', async () => {
    const { ns, asked, files } = fakeNs({ owned: CRACKERS, affordable: [DARKSCAPE_NAVIGATOR] });

    await main(ns);

    assert.deepEqual(asked, [DARKSCAPE_NAVIGATOR]);
    assert.ok(files.has(DARKSCAPE_NAVIGATOR));
});

test('program-manager does not ask for the navigator once home has it', async () => {
    const { ns, asked } = fakeNs({ owned: [...CRACKERS, DARKSCAPE_NAVIGATOR] });

    await main(ns);

    assert.deepEqual(asked, []);
});

test('program-manager still buys the crackers, the navigator before SQLInject, and skips what it owns', async () => {
    const { ns, asked } = fakeNs({ owned: ['BruteSSH.exe'], affordable: ['FTPCrack.exe'] });

    await main(ns);

    assert.deepEqual(asked, ['FTPCrack.exe', 'relaySMTP.exe', 'HTTPWorm.exe', DARKSCAPE_NAVIGATOR, 'SQLInject.exe']);
});

test('program-manager -c keeps going until the navigator is bought too', async () => {
    const affordable = [];
    const { ns, asked, files } = fakeNs({ owned: CRACKERS, affordable, args: ['-c'] });
    let sleeps = 0;

    // The navigator becomes affordable after the second wait.
    ns.sleep = async () => {
        if (++sleeps === 2) affordable.push(DARKSCAPE_NAVIGATOR);
    };

    await main(ns);

    assert.deepEqual(asked, [DARKSCAPE_NAVIGATOR, DARKSCAPE_NAVIGATOR, DARKSCAPE_NAVIGATOR]);
    assert.ok(files.has(DARKSCAPE_NAVIGATOR));
});
