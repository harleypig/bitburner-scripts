// Drives ascend.js under Node with a fake `ns`, for the issue #18 test of the
// issue #14 home-cores fix.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { repoDir } from './lib/game-source.mjs';
import { tempScriptRunner } from './lib/temp-script-runner.mjs';

const script = (name) => import(join(repoDir, name));

test('ascend.js sleeps between home-core upgrades and stops when one fails', async () => {
    const { main } = await script('ascend.js');
    const events = [];
    let upgradesLeft = 2;
    const files = { 'helpers.js': readFileSync(join(repoDir, 'helpers.js'), 'utf8') };
    // A temp script's sleeps are recorded; ascend.js's own are not.
    const { read, write, run } = tempScriptRunner(
        () => ({
            ...ns,
            sleep: async (ms) => {
                events.push(`sleep ${ms}`);
            },
        }),
        files,
    );
    const ns = {
        args: [],
        getScriptName: () => 'ascend.js',
        // Waiting zero ticks for other scripts' purchases skips a loop that runs on the wall clock.
        flags: (schema) => ({ ...Object.fromEntries(schema), 'ticks-to-wait-for-additional-purchases': 0, _: [] }),
        ui: { getGameInfo: () => ({ version: '3.0.2', versionNumber: 44 }) },
        print: () => {},
        tprint: () => {},
        toast: () => {},
        disableLog: () => {},
        sleep: async () => {},
        isRunning: () => false,
        ps: () => [],
        kill: () => true,
        getResetInfo: () => ({ currentNode: 1 }),
        singularity: {
            getOwnedSourceFiles: () => [{ n: 4, lvl: 3 }],
            stopAction: () => true,
            getOwnedAugmentations: (purchased) => (purchased ? ['BitWire', 'Neurotrainer I'] : ['BitWire']),
            checkFactionInvitations: () => [],
            upgradeHomeCores: () => {
                events.push('upgrade');
                return upgradesLeft-- > 0;
            },
        },
        stock: {
            hasTixApiAccess: () => false,
            purchaseWseAccount: () => false,
            purchaseTixApi: () => false,
        },
        read,
        write,
        run,
    };

    await main(ns);

    assert.deepEqual(events, ['upgrade', 'sleep 10', 'upgrade', 'sleep 10', 'upgrade']);
});
