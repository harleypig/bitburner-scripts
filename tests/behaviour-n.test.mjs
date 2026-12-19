// Drives darknet-crawler.js, darknet-loot.js, darknet-free-ram.js and
// minder.js's darknet service under Node against a fake darknet, with each
// script's RAM as the game's calculator measures it. Whether the game's
// darknet behaves as the fake does, and whether a crack or a copy works
// there, can only be seen in the game.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';

import { fakeDarknet, stop } from './lib/fake-darknet.mjs';
import { fakeNetwork } from './lib/fake-network.mjs';
import { scriptRam } from './lib/game-ram.mjs';
import { repoDir } from './lib/game-source.mjs';

const crawler = await import(join(repoDir, 'bin', 'darknet-crawler.js'));
const loot = await import(join(repoDir, 'workers', 'darknet-loot.js'));
const freeRam = await import(join(repoDir, 'workers', 'darknet-free-ram.js'));
const stasis = await import(join(repoDir, 'workers', 'darknet-stasis.js'));
const minder = await import(join(repoDir, 'minder.js'));
const { chooseKeepers } = await import(join(repoDir, 'lib', 'darknet.js'));
const {
    CRAWLER_FILES,
    CRAWLER_SCRIPT,
    CRAWLER_VERSION,
    DETAILS_FILE,
    EVENT_LOG_FILE,
    FREE_RAM_SCRIPT,
    HOME_VERSION_FILE,
    LOOT_SCRIPT,
    MIGRATE_SCRIPT,
    PHISH_SCRIPT,
    STASIS_SCRIPT,
    TREE_FILE,
} = await import(join(repoDir, 'data', 'darknet.js'));

const RAM = Object.fromEntries(
    await Promise.all(
        [CRAWLER_SCRIPT, LOOT_SCRIPT, FREE_RAM_SCRIPT, PHISH_SCRIPT, STASIS_SCRIPT, MIGRATE_SCRIPT].map(
            async (script) => [script, (await scriptRam(script)).cost],
        ),
    ),
);

/** The game makes darkweb 16 GB with nothing blocked (NetworkGenerator.ts). */
const DARKWEB_RAM = 16;

/** A fake darknet with home's copy of the crawler files and measured RAM. */
function fakeWithRam(servers, opts = {}) {
    const homeFiles = Object.fromEntries(CRAWLER_FILES.map((file) => [file, `// ${file}`]));

    return fakeDarknet(servers, { files: { home: homeFiles }, ram: RAM, ...opts });
}

/**
 * darkweb, on home, links to an offline server, one that drops during an
 * attempt, a model with no solver, and a DeskMemo whose hint holds its
 * password; past the DeskMemo lies a ZeroLogon.
 */
function darknet({ homePrograms = [], memoPrograms = [] } = {}) {
    return fakeWithRam(
        {
            darkweb: {
                links: ['gone-1', 'drop-1', 'mystery-1', 'stray-1', 'memo-1'],
                maxRam: DARKWEB_RAM,
                stationary: true,
            },
            'gone-1': { links: ['darkweb'], offline: true },
            'drop-1': { links: ['darkweb'], modelId: 'Laika4', password: 'max', dropsOnAuth: true },
            // A dog name the game never uses: the solver runs out.
            'stray-1': { links: ['darkweb'], modelId: 'Laika4', password: 'rex' },
            'mystery-1': {
                links: ['darkweb'],
                modelId: 'Mystery_9',
                hint: 'riddle me this',
                data: 'xyzzy',
                password: 'nope',
            },
            'memo-1': {
                links: ['darkweb', 'deep-1'],
                modelId: 'DeskMemo_3.1',
                hint: 'The password is 4821',
                password: '4821',
                maxRam: 32,
                blockedRam: 8,
                caches: ['wallet_1.cache'],
                programs: memoPrograms,
            },
            'deep-1': { links: ['memo-1'], modelId: 'ZeroLogon', password: '', maxRam: 8 },
        },
        { homePrograms },
    );
}

/**
 * Runs one script's main until its loop sleeps `loops` times, then ends its
 * process.
 */
async function run(fake, script, host, args = [], loops = 1) {
    const name = new Map([
        [loot, LOOT_SCRIPT],
        [freeRam, FREE_RAM_SCRIPT],
        [stasis, STASIS_SCRIPT],
    ]).get(script);
    const ns = fake.nsFor(host, args, { loops, script: name ?? CRAWLER_SCRIPT });

    try {
        await script.main(ns);
    } catch (error) {
        if (error !== stop) throw error;
    } finally {
        fake.world.processes = fake.world.processes.filter((p) => p.pid !== ns.pid);
    }

    return ns;
}

/** The args the crawler gave the copy it started on `host`. */
function copyArgs(fake, host) {
    return fake.world.execs.find((e) => e.file === 'bin/darknet-crawler.js' && e.host === host && e.pid !== 0)?.args;
}

/** Home, then darkweb's copy, then home again to collect what it sent. */
async function crawlTwoHops(fake, args = []) {
    await run(fake, crawler, 'home', args);
    await run(fake, crawler, 'darkweb', copyArgs(fake, 'darkweb'));
    await run(fake, crawler, 'home', args);

    return {
        details: JSON.parse(fake.world.files.home[DETAILS_FILE]),
        tree: JSON.parse(fake.world.files.home[TREE_FILE]),
    };
}

test('mapping writes a details record per server and a tree of what each copy saw', async () => {
    const fake = darknet();
    const { details, tree } = await crawlTwoHops(fake);

    assert.equal(details.version, 1);
    assert.equal(tree.version, 1);
    assert.deepEqual(Object.keys(details.servers).sort(), [
        'darkweb',
        'drop-1',
        'gone-1',
        'memo-1',
        'mystery-1',
        'stray-1',
    ]);
    assert.deepEqual(tree.links.home.neighbours, ['darkweb']);
    assert.deepEqual(tree.links.darkweb.neighbours, ['gone-1', 'drop-1', 'mystery-1', 'stray-1', 'memo-1']);
    assert.equal(typeof tree.links.darkweb.seenAt, 'number');

    const memo = details.servers['memo-1'];

    assert.equal(memo.hostname, 'memo-1');
    assert.equal(memo.modelId, 'DeskMemo_3.1');
    assert.equal(memo.passwordHint, 'The password is 4821');
    assert.equal(memo.passwordLength, 4);
    assert.equal(memo.passwordFormat, 'numeric');
    assert.equal(memo.maxRam, 32);
    assert.equal(memo.blockedRam, 8);
    assert.equal(memo.requiredCharisma, 0);
    assert.equal(typeof memo.firstSeen, 'number');
    assert.equal(typeof memo.lastSeen, 'number');
    assert.equal(details.servers.darkweb.status, 'cracked');
    assert.equal(details.servers.darkweb.password, undefined, 'darkweb gives a session without a password');
});

test('a solvable server is cracked, recorded with its password, spread to and looted', async () => {
    const fake = darknet();

    await crawlTwoHops(fake);

    let details = JSON.parse(fake.world.files.home[DETAILS_FILE]);

    assert.equal(details.servers['memo-1'].password, '4821');
    assert.equal(details.servers['memo-1'].status, 'cracked');
    assert.deepEqual(copyArgs(fake, 'memo-1'), ['--self-password', '4821', '--crawler-version', CRAWLER_VERSION]);
    assert.ok(
        fake.world.scps.some(
            (s) => s.destination === 'memo-1' && s.source === 'home' && s.files.includes(CRAWLER_FILES[0]),
        ),
    );
    // The details file home had when darkweb's copy spread, before home
    // collected memo-1.
    assert.ok('darkweb' in JSON.parse(fake.world.files['memo-1'][DETAILS_FILE]).servers);

    // The copy on memo-1 takes a session on its own server, starts the
    // looter, frees its blocked RAM with every thread left, holds phishing
    // back while there is loot, and crawls on to deep-1.
    const memoArgs = copyArgs(fake, 'memo-1');

    await run(fake, crawler, 'memo-1', memoArgs);
    const onMemo = () =>
        fake.world.execs.filter((e) => e.host === 'memo-1' && e.from === 'memo-1').map((e) => [e.file, e.threads]);
    const freeThreads = Math.floor((32 - 8 - RAM[CRAWLER_SCRIPT] - RAM[LOOT_SCRIPT]) / RAM[FREE_RAM_SCRIPT]);

    assert.ok(fake.world.calls.some(([name, host]) => name === 'connectToSession' && host === 'memo-1'));
    assert.deepEqual(onMemo(), [
        [LOOT_SCRIPT, 1],
        [FREE_RAM_SCRIPT, freeThreads],
    ]);
    assert.ok(
        fake.world.execs.some(
            (e) => e.from === 'memo-1' && e.host === 'deep-1' && e.file === CRAWLER_SCRIPT && e.pid !== 0,
        ),
    );

    // The looter and the freer finish; the freed block leaves a cache, the
    // next loop opens it, and the loop after that phishes with all the rest.
    await run(fake, loot, 'memo-1', ['--report-port', '20']);
    await run(fake, freeRam, 'memo-1', ['--target', 'memo-1', '--report-port', '20']);
    await run(fake, crawler, 'memo-1', memoArgs);
    await run(fake, loot, 'memo-1', ['--report-port', '20']);
    await run(fake, crawler, 'memo-1', memoArgs);

    assert.deepEqual(onMemo().slice(2), [
        [LOOT_SCRIPT, 1],
        [PHISH_SCRIPT, Math.floor((32 - RAM[CRAWLER_SCRIPT]) / RAM[PHISH_SCRIPT])],
    ]);

    await run(fake, crawler, 'home');

    assert.deepEqual(
        fake.world.calls.filter(([name]) => name === 'openCache').map(([, , file]) => file),
        ['wallet_1.cache', 'left_behind.cache'],
    );

    details = JSON.parse(fake.world.files.home[DETAILS_FILE]);

    assert.equal(details.servers['memo-1'].loot.caches, 2);
    assert.equal(details.servers['memo-1'].loot.reallocations, 2);
    assert.equal(details.servers['deep-1'].password, '');
});

/**
 * Darkweb, on home, links to `servers`, each a ZeroLogon with no password;
 * `opts` go to the fake.
 */
function darkwebWith(servers, darkwebRam = DARKWEB_RAM, opts = {}) {
    const neighbours = Object.fromEntries(
        Object.entries(servers).map(([name, server]) => [
            name,
            { links: ['darkweb'], modelId: 'ZeroLogon', password: '', ...server },
        ]),
    );

    return fakeWithRam(
        {
            darkweb: { links: Object.keys(servers), maxRam: darkwebRam, stationary: true },
            ...neighbours,
        },
        opts,
    );
}

/**
 * What the crawler left running on `host`, as [script, threads]; run() ends
 * the crawler's own process when its loop stops.
 */
function processesOn(fake, host) {
    return fake.world.processes
        .filter((p) => p.host === host && p.filename !== CRAWLER_SCRIPT)
        .map((p) => [p.filename, p.threads]);
}

test('a server with room only for the crawler is freed by its parent, then looted and phished', async () => {
    // 36.8 GB, the ≤64 GB case that blocks all but 8 GB (ramblock.ts).
    const fake = darkwebWith({ 'tight-1': { maxRam: 36.8, blockedRam: 28.8 } });

    await run(fake, crawler, 'home');
    await run(fake, crawler, 'darkweb', copyArgs(fake, 'darkweb'));

    const freer = fake.world.execs.find((e) => e.file === FREE_RAM_SCRIPT && e.pid !== 0);
    const tightArgs = copyArgs(fake, 'tight-1');

    assert.ok(tightArgs, 'the crawler fits in the 8 GB left');
    assert.deepEqual([freer?.host, freer?.args], ['darkweb', ['--target', 'tight-1', '--report-port', '20']]);

    // tight-1's own copy cannot fit a looter or a freer of its own.
    await run(fake, crawler, 'tight-1', tightArgs);
    assert.deepEqual(processesOn(fake, 'tight-1'), []);

    await run(fake, freeRam, 'darkweb', freer.args);
    assert.equal(fake.world.servers['tight-1'].blockedRam, 0);

    await run(fake, crawler, 'tight-1', tightArgs);
    await run(fake, loot, 'tight-1', ['--report-port', '20']);
    await run(fake, crawler, 'tight-1', tightArgs);

    assert.deepEqual(fake.world.servers['tight-1'].caches, [], 'the cache the freed block left was opened');
    assert.deepEqual(processesOn(fake, 'tight-1'), [
        [PHISH_SCRIPT, Math.floor((36.8 - RAM[CRAWLER_SCRIPT]) / RAM[PHISH_SCRIPT])],
    ]);
});

/** Darkweb's RAM after the crawler: what freeing and phishing split. */
const DARKWEB_POOL = DARKWEB_RAM - RAM[CRAWLER_SCRIPT];

test('a parent frees a blocked neighbour and phishes, the freer within its share', async () => {
    const fake = darkwebWith({ 'tight-1': { maxRam: 36.8, blockedRam: 28.8 } });

    await run(fake, crawler, 'home');
    await run(fake, crawler, 'darkweb', copyArgs(fake, 'darkweb'));

    const freeThreads = Math.floor((0.5 * DARKWEB_POOL) / RAM[FREE_RAM_SCRIPT]);

    assert.ok(freeThreads >= 1);
    assert.deepEqual(processesOn(fake, 'darkweb'), [
        [FREE_RAM_SCRIPT, freeThreads],
        [PHISH_SCRIPT, Math.floor((DARKWEB_POOL - freeThreads * RAM[FREE_RAM_SCRIPT]) / RAM[PHISH_SCRIPT])],
    ]);
});

test('a share of 1 gives freeing a neighbour all the spare RAM', async () => {
    const fake = darkwebWith({ 'tight-1': { maxRam: 36.8, blockedRam: 28.8 } });

    await run(fake, crawler, 'home', ['--free-neighbour-share', 1]);
    await run(fake, crawler, 'darkweb', copyArgs(fake, 'darkweb'));

    const freeThreads = Math.floor(DARKWEB_POOL / RAM[FREE_RAM_SCRIPT]);
    const phishThreads = Math.floor((DARKWEB_POOL - freeThreads * RAM[FREE_RAM_SCRIPT]) / RAM[PHISH_SCRIPT]);

    assert.deepEqual(processesOn(fake, 'darkweb'), [
        [FREE_RAM_SCRIPT, freeThreads],
        ...(phishThreads > 0 ? [[PHISH_SCRIPT, phishThreads]] : []),
    ]);
});

test('a blocked neighbour that turns up later takes its share from the phishers, and gives it back', async () => {
    const parentRam = 32;
    const pool = parentRam - RAM[CRAWLER_SCRIPT];
    const fake = darkwebWith({ 'full-1': { maxRam: 128, blockedRam: 128, offline: true } }, parentRam);
    const phishTotal = () =>
        fake.world.processes.filter((p) => p.filename === PHISH_SCRIPT).reduce((sum, p) => sum + p.threads, 0);

    await run(fake, crawler, 'home');

    const darkwebArgs = copyArgs(fake, 'darkweb');

    await run(fake, crawler, 'darkweb', darkwebArgs);
    assert.equal(phishTotal(), Math.floor(pool / RAM[PHISH_SCRIPT]), 'all of it phishes');

    fake.world.servers['full-1'].offline = false;
    await run(fake, crawler, 'darkweb', darkwebArgs);

    const freeThreads = Math.floor((0.5 * pool) / RAM[FREE_RAM_SCRIPT]);
    const freer = fake.world.execs.find((e) => e.file === FREE_RAM_SCRIPT && e.pid !== 0);

    assert.deepEqual([freer?.args, freer?.threads], [['--target', 'full-1', '--report-port', '20'], freeThreads]);
    assert.ok(fake.world.kills.length > 0, 'the phishers stopped to make room');
    assert.equal(phishTotal(), Math.floor((pool - freeThreads * RAM[FREE_RAM_SCRIPT]) / RAM[PHISH_SCRIPT]));

    // The freer exits; the next loop gives its RAM back to phishing.
    await run(fake, freeRam, 'darkweb', freer.args);
    await run(fake, crawler, 'darkweb', darkwebArgs);

    assert.equal(phishTotal(), Math.floor(pool / RAM[PHISH_SCRIPT]));
});

/** A process started outside the fake's exec, as an older build left it. */
function plant(fake, host, filename, args = [], threads = 1) {
    const pid = fake.world.nextPid++;

    fake.world.processes.push({ host, filename, args, pid, threads, live: true });

    return pid;
}

test('a neighbour running an older crawler and phisher gets the current ones and files', async () => {
    const fake = darkwebWith({});

    fake.world.files.darkweb = { [CRAWLER_SCRIPT]: '// first build', [PHISH_SCRIPT]: '// first build' };

    const oldCrawler = plant(fake, 'darkweb', CRAWLER_SCRIPT, ['--self-password', '']);
    const oldPhisher = plant(fake, 'darkweb', PHISH_SCRIPT, [], 2);

    await run(fake, crawler, 'home');

    assert.deepEqual(
        fake.world.kills.map((k) => k.pid),
        [oldCrawler, oldPhisher],
    );
    assert.deepEqual(
        fake.world.processes.filter((p) => p.host === 'darkweb').map((p) => [p.filename, p.args]),
        [[CRAWLER_SCRIPT, ['--self-password', '', '--crawler-version', CRAWLER_VERSION]]],
    );

    for (const file of CRAWLER_FILES) assert.equal(fake.world.files.darkweb[file], `// ${file}`, file);
});

test('a neighbour already on the current version is left running', async () => {
    const fake = darkwebWith({});

    plant(fake, 'darkweb', CRAWLER_SCRIPT, ['--self-password', '', '--crawler-version', CRAWLER_VERSION]);

    await run(fake, crawler, 'home', [], 2);

    assert.equal(fake.world.kills.length, 0);
    assert.equal(fake.world.execs.filter((e) => e.file === CRAWLER_SCRIPT).length, 0);
});

test('a copy missing the freer fetches the crawler files from home and frees its block', async () => {
    const fake = darkwebWith({ 'blk-1': { maxRam: 32, blockedRam: 4, rooted: true } });

    fake.world.files['blk-1'] = Object.fromEntries(
        CRAWLER_FILES.filter((file) => file !== FREE_RAM_SCRIPT).map((file) => [file, '// first build']),
    );

    await run(fake, crawler, 'blk-1', ['--self-password', '', '--crawler-version', CRAWLER_VERSION]);

    assert.equal(fake.world.files['blk-1'][FREE_RAM_SCRIPT], `// ${FREE_RAM_SCRIPT}`);
    assert.ok(
        fake.world.execs.some(
            (e) => e.host === 'blk-1' && e.file === FREE_RAM_SCRIPT && e.args[1] === 'blk-1' && e.pid !== 0,
        ),
    );
});

/** GB as the crawler writes it. */
const gbText = (amount) => `${Math.round(amount * 100) / 100} GB`;

test('a script that does not fit is logged home with what it needs and has', async () => {
    const fake = darkwebWith({ 'small-1': { maxRam: 16, usedRam: 12 } });

    await run(fake, crawler, 'home');
    await run(fake, crawler, 'darkweb', copyArgs(fake, 'darkweb'));
    await run(fake, crawler, 'home');

    const lines = fake.world.files.home[EVENT_LOG_FILE].trim().split('\n');
    const line = lines.find((l) => l.includes(`did not start ${CRAWLER_SCRIPT} on small-1`));

    assert.ok(line, lines.join('\n'));
    assert.match(line, /^\d{4}-\d\d-\d\dT\S+ darkweb /);
    assert.ok(line.includes(`needs ${gbText(RAM[CRAWLER_SCRIPT])}, has ${gbText(4)}`), line);
});

test('the event log keeps only its newest lines, and can be turned off', async () => {
    const fake = darkwebWith({});
    const old = Array.from({ length: 10 }, (_, i) => `2026-01-01T00:00:0${i}.000Z home old event ${i}`);

    fake.world.files.home[EVENT_LOG_FILE] = `${old.join('\n')}\n`;
    await run(fake, crawler, 'home', ['--event-log-lines', 3]);

    const lines = fake.world.files.home[EVENT_LOG_FILE].trim().split('\n');

    assert.equal(lines.length, 3);
    assert.ok(lines.at(-2).includes(`started ${CRAWLER_SCRIPT} on darkweb`), lines.join('\n'));
    assert.ok(lines.at(-1).includes('stasis link keepers: none'), lines.join('\n'));

    const silent = darkwebWith({});

    await run(silent, crawler, 'home', ['--no-event-log']);
    assert.equal(silent.world.files.home[EVENT_LOG_FILE], undefined);
});

/** home, darkweb's copy, then the copy on seed-1, which holds a storm seed and no cache. */
async function crawlToSeed(args) {
    const fake = darkwebWith({ 'seed-1': { maxRam: 32, programs: ['STORM_SEED.exe'] } });

    await run(fake, crawler, 'home', args);
    await run(fake, crawler, 'darkweb', copyArgs(fake, 'darkweb'));
    await run(fake, crawler, 'seed-1', copyArgs(fake, 'seed-1'));

    return fake;
}

test('a storm seed alone on a server is unleashed by default, and the event reaches the log', async () => {
    const fake = await crawlToSeed([]);
    const lootExec = fake.world.execs.find((e) => e.host === 'seed-1' && e.file === LOOT_SCRIPT && e.pid !== 0);

    assert.ok(lootExec, 'the looter was started for the seed');

    await run(fake, loot, 'seed-1', lootExec.args);
    await run(fake, crawler, 'home');

    assert.deepEqual(
        fake.world.calls.filter(([name]) => name === 'unleashStormSeed'),
        [['unleashStormSeed', 'seed-1']],
    );
    assert.ok(fake.world.files.home[EVENT_LOG_FILE].includes('seed-1 unleashed the storm seed on seed-1'));
});

test('with --no-storm-seed a storm seed is left alone', async () => {
    const fake = await crawlToSeed(['--no-storm-seed']);

    assert.equal(fake.world.execs.filter((e) => e.host === 'seed-1' && e.file === LOOT_SCRIPT).length, 0);
    assert.deepEqual(fake.world.servers['seed-1'].programs, ['STORM_SEED.exe']);
});

test('a fully blocked server is freed by its parent, which then spreads to it', async () => {
    const fake = darkwebWith({ 'full-1': { maxRam: 128, blockedRam: 128 } });

    await run(fake, crawler, 'home');

    const darkwebArgs = copyArgs(fake, 'darkweb');

    await run(fake, crawler, 'darkweb', darkwebArgs);
    assert.equal(copyArgs(fake, 'full-1'), undefined, 'nothing fits on it yet');

    const freer = fake.world.execs.find((e) => e.file === FREE_RAM_SCRIPT && e.pid !== 0);

    assert.deepEqual(freer?.args, ['--target', 'full-1', '--report-port', '20']);

    await run(fake, freeRam, 'darkweb', freer.args);
    await run(fake, crawler, 'darkweb', darkwebArgs);

    assert.ok(copyArgs(fake, 'full-1'), 'the crawler was copied on once it fitted');
});

test('a 16 GB server with nothing blocked runs the crawler and phishing, and makes room for a new cache', async () => {
    const fake = darkwebWith({});

    await run(fake, crawler, 'home');

    const darkwebArgs = copyArgs(fake, 'darkweb');
    const phishThreads = Math.floor((DARKWEB_RAM - RAM[CRAWLER_SCRIPT]) / RAM[PHISH_SCRIPT]);

    await run(fake, crawler, 'darkweb', darkwebArgs);
    assert.ok(phishThreads >= 1);
    assert.deepEqual(processesOn(fake, 'darkweb'), [[PHISH_SCRIPT, phishThreads]]);

    // Phishing dropped a cache, and the opener does not fit beside the
    // phishers: they stop, the opener runs, and phishing starts again.
    fake.world.servers.darkweb.caches = ['phish_1.cache'];
    await run(fake, crawler, 'darkweb', darkwebArgs);

    assert.equal(fake.world.kills.length, 1);
    assert.deepEqual(processesOn(fake, 'darkweb'), [[LOOT_SCRIPT, 1]]);

    await run(fake, loot, 'darkweb', ['--report-port', '20']);
    await run(fake, crawler, 'darkweb', darkwebArgs);

    assert.deepEqual(processesOn(fake, 'darkweb'), [[PHISH_SCRIPT, phishThreads]]);
});

test('a model with no solver is recorded with its hint and logs, then left alone', async () => {
    const fake = darknet();
    const { details } = await crawlTwoHops(fake);
    const mystery = details.servers['mystery-1'];

    assert.equal(mystery.status, 'no-solver');
    assert.equal(mystery.passwordHint, 'riddle me this');
    assert.equal(mystery.data, 'xyzzy');
    assert.equal(mystery.passwordLength, 4);
    assert.equal(JSON.parse(mystery.logs[0]).passwordAttempted, '');
    assert.equal(mystery.password, undefined);
    assert.equal(fake.world.attempts.filter((a) => a.target === 'mystery-1').length, 1);
    assert.equal(fake.world.execs.filter((e) => e.host === 'mystery-1').length, 0);

    // A fresh copy captures its logs once; over its two loops it does not
    // try again, nor retry a server its solver failed on, before
    // --retry-delay.
    const strayBefore = fake.world.attempts.filter((a) => a.target === 'stray-1').length;

    await run(fake, crawler, 'darkweb', copyArgs(fake, 'darkweb'), 2);

    assert.equal(fake.world.attempts.filter((a) => a.target === 'mystery-1').length, 2, 'only the new copy tried once');
    assert.equal(fake.world.attempts.filter((a) => a.target === 'stray-1').length, strayBefore * 2);
    assert.equal(details.servers['stray-1'].status, 'failed');
});

test('a server that is offline, or vanishes during an attempt, is recorded and the crawl goes on', async () => {
    const fake = darknet();
    const { details } = await crawlTwoHops(fake);

    assert.equal(details.servers['gone-1'].online, false);
    assert.equal(details.servers['gone-1'].status, 'offline');
    assert.equal(details.servers['drop-1'].status, 'failed');
    assert.equal(details.servers['drop-1'].lastError, 'Not Found');
    assert.equal(details.servers['memo-1'].status, 'cracked', 'servers after them were still crawled');
});

test('migration and backdoors stay off, and the storm seed on, unless their flag says otherwise', async () => {
    const quiet = darknet({ memoPrograms: ['STORM_SEED.exe'] });

    await crawlTwoHops(quiet);
    await run(quiet, crawler, 'memo-1', copyArgs(quiet, 'memo-1'));
    await run(quiet, loot, 'memo-1', ['--report-port', '20']);

    const quietFiles = quiet.world.execs.map((e) => e.file);

    assert.equal(quietFiles.includes(MIGRATE_SCRIPT), false);
    assert.equal(quiet.world.execs.find((e) => e.file === LOOT_SCRIPT).args.includes('--no-storm-seed'), false);
    assert.ok(quiet.world.calls.some(([name]) => name === 'unleashStormSeed'));

    // Set, each one is seen to act, so the checks above can fail.
    const loud = darknet({ memoPrograms: ['STORM_SEED.exe'] });
    const flags = ['--migrate', '--no-storm-seed', '--backdoor'];
    const home = await run(loud, crawler, 'home', flags);

    await run(loud, crawler, 'darkweb', copyArgs(loud, 'darkweb'));
    await run(loud, crawler, 'memo-1', copyArgs(loud, 'memo-1'));

    const lootExec = loud.world.execs.find((e) => e.file === LOOT_SCRIPT);

    await run(loud, loot, 'memo-1', lootExec.args);

    assert.deepEqual(loud.world.execs.find((e) => e.file === MIGRATE_SCRIPT)?.args, ['deep-1']);
    assert.ok(lootExec.args.includes('--no-storm-seed'));
    assert.equal(
        loud.world.calls.some(([name]) => name === 'unleashStormSeed'),
        false,
    );
    assert.ok(home.printed.some((line) => line.includes('--backdoor is not acted on')));
});

test('a second crawler on home exits rather than become a second writer', async () => {
    const fake = darknet();
    const first = fake.nsFor('home', [], { loops: 1 });

    fake.world.files.home[HOME_VERSION_FILE] = String(CRAWLER_VERSION);

    const second = await run(fake, crawler, 'home');

    assert.ok(second.printed.some((line) => line.includes('already runs on home')));
    assert.equal(fake.world.attempts.length, 0);
    assert.ok(first.pid < second.pid);
});

test('a crawler on home replaces an older one there', async () => {
    const fake = darknet();
    const first = fake.nsFor('home', [], { loops: 1 });

    fake.world.files.home[HOME_VERSION_FILE] = String(CRAWLER_VERSION - 1);

    const second = await run(fake, crawler, 'home');

    assert.ok(second.printed.some((line) => line.includes('Replaced the older')));
    assert.ok(fake.world.kills.some((k) => k.pid === first.pid));
    assert.equal(fake.world.files.home[HOME_VERSION_FILE], String(CRAWLER_VERSION));
});

test('childArgs passes a copy the same flags with its own server password', () => {
    assert.deepEqual(
        crawler.childArgs(['--no-phish', '--self-password', 'old', '--interval', 9, '--crawler-version', 1], 'new'),
        ['--no-phish', '--interval', 9, '--self-password', 'new', '--crawler-version', CRAWLER_VERSION],
    );
});

/**
 * Runs minder's main for one loop and returns what it launched.
 * @param {object} opts
 * @param {string[]} [opts.programs] on home
 * @param {Record<string, string>} [opts.files] on home
 */
async function minderLaunches({ programs = [], files = {} } = {}) {
    const { ns: networkNs } = fakeNetwork({ home: { links: [], rooted: true, ours: true, maxRam: 8 } }, programs, {
        files,
    });
    const runs = [];
    const ns = {
        ...networkNs,
        args: [],
        getScriptName: () => 'minder.js',
        flags: (schema) => ({ ...Object.fromEntries(schema), _: [] }),
        disableLog: () => {},
        print: () => {},
        tprint: () => {},
        toast: () => {},
        isRunning: () => false,
        run: (script) => {
            runs.push(script);
            return 7;
        },
        sleep: async () => {
            throw stop;
        },
    };

    await assert.rejects(minder.main(ns), stop);

    // --netmap is on by default; behaviour-k checks what it launches.
    return runs.filter((script) => script !== 'bin/refresh-network.js' && script !== 'bin/netmap.js');
}

test('minder launches the crawler only once DarkscapeNavigator.exe is on home and its darknet flag is on', async () => {
    assert.deepEqual(await minderLaunches(), [], 'no navigator');

    assert.deepEqual(await minderLaunches({ programs: ['DarkscapeNavigator.exe'] }), ['bin/darknet-crawler.js']);

    assert.deepEqual(
        await minderLaunches({
            programs: ['DarkscapeNavigator.exe'],
            files: { 'minder.js.config.txt': JSON.stringify({ darknet: false }) },
        }),
        [],
        'darknet switched off',
    );
});

/** Weights as the crawler's defaults set them. */
const WEIGHTS = { base: 0.1, step: 0.05, margin: 1.25 };

/** A cracked, online, movable server record. */
function keeperRecord(hostname, maxRam, depth, fields = {}) {
    return { hostname, status: 'cracked', online: true, isStationary: false, maxRam, depth, ...fields };
}

/** Records keyed by hostname. */
function byName(...records) {
    return Object.fromEntries(records.map((record) => [record.hostname, record]));
}

test('chooseKeepers takes the top scorers by RAM and depth, up to the limit', () => {
    // Scores: a 64 × 0.15 = 9.6, b 128 × 0.15 = 19.2, c 32 × 0.35 = 11.2.
    const servers = byName(keeperRecord('a', 64, 1), keeperRecord('b', 128, 1), keeperRecord('c', 32, 5));

    assert.deepEqual(chooseKeepers(servers, [], 2, WEIGHTS), ['b', 'c']);
    assert.deepEqual(chooseKeepers(servers, [], 5, WEIGHTS), ['b', 'c', 'a']);
    assert.deepEqual(chooseKeepers(servers, [], 0, WEIGHTS), []);
    assert.deepEqual(chooseKeepers(servers, [], 2, { ...WEIGHTS, base: 1, step: 0 }), ['b', 'a'], 'weights apply');
});

test('chooseKeepers leaves out stationary, uncracked, offline and unmeasured servers', () => {
    const servers = byName(
        keeperRecord('ok', 16, 1),
        keeperRecord('still', 512, 1, { isStationary: true }),
        keeperRecord('locked', 512, 1, { status: 'failed' }),
        keeperRecord('gone', 512, 1, { online: false }),
        keeperRecord('unmeasured', undefined, 1),
    );

    assert.deepEqual(chooseKeepers(servers, [], 5, WEIGHTS), ['ok']);
});

test('chooseKeepers keeps a linked server against a challenger inside the margin, and swaps outside it', () => {
    // The incumbent scores 64 × 0.15 = 9.6; the bar is 9.6 × 1.25 = 12.
    const incumbent = keeperRecord('inc', 64, 1);

    assert.deepEqual(chooseKeepers(byName(incumbent, keeperRecord('near', 78, 1)), ['inc'], 1, WEIGHTS), ['inc']);
    assert.deepEqual(chooseKeepers(byName(incumbent, keeperRecord('far', 82, 1)), ['inc'], 1, WEIGHTS), ['far']);
    assert.deepEqual(chooseKeepers(byName(incumbent, keeperRecord('near', 78, 1)), [], 1, WEIGHTS), ['near']);
});

test('chooseKeepers keeps an unknown linked server until another scores, never a stationary one', () => {
    assert.deepEqual(chooseKeepers({}, ['mystery'], 1, WEIGHTS), ['mystery']);
    assert.deepEqual(chooseKeepers(byName(keeperRecord('a', 16, 1)), ['mystery'], 1, WEIGHTS), ['a']);
    assert.deepEqual(
        chooseKeepers(byName(keeperRecord('still', 512, 1, { isStationary: true })), ['still'], 1, WEIGHTS),
        [],
    );
});

/**
 * home, darkweb's copy, then home twice: once to collect what darkweb's
 * copy found, once to publish the keepers chosen from it.
 */
async function crawlToKeepers(fake, args = []) {
    await run(fake, crawler, 'home', args);
    await run(fake, crawler, 'darkweb', copyArgs(fake, 'darkweb'));
    await run(fake, crawler, 'home', args);
    await run(fake, crawler, 'home', args);
}

/** Every exec of the linker on `host`, as [args, started]. */
function stasisExecs(fake, host) {
    return fake.world.execs
        .filter((e) => e.file === STASIS_SCRIPT && e.host === host)
        .map((e) => [e.args, e.pid !== 0]);
}

test('a keeper copy stops its phishers to fit the linker, and the link reaches the details file', async () => {
    const fake = darkwebWith({ 'big-1': { maxRam: 64 } });

    await run(fake, crawler, 'home');
    await run(fake, crawler, 'darkweb', copyArgs(fake, 'darkweb'));

    const bigArgs = copyArgs(fake, 'big-1');

    // Home has published no keeper yet, so big-1 phishes with all it has.
    await run(fake, crawler, 'big-1', bigArgs);
    assert.deepEqual(stasisExecs(fake, 'big-1'), []);
    assert.deepEqual(processesOn(fake, 'big-1'), [
        [PHISH_SCRIPT, Math.floor((64 - RAM[CRAWLER_SCRIPT]) / RAM[PHISH_SCRIPT])],
    ]);

    await run(fake, crawler, 'home');
    await run(fake, crawler, 'home');
    await run(fake, crawler, 'big-1', bigArgs);

    assert.deepEqual(stasisExecs(fake, 'big-1'), [[['--report-port', '20'], true]]);
    assert.ok(fake.world.kills.length > 0, 'the phishers stopped to make room');
    assert.deepEqual(processesOn(fake, 'big-1'), [
        [STASIS_SCRIPT, 1],
        [PHISH_SCRIPT, Math.floor((64 - RAM[CRAWLER_SCRIPT] - RAM[STASIS_SCRIPT]) / RAM[PHISH_SCRIPT])],
    ]);

    // A second loop while it runs starts no second one.
    await run(fake, crawler, 'big-1', bigArgs);
    assert.equal(stasisExecs(fake, 'big-1').length, 1);

    await run(fake, stasis, 'big-1', ['--report-port', '20']);
    assert.deepEqual([...fake.world.linked], ['big-1']);

    await run(fake, crawler, 'home');

    const details = JSON.parse(fake.world.files.home[DETAILS_FILE]);
    const log = fake.world.files.home[EVENT_LOG_FILE];

    assert.equal(details.servers['big-1'].stasis, true);
    assert.ok(log.includes('home stasis link keepers: big-1'), log);
    assert.ok(log.includes(`stopped phishing so ${STASIS_SCRIPT} fits to link big-1`), log);

    // Linked now, it starts no linker again.
    await run(fake, crawler, 'big-1', bigArgs);
    assert.equal(stasisExecs(fake, 'big-1').length, 1);
});

test('a keeper too small for the linker beside the crawler starts nothing and keeps phishing', async () => {
    const fake = darkwebWith({ 'small-1': { maxRam: 16 } });

    await crawlToKeepers(fake);
    await run(fake, crawler, 'small-1', copyArgs(fake, 'small-1'));

    assert.deepEqual(stasisExecs(fake, 'small-1'), []);
    assert.equal(fake.world.kills.length, 0);
    assert.deepEqual(processesOn(fake, 'small-1'), [
        [PHISH_SCRIPT, Math.floor((16 - RAM[CRAWLER_SCRIPT]) / RAM[PHISH_SCRIPT])],
    ]);
});

test('a linked server that is no longer a keeper unlinks itself, and home records it', async () => {
    const fake = darkwebWith({ 'old-1': { maxRam: 32 }, 'big-1': { maxRam: 128 } }, DARKWEB_RAM, {
        linked: ['old-1'],
    });

    await crawlToKeepers(fake);

    let details = JSON.parse(fake.world.files.home[DETAILS_FILE]);

    assert.equal(details.servers['old-1'].stasis, true, 'home records the link it found');

    await run(fake, crawler, 'old-1', copyArgs(fake, 'old-1'));
    assert.deepEqual(stasisExecs(fake, 'old-1'), [[['--report-port', '20', '--unlink'], true]]);

    await run(fake, stasis, 'old-1', ['--report-port', '20', '--unlink']);
    assert.deepEqual([...fake.world.linked], []);
    assert.ok(fake.world.calls.some(([name, host, link]) => name === 'setStasisLink' && host === 'old-1' && !link));

    await run(fake, crawler, 'home');
    details = JSON.parse(fake.world.files.home[DETAILS_FILE]);
    assert.equal(details.servers['old-1'].stasis, false);

    await run(fake, crawler, 'big-1', copyArgs(fake, 'big-1'));
    assert.deepEqual(stasisExecs(fake, 'big-1'), [[['--report-port', '20'], true]]);
});

test('home never makes a keeper of a server the details file remembers but the game no longer has', async () => {
    // An augment install replaces the darknet and a webstorm deletes
    // servers, so a record can outlive its server; this one outscores big-1.
    const fake = darkwebWith({ 'big-1': { maxRam: 64 } });
    const gone = { hostname: 'gone-1', status: 'cracked', online: true, isStationary: false, maxRam: 1024, depth: 5 };

    fake.world.files.home[DETAILS_FILE] = JSON.stringify({ version: 1, updatedAt: 0, servers: { 'gone-1': gone } });
    await crawlToKeepers(fake);

    assert.deepEqual(JSON.parse(fake.world.ports.get(21).at(-1)).keepers, ['big-1']);
});

test('home forgets the records of servers the darknet deleted or an augment install replaced', async () => {
    // off-1 was deleted: the game still knows its name and reports it
    // offline. gone-1 is from before an augment install: the game has never
    // heard of it.
    const fake = fakeWithRam({
        darkweb: { links: ['kept-1'], maxRam: DARKWEB_RAM, stationary: true },
        'kept-1': { links: ['darkweb'], modelId: 'ZeroLogon', password: '' },
        'off-1': { links: [], offline: true },
    });
    const record = (hostname) => ({ hostname, status: 'cracked', password: 'pw', online: true });
    const servers = Object.fromEntries(['kept-1', 'off-1', 'gone-1'].map((name) => [name, record(name)]));

    fake.world.files.home[DETAILS_FILE] = JSON.stringify({ version: 1, updatedAt: 0, servers });
    await run(fake, crawler, 'home');

    const details = JSON.parse(fake.world.files.home[DETAILS_FILE]);

    assert.ok(!('off-1' in details.servers), 'the deleted server is forgotten');
    assert.ok(!('gone-1' in details.servers), 'the server from before the install is forgotten');
    assert.equal(details.servers['kept-1'].password, 'pw', 'a server that is still there keeps its record');
    assert.ok(fake.world.files.home[EVENT_LOG_FILE].includes('no longer has: off-1, gone-1'));
});

test('a copy does nothing about stasis while the keeper port is empty, even when linked', async () => {
    const fake = darkwebWith({ 'big-1': { maxRam: 64, rooted: true } }, DARKWEB_RAM, { linked: ['big-1'] });

    fake.world.files['big-1'] = Object.fromEntries(CRAWLER_FILES.map((file) => [file, `// ${file}`]));
    await run(fake, crawler, 'big-1', ['--self-password', '', '--crawler-version', CRAWLER_VERSION]);

    assert.deepEqual(stasisExecs(fake, 'big-1'), []);
    assert.equal(fake.world.ports.get(21)?.length ?? 0, 0);
});

test('with --no-stasis-link home publishes no keepers and no copy starts the linker', async () => {
    const fake = darkwebWith({ 'big-1': { maxRam: 64 } });
    // Left by an earlier run that had stasis links on.
    const stale = JSON.stringify({ at: 0, keepers: ['big-1'] });

    fake.world.ports.set(21, [stale]);
    await crawlToKeepers(fake, ['--no-stasis-link']);
    await run(fake, crawler, 'big-1', copyArgs(fake, 'big-1'));

    assert.ok(copyArgs(fake, 'big-1').includes('--no-stasis-link'));
    assert.deepEqual(fake.world.ports.get(21), [stale], 'home published nothing');
    assert.equal(fake.world.execs.filter((e) => e.file === STASIS_SCRIPT).length, 0);
    assert.equal(fake.world.calls.filter(([name]) => name === 'setStasisLink').length, 0);
});

test('childArgs passes the stasis flags on to a copy', () => {
    assert.deepEqual(
        crawler.childArgs(['--no-stasis-link', '--keeper-port', 22, '--keeper-margin', 2, '--self-password', 'x'], 'y'),
        [
            '--no-stasis-link',
            '--keeper-port',
            22,
            '--keeper-margin',
            2,
            '--self-password',
            'y',
            '--crawler-version',
            CRAWLER_VERSION,
        ],
    );
});
