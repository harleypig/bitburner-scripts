// Checks INSTANCE_POLICY in data/settings.js against what each listed
// script does when started beside another copy of itself: each script's
// real main runs under a fake `ns` that throws once the script gets past
// the check, so "carried on" and "exited" can be told apart. Also checks
// that a script's version is bumped when its code changes.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { test } from 'node:test';

import { repoDir } from './lib/game-source.mjs';
import { scriptFiles } from './lib/scripts.mjs';

const { INSTANCE_POLICY, INSTANCE_VERSIONS_FILE } = await import(join(repoDir, 'data', 'settings.js'));
const { claimServer } = await import(join(repoDir, 'lib', 'instances.js'));

// Scripts that pass no ns.kill, and so exit even beside an older copy.
// bin/refresh-network.js: with kill's 0.5 GB it no longer fits beside
// minder.js on an 8 GB home, and it runs for moments.
const KILL_LESS = ['bin/refresh-network.js'];

// What each listed script's code hashed to at its current version. When a
// script or a lib/ file it imports changes, bump its version in
// data/settings.js and put the new version and hash here.
const FINGERPRINTS_FILE = join(import.meta.dirname, 'instance-versions.json');

const carriedOn = new Error('the script carried on past its instance check');

const SELF_PID = 2;
const OTHER_PID = 1;

/**
 * Runs `script`'s main with another copy of it as pid 1, and the versions
 * file holding `recorded`, or nothing when it is undefined.
 * @param {string} script
 * @param {number | undefined} recorded
 * @param {object} [opts]
 * @param {boolean} [opts.alone] no other copy runs
 */
async function startBeside(script, recorded, { alone = false } = {}) {
    const files = {};

    if (recorded !== undefined) files[INSTANCE_VERSIONS_FILE] = JSON.stringify({ [script]: recorded });

    const other = { filename: script, args: ['--interval', 500], threads: 1, pid: OTHER_PID, temporary: false };
    const processes = [
        { filename: 'some-other-script.js', args: [], threads: 1, pid: 3, temporary: false },
        ...(alone ? [] : [other]),
        { filename: script, args: [], threads: 1, pid: SELF_PID, temporary: false },
    ];
    const killed = [];
    const closed = [];
    const terminal = [];

    const strict = (target) =>
        new Proxy(target, {
            get: (object, key) => {
                if (key in object) return object[key];
                throw carriedOn;
            },
        });
    const ns = strict({
        args: [],
        pid: SELF_PID,
        getScriptName: () => script,
        read: (file) => {
            if (file === INSTANCE_VERSIONS_FILE || file.endsWith('.config.txt')) return files[file] ?? '';
            throw carriedOn;
        },
        write: (file, data) => {
            if (file !== INSTANCE_VERSIONS_FILE) throw carriedOn;
            files[file] = data;
        },
        flags: (schema) => ({ ...Object.fromEntries(schema), _: [] }),
        disableLog: () => {},
        print: () => {},
        tprint: (msg) => terminal.push(msg),
        ps: () => processes,
        kill: (pid) => {
            killed.push(pid);
            return true;
        },
        // Closing a replaced copy's window is part of the check; nothing else is.
        ui: strict({ closeTail: (pid) => closed.push(pid) }),
    });

    const { main } = await import(join(repoDir, script));
    let exited = false;

    try {
        await main(ns);
        exited = true;
    } catch (error) {
        if (error !== carriedOn) throw error;
    }

    const written = files[INSTANCE_VERSIONS_FILE];

    return { exited, killed, closed, terminal: terminal.join('\n'), versions: written ? JSON.parse(written) : {} };
}

for (const [script, { policy, version }] of Object.entries(INSTANCE_POLICY)) {
    const canKill = !KILL_LESS.includes(script);

    test(`${script} (${policy}) beside a copy of its own version follows the table`, async () => {
        const run = await startBeside(script, version);

        if (policy === 'reject') {
            assert.equal(run.exited, true, 'it carried on');
            assert.deepEqual(run.killed, []);
            assert.match(run.terminal, /already runs here \(pid 1\), so this copy exits/);
        } else {
            assert.equal(run.exited, false, 'it exited');
            assert.deepEqual(run.killed, [OTHER_PID], 'it kills the other copy, and only that');
            assert.match(run.terminal, /replaced the copy that was running \(pid 1; same version\)/);
        }
    });

    test(`${script} beside a newer copy kills nothing, says to restart everything, and exits`, async () => {
        const run = await startBeside(script, version + 1);

        assert.equal(run.exited, true, 'it carried on');
        assert.deepEqual(run.killed, []);
        assert.match(run.terminal, /cannot take over from a newer one\. To go back a version, kill every script/);
        assert.equal(run.versions[script], version + 1, 'the record is left alone');
    });

    for (const [label, recorded] of [
        ['an older', version - 1],
        ['an unrecorded', undefined],
    ]) {
        const outcome = canKill ? 'replaces it, whatever the table says' : 'exits: it cannot kill';

        test(`${script} beside ${label} copy ${outcome}`, async () => {
            const run = await startBeside(script, recorded);

            assert.equal(run.exited, !canKill);
            assert.deepEqual(run.killed, canKill ? [OTHER_PID] : []);

            if (canKill) {
                assert.ok(
                    run.terminal.includes(
                        `replaced the copy that was running (pid 1; version ${recorded ?? 0}, older than ${version})`,
                    ),
                    run.terminal,
                );
                assert.equal(run.versions[script], version, 'it records its own version');
            }
        });
    }

    test(`${script} alone carries on and records its version, even over a newer stale record`, async () => {
        const run = await startBeside(script, version + 1, { alone: true });

        assert.equal(run.exited, false);
        assert.deepEqual(run.killed, []);
        assert.equal(run.terminal, '');
        assert.equal(run.versions[script], version);
    });
}

test('netmap closes the window of the older copy it replaced', async () => {
    const { closed } = await startBeside('bin/netmap.js', INSTANCE_POLICY['bin/netmap.js'].version - 1);

    assert.deepEqual(closed, [OTHER_PID]);
});

test('a recorded version is kept for every other script, and a broken record reads as none', () => {
    const files = { [INSTANCE_VERSIONS_FILE]: JSON.stringify({ 'other.js': 4 }) };
    const ns = {
        pid: 1,
        getScriptName: () => 'minder.js',
        read: (file) => files[file] ?? '',
        write: (file, data) => {
            files[file] = data;
        },
        print: () => {},
        tprint: () => {},
    };

    claimServer(ns, [], () => true);

    assert.deepEqual(JSON.parse(files[INSTANCE_VERSIONS_FILE]), {
        'other.js': 4,
        'minder.js': INSTANCE_POLICY['minder.js'].version,
    });

    files[INSTANCE_VERSIONS_FILE] = 'not json';
    const killed = [];

    claimServer(ns, [{ filename: 'minder.js', pid: 9 }], (pid) => killed.push(pid));

    assert.deepEqual(killed, [9], 'an unreadable record counts as older');
});

test('a script with no INSTANCE_POLICY entry is refused loudly', () => {
    const ns = { pid: 1, getScriptName: () => 'nobody.js', read: () => '', write: () => {} };

    assert.throws(() => claimServer(ns, [], () => true), /nobody\.js has no INSTANCE_POLICY entry/);
});

/** Our scripts that call claimServer, by their path from the repo root. */
const claimants = scriptFiles()
    .map((file) => relative(repoDir, file).split(sep).join('/'))
    .filter((path) => !path.startsWith('lib/'))
    .filter((path) => /\bclaimServer\(ns\b/.test(readFileSync(join(repoDir, path), 'utf8')));

test('the scripts that call claimServer are exactly the ones in the table', () => {
    assert.ok(claimants.includes('minder.js'), 'the walk found no caller');
    assert.deepEqual(claimants.toSorted(), Object.keys(INSTANCE_POLICY).toSorted());
});

test('every script in the table passes ns.kill, except the ones named as unable to', () => {
    for (const script of Object.keys(INSTANCE_POLICY)) {
        const passes = /\bclaimServer\(ns, ns\.ps\(\), ns\.kill\)/.test(readFileSync(join(repoDir, script), 'utf8'));

        assert.equal(passes, !KILL_LESS.includes(script), script);
    }
});

/** The script's text and that of every lib/ file it imports, in turn. */
function codeOf(script, seen = new Set()) {
    if (seen.has(script)) return [];

    seen.add(script);

    const code = readFileSync(join(repoDir, script), 'utf8');
    const imports = [...code.matchAll(/^(?!\s*(?:\/\/|\/?\*))[^\n]*?\bfrom\s+'(\.\.?\/[^']+)'/gm)]
        .map(([, path]) => join(dirname(script), path).split(sep).join('/'))
        .filter((path) => path.startsWith('lib/'));

    return [[script, code], ...imports.flatMap((path) => codeOf(path, seen))];
}

/** A hash of the script and the lib/ files it imports. */
function fingerprint(script) {
    const hash = createHash('sha256');

    for (const [path, code] of codeOf(script).toSorted(([a], [b]) => a.localeCompare(b)))
        hash.update(`${path}\n${code}\n`);

    return hash.digest('hex').slice(0, 16);
}

test('a script whose code changed has a new version', () => {
    const recorded = JSON.parse(readFileSync(FINGERPRINTS_FILE, 'utf8'));
    const wrong = [];

    assert.ok(
        codeOf('minder.js').some(([path]) => path === 'lib/instances.js'),
        'the walk misses lib/ imports',
    );

    for (const [script, { version }] of Object.entries(INSTANCE_POLICY)) {
        const now = { version, hash: fingerprint(script) };
        const then = recorded[script];

        if (then?.version === version && then.hash !== now.hash)
            wrong.push(`${script} changed: bump its version in data/settings.js past ${version}`);
        else if (then?.version !== now.version || then?.hash !== now.hash)
            wrong.push(`${script}: put ${JSON.stringify(now)} in tests/instance-versions.json`);
    }

    assert.deepEqual(wrong, []);
});
