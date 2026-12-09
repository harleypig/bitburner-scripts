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

const crawler = await import(join(repoDir, 'darknet-crawler.js'));
const loot = await import(join(repoDir, 'darknet-loot.js'));
const freeRam = await import(join(repoDir, 'darknet-free-ram.js'));
const minder = await import(join(repoDir, 'minder.js'));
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
} = await import(join(repoDir, 'lib', 'darknet.js'));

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
    return fake.world.execs.find((e) => e.file === 'darknet-crawler.js' && e.host === host && e.pid !== 0)?.args;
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

/** Darkweb, on home, links to `servers`, each a ZeroLogon with no password. */
function darkwebWith(servers, darkwebRam = DARKWEB_RAM) {
    const neighbours = Object.fromEntries(
        Object.entries(servers).map(([name, server]) => [
            name,
            { links: ['darkweb'], modelId: 'ZeroLogon', password: '', ...server },
        ]),
    );

    return fakeWithRam({
        darkweb: { links: Object.keys(servers), maxRam: darkwebRam, stationary: true },
        ...neighbours,
    });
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
    assert.ok(lines.at(-1).includes(`started ${CRAWLER_SCRIPT} on darkweb`), lines.at(-1));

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

test('stasis links, migration and backdoors stay off, and the storm seed on, unless their flag says otherwise', async () => {
    const quiet = darknet({ memoPrograms: ['STORM_SEED.exe'] });

    await crawlTwoHops(quiet);
    await run(quiet, crawler, 'memo-1', copyArgs(quiet, 'memo-1'));
    await run(quiet, loot, 'memo-1', ['--report-port', '20']);

    const quietFiles = quiet.world.execs.map((e) => e.file);

    assert.equal(quietFiles.includes(STASIS_SCRIPT), false);
    assert.equal(quietFiles.includes(MIGRATE_SCRIPT), false);
    assert.equal(quiet.world.execs.find((e) => e.file === LOOT_SCRIPT).args.includes('--no-storm-seed'), false);
    assert.ok(quiet.world.calls.some(([name]) => name === 'unleashStormSeed'));

    // Set, each one is seen to act, so the checks above can fail.
    const loud = darknet({ memoPrograms: ['STORM_SEED.exe'] });
    const flags = ['--stasis-link', '--migrate', '--no-storm-seed', '--backdoor'];
    const home = await run(loud, crawler, 'home', flags);

    await run(loud, crawler, 'darkweb', copyArgs(loud, 'darkweb'));
    await run(loud, crawler, 'memo-1', copyArgs(loud, 'memo-1'));

    const lootExec = loud.world.execs.find((e) => e.file === LOOT_SCRIPT);

    await run(loud, loot, 'memo-1', lootExec.args);

    assert.ok(loud.world.execs.some((e) => e.file === STASIS_SCRIPT && e.host === 'memo-1'));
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

    return runs.filter((script) => script !== 'refresh-network.js');
}

test('minder launches the crawler only once DarkscapeNavigator.exe is on home and its darknet flag is on', async () => {
    assert.deepEqual(await minderLaunches(), [], 'no navigator');

    assert.deepEqual(await minderLaunches({ programs: ['DarkscapeNavigator.exe'] }), ['darknet-crawler.js']);

    assert.deepEqual(
        await minderLaunches({
            programs: ['DarkscapeNavigator.exe'],
            files: { 'minder.js.config.txt': JSON.stringify({ darknet: false }) },
        }),
        [],
        'darknet switched off',
    );
});
