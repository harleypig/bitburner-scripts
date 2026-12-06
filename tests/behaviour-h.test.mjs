// Drives git-pull.js under Node with a fake `ns` and a stubbed `fetch` that
// serves a small fake repository tree, so no real network request is made.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';

import { repoDir } from './lib/game-source.mjs';

/** The fake repository: each folder path maps to the entries the contents API lists for it. */
const tree = {
    '': [
        { path: 'daemon.js', type: 'file' },
        { path: 'README.md', type: 'file' },
        { path: 'Tasks', type: 'dir' },
        { path: 'tests', type: 'dir' },
        { path: '.github', type: 'dir' },
    ],
    Tasks: [{ path: 'Tasks/contractor.js', type: 'file' }],
    tests: [
        { path: 'tests/behaviour-a.test.mjs', type: 'file' },
        { path: 'tests/fixtures', type: 'dir' },
    ],
    'tests/fixtures': [{ path: 'tests/fixtures/x.js', type: 'file' }],
    '.github': [{ path: '.github/workflows', type: 'dir' }],
    '.github/workflows': [{ path: '.github/workflows/y.yml', type: 'file' }],
};

let realFetch;
let listed;

beforeEach(() => {
    realFetch = globalThis.fetch;
    listed = [];
    globalThis.fetch = async (url) => {
        const u = new URL(url);
        listed.push(u);
        const folder = decodeURIComponent(u.pathname.replace(/^\/repos\/[^/]+\/[^/]+\/contents\/?/, ''));
        return { json: async () => tree[folder] ?? { message: 'Not Found' } };
    };
});

afterEach(() => {
    globalThis.fetch = realFetch;
});

/** Runs git-pull.js's main with `args` as its command line and returns the URLs it passed to wget. */
async function runGitPull(args = []) {
    const { main } = await import(join(repoDir, 'git-pull.js'));
    const wgets = [];
    const ns = {
        flags: (schema) => {
            const opts = Object.fromEntries(schema.map(([k, v]) => [k, v]));
            for (let i = 0; i < args.length; i += 2) opts[args[i].replace(/^--/, '')] = args[i + 1];
            return opts;
        },
        getScriptName: () => 'git-pull.js',
        print: () => {},
        tprint: () => {},
        wget: async (url, _path) => {
            wgets.push(new URL(url));
            return true;
        },
        read: () => '',
        write: () => {},
        run: () => 0,
        ls: () => [],
    };

    await main(ns);

    return wgets;
}

const folderOf = (u) => u.pathname.replace(/^\/repos\/[^/]+\/[^/]+\/contents\/?/, '');

test('a default pull lists and downloads from harleypig/bitburner-scripts on the harleypig branch', async () => {
    const wgets = await runGitPull();

    assert.ok(listed.length > 0);
    for (const u of listed) {
        assert.match(u.pathname, /^\/repos\/harleypig\/bitburner-scripts\/contents/);
        assert.equal(u.searchParams.get('ref'), 'harleypig');
    }
    assert.ok(wgets.length > 0);
    for (const u of wgets) assert.match(u.pathname, /^\/harleypig\/bitburner-scripts\/harleypig\//);
});

test('a default pull skips the tests and .github folders and downloads only game scripts', async () => {
    const wgets = await runGitPull();

    const folders = listed.map(folderOf);
    assert.deepEqual(
        folders.filter((f) => f === 'tests' || f.startsWith('tests/') || f === '.github' || f.startsWith('.github/')),
        [],
    );

    const files = wgets.map((u) => u.pathname.split('/').slice(4).join('/'));
    assert.deepEqual(
        files.filter((f) => f.startsWith('tests/')),
        [],
    );
    assert.ok(files.includes('daemon.js'));
    assert.ok(files.includes('Tasks/contractor.js'));
});

test('--github, --repository and --branch override the defaults', async () => {
    const wgets = await runGitPull(['--github', 'someone', '--repository', 'other-repo', '--branch', 'dev']);

    assert.ok(listed.length > 0);
    for (const u of listed) {
        assert.match(u.pathname, /^\/repos\/someone\/other-repo\/contents/);
        assert.equal(u.searchParams.get('ref'), 'dev');
    }
    assert.ok(wgets.length > 0);
    for (const u of wgets) assert.match(u.pathname, /^\/someone\/other-repo\/dev\//);
});
