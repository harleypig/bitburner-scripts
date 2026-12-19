// Drives netmap.js's row building, auto-backdoor.js and lib/terminal.js under
// Node. The Terminal is a fake `document` holding a fake `#terminal-input`
// whose React handlers record what is typed; whether the real game reacts to
// them can only be seen in the game.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';

import { fakeNetwork } from './lib/fake-network.mjs';
import { repoDir } from './lib/game-source.mjs';

const netmap = await import(join(repoDir, 'bin', 'netmap.js'));
const { draw, networkRows, rootStatus } = netmap;
const autoBackdoor = await import(join(repoDir, 'workers', 'auto-backdoor.js'));
const { INSTANCE_POLICY, INSTANCE_VERSIONS_FILE, REFRESH_REQUEST_FILE, SNAPSHOT_FILE, SNAPSHOT_VERSION } = await import(
    join(repoDir, 'data', 'settings.js')
);
const { terminalState, typeCommand } = await import(join(repoDir, 'lib', 'terminal.js'));

/**
 * @param {Partial<import('../lib/snapshot.js').ServerRecord>} fields
 */
function record(fields) {
    return {
        parent: 'home',
        route: '',
        portsNeeded: 0,
        hackLevelNeeded: 1,
        maxMoney: 0,
        minSecurity: 1,
        maxRam: 0,
        rooted: false,
        backdoored: false,
        ours: false,
        ...fields,
    };
}

/** home ─ n00dles ─ CSEC, home ─ foodnstuff, home ─ pserv-0. */
function snapshot() {
    return {
        version: SNAPSHOT_VERSION,
        takenAt: 0,
        openers: ['BruteSSH.exe'],
        servers: [
            record({ hostname: 'home', parent: null, route: 'home', rooted: true, ours: true, maxRam: 8 }),
            record({ hostname: 'n00dles', route: 'home;connect n00dles', rooted: true, maxRam: 4, maxMoney: 70000 }),
            record({ hostname: 'foodnstuff', route: 'home;connect foodnstuff', portsNeeded: 1, hackLevelNeeded: 10 }),
            record({ hostname: 'pserv-0', route: 'home;connect pserv-0', rooted: true, ours: true, maxRam: 16 }),
            record({
                hostname: 'CSEC',
                parent: 'n00dles',
                route: 'home;connect n00dles;connect CSEC',
                portsNeeded: 3,
                hackLevelNeeded: 54,
            }),
        ],
    };
}

/**
 * Installs a fake Terminal input as the page's `document` for one test.
 * @param {import('node:test').TestContext} t
 * @param {object} opts
 * @param {boolean} [opts.present] whether the Terminal page is showing
 * @param {boolean} [opts.disabled]
 * @param {number} [opts.busyPolls] how many checks the input stays disabled after Enter
 */
function fakeTerminal(t, { present = true, disabled = false, busyPolls = 2 } = {}) {
    const typed = [];
    let busyLeft = 0;
    const input = {
        value: '',
        get disabled() {
            if (busyLeft > 0) {
                busyLeft--;
                return true;
            }
            return disabled;
        },
        __reactFiber$abc: {},
    };

    // As React 17 does outside its own events: onChange re-renders at once and
    // puts fresh handlers on the element, and Enter submits the value its own
    // render saw, not the DOM value (src/Terminal/ui/TerminalInput.tsx).
    const render = (value) => {
        input.__reactProps$abc = {
            onChange: ({ target }) => {
                assert.equal(target, input);
                render(target.value);
            },
            onKeyDown: ({ key }) => {
                if (key !== 'Enter' || value === '') return;
                typed.push(value);
                busyLeft = busyPolls;
            },
        };
    };

    render('');
    const page = { present };

    globalThis.document = { getElementById: (id) => (page.present && id === 'terminal-input' ? input : null) };
    t.after(() => {
        delete globalThis.document;
    });

    return { typed, page };
}

test('rows draw the tree like scan.js, home first and each server under its parent', () => {
    const rows = networkRows(snapshot(), 20);

    assert.deepEqual(
        rows.map((r) => r.tree + r.hostname),
        ['home', '┣ pserv-0', '┣ foodnstuff', '┗ n00dles', '  ┗ CSEC'],
    );

    const deeper = Object.fromEntries(networkRows(orderingSnapshot(), 1).map((r) => [r.hostname, r.tree]));

    assert.equal(deeper['fewer-1'], '┃ ┃ ┗ ', 'a bar continues past a sibling still to come');
});

test('each row says where an unrooted server stands, and shows no money, RAM or rooted word', () => {
    const rows = Object.fromEntries(networkRows(snapshot(), 20).map((r) => [r.hostname, r]));

    const facts = (host) => [rows[host].status, rows[host].level];

    assert.deepEqual(facts('n00dles'), [null, 1], 'a rooted server carries no status word');
    assert.deepEqual(facts('foodnstuff'), ['crack now', 10]);
    assert.deepEqual(facts('CSEC'), ['needs 2 more', 54]);
    assert.deepEqual(facts('pserv-0'), [null, null]);
    assert.deepEqual(facts('home'), [null, null]);
});

/** Runs `draw` with a fake React that records elements as plain objects. */
function drawn(t, rows) {
    const printed = [];

    globalThis.React = { createElement: (type, props, ...children) => ({ type, props, children }) };
    t.after(() => {
        delete globalThis.React;
    });

    draw({ printRaw: (node) => printed.push(node) }, rows);

    return Object.fromEntries(printed[0].children.map((line) => [line.props.key, line.children]));
}

test('only [backdoor] is the link; the space before it is outside', (t) => {
    const n00dles = drawn(t, networkRows(snapshot(), 20)).n00dles;
    const link = n00dles.find((part) => part?.children?.[0] === '[backdoor]');

    assert.ok(link, 'the link text is exactly [backdoor]');
    assert.equal(n00dles[n00dles.indexOf(link) - 1], '  ');
});

/** The test snapshot with CSEC rooted below its level and foodnstuff backdoored. */
function mixedSnapshot() {
    const snap = snapshot();

    for (const server of snap.servers) {
        if (server.hostname === 'CSEC') server.rooted = true;
        if (server.hostname === 'foodnstuff') Object.assign(server, { rooted: true, backdoored: true });
    }

    return snap;
}

/** The element in a drawn line whose only text is `[backdoor]`. */
const backdoorPart = (parts) => parts.find((part) => part?.children?.[0] === '[backdoor]');

test('every rooted name is bright green, whatever its backdoor, and an unrooted one keeps its green', (t) => {
    const lines = drawn(t, networkRows(mixedSnapshot(), 20));
    const nameColour = (host) => lines[host][1].props.style.color;

    assert.equal(nameColour('foodnstuff'), '#6f3', 'backdoored');
    assert.equal(nameColour('n00dles'), '#6f3', 'at its level');
    assert.equal(nameColour('CSEC'), '#6f3', 'below its level');
    assert.equal(nameColour('home'), '#6f3');

    const unrooted = drawn(t, networkRows(snapshot(), 20));

    assert.equal(unrooted.foodnstuff[1].props.style.color, '#080');
});

test('a rooted server below its level shows [backdoor] struck out and not clickable', (t) => {
    const csec = drawn(t, networkRows(mixedSnapshot(), 20)).CSEC;
    const part = backdoorPart(csec);

    assert.ok(part, 'the struck-out text is exactly [backdoor]');
    assert.equal(part.props.style.textDecoration, 'line-through');
    assert.equal(part.props.onClick, undefined);
    assert.notEqual(part.props.style.cursor, 'pointer');
    assert.equal(csec[csec.indexOf(part) - 1], '  ');
});

test('at its level the link is live, and once backdoored it is gone', (t) => {
    const lines = drawn(t, networkRows(mixedSnapshot(), 20));
    const live = backdoorPart(lines.n00dles);

    assert.equal(live.props.style.textDecoration, 'underline');
    assert.equal(typeof live.props.onClick, 'function');
    assert.equal(backdoorPart(lines.foodnstuff), undefined);
    assert.equal(backdoorPart(lines['pserv-0']), undefined);
    assert.equal(backdoorPart(lines.home), undefined);
});

/** Every string in a drawn element tree. */
const texts = (node) =>
    typeof node === 'string' ? [node] : node && typeof node === 'object' ? node.children.flatMap(texts) : [];

/** The element in a drawn line whose only text is a level in parentheses. */
const levelPart = (parts) => parts.find((part) => /^\(\d+\)$/.test(part?.children?.[0] ?? ''));

test('the level shows as (X) in red, after the status, until the server is backdoored', (t) => {
    const unrooted = drawn(t, networkRows(snapshot(), 20));
    const mixed = drawn(t, networkRows(mixedSnapshot(), 20));
    const level = (parts) => {
        const part = levelPart(parts);
        return part && [part.children[0], part.props.style.color];
    };

    assert.deepEqual(level(unrooted.foodnstuff), ['(10)', 'red'], 'unrooted');
    assert.deepEqual(level(mixed.CSEC), ['(54)', 'red'], 'rooted below its level');
    assert.deepEqual(level(mixed.n00dles), ['(1)', 'red'], 'rooted at its level');
    assert.equal(level(mixed.foodnstuff), undefined, 'backdoored');
    assert.equal(level(mixed.home), undefined);
    assert.equal(level(mixed['pserv-0']), undefined);

    const parts = unrooted.foodnstuff;

    assert.deepEqual(parts.slice(parts.indexOf(levelPart(parts)) - 2, parts.indexOf(levelPart(parts))), [
        '  crack now',
        '  ',
    ]);
});

test('no lvl or slash text is drawn', (t) => {
    const drawnText = [
        ...Object.values(drawn(t, networkRows(snapshot(), 20))),
        ...Object.values(drawn(t, networkRows(mixedSnapshot(), 20))),
    ]
        .flat()
        .flatMap(texts)
        .join('\n');

    assert.doesNotMatch(drawnText, /lvl|\//);
});

/**
 * Under home, one parent per sort key, each with two children that differ
 * only in that key, listed in the order a scan would return them. Every key
 * after the one under test favours the other child, and the scan order
 * favours the wrong one, so dropping the key flips the pair.
 */
function orderingSnapshot() {
    const servers = [record({ hostname: 'home', parent: null, rooted: true, ours: true })];
    const add = (hostname, parent, fields = {}) => servers.push(record({ hostname, parent, ...fields }));

    for (const parent of ['p-depth', 'p-conn', 'p-ours', 'p-name', 'p-tie']) add(parent, 'home');

    // Depth: zz-shallow has three leaves (depth 1, 4 connections), aa-deep a
    // chain of two (depth 2, 2 connections).
    add('aa-deep', 'p-depth');
    add('zz-shallow', 'p-depth');
    add('deep-1', 'aa-deep');
    add('deep-2', 'deep-1');
    for (const leaf of ['s-1', 's-2', 's-3']) add(leaf, 'zz-shallow');

    // Connections: both depth 1; aa-more has two leaves, zz-fewer one.
    add('aa-more', 'p-conn');
    add('zz-fewer', 'p-conn');
    add('more-1', 'aa-more');
    add('more-2', 'aa-more');
    add('fewer-1', 'zz-fewer');

    // Purchased: two leaves; zz-ours is bought by the player.
    add('aa-theirs', 'p-ours');
    add('zz-ours', 'p-ours', { ours: true, rooted: true });

    // Name: two leaves; only the first two characters count.
    add('bb-first-scanned', 'p-name');
    add('aa-second-scanned', 'p-name');

    // A full tie on every key, the first two characters included.
    add('cc-zulu', 'p-tie');
    add('cc-alpha', 'p-tie');

    return { version: SNAPSHOT_VERSION, takenAt: 0, openers: [], servers };
}

test('siblings are sorted as scan.js sorts them', () => {
    const order = networkRows(orderingSnapshot(), 1).map((row) => row.hostname);
    const before = (a, b) => order.indexOf(a) < order.indexOf(b);

    assert.ok(before('zz-shallow', 'aa-deep'), 'smaller sub-tree first');
    assert.ok(before('zz-fewer', 'aa-more'), 'fewer connections first');
    assert.ok(before('zz-ours', 'aa-theirs'), 'purchased first');
    assert.ok(before('aa-second-scanned', 'bb-first-scanned'), 'first two characters of the name');
    assert.ok(before('cc-zulu', 'cc-alpha'), 'a full tie keeps scan order');
});

test('the root status counts the openers still missing', () => {
    assert.equal(rootStatus(record({ rooted: true, portsNeeded: 5 }), 0), null);
    assert.equal(rootStatus(record({ portsNeeded: 2 }), 2), 'crack now');
    assert.equal(rootStatus(record({ portsNeeded: 5 }), 2), 'needs 3 more');
});

test('a backdoor link appears only where the game would accept a backdoor', () => {
    const rows = Object.fromEntries(networkRows(snapshot(), 20).map((r) => [r.hostname, r.backdoorCommand]));

    assert.deepEqual(rows, {
        home: null,
        n00dles: 'home;connect n00dles;backdoor',
        CSEC: null,
        foodnstuff: null,
        'pserv-0': null,
    });
});

test('the command submitted is the one typed, read from the handlers React re-rendered', (t) => {
    const { typed } = fakeTerminal(t);

    assert.equal(typeCommand('home;connect foodnstuff;backdoor;home'), true);
    assert.deepEqual(typed, ['home;connect foodnstuff;backdoor;home']);
});

test('typing goes through the input only when the Terminal is idle', (t) => {
    const { typed, page } = fakeTerminal(t, { busyPolls: 1 });

    assert.equal(terminalState(), 'idle');
    assert.equal(typeCommand('home;connect n00dles'), true);
    assert.equal(typeCommand('ls'), false, 'the input is disabled while the line runs');

    page.present = false;

    assert.equal(terminalState(), 'missing');
    assert.equal(typeCommand('ls'), false);
    assert.deepEqual(typed, ['home;connect n00dles']);
});

/**
 * Runs auto-backdoor.js once.
 * @param {object} opts
 * @param {object | null} [opts.snap] the snapshot on file; null for none
 * @param {number} [opts.hackLevel]
 */
async function runAutoBackdoor({ snap = snapshot(), hackLevel = 20 } = {}) {
    const files = snap === null ? {} : { [SNAPSHOT_FILE]: JSON.stringify(snap) };
    const { ns: networkNs } = fakeNetwork({}, [], { files, hackLevel });
    const printed = [];
    let sleeps = 0;
    const ns = {
        ...networkNs,
        getScriptName: () => 'workers/auto-backdoor.js',
        getHackTime: () => 4000,
        print: (msg) => printed.push(msg),
        sleep: async () => {
            sleeps++;
        },
    };

    await autoBackdoor.main(ns);

    return { printed, sleeps, refreshAsked: Boolean(files[REFRESH_REQUEST_FILE]) };
}

test('auto-backdoor types the route, backdoor and home, waits for the line, then asks for a refresh', async (t) => {
    const { typed } = fakeTerminal(t, { busyPolls: 3 });

    const { sleeps, refreshAsked } = await runAutoBackdoor();

    assert.deepEqual(typed, ['home;connect n00dles;backdoor;home']);
    assert.equal(sleeps, 4, 'three checks while busy, then idle');
    assert.equal(refreshAsked, true);
});

test('auto-backdoor keeps waiting while the Terminal page is away', async (t) => {
    const { typed } = fakeTerminal(t, { busyPolls: 0 });
    let lookups = 0;
    const realGet = globalThis.document.getElementById;

    // The first lookup is the typing; the next two find another page showing.
    globalThis.document.getElementById = (id) => (++lookups === 2 || lookups === 3 ? null : realGet(id));

    const { sleeps, refreshAsked } = await runAutoBackdoor();

    assert.equal(typed.length, 1);
    assert.equal(sleeps, 3, 'two checks find no Terminal, the third finds it idle');
    assert.equal(refreshAsked, true);
});

test('auto-backdoor gives up waiting at a quarter of the hack time plus a margin', async (t) => {
    fakeTerminal(t, { busyPolls: 1e9 });

    const { sleeps, refreshAsked } = await runAutoBackdoor();

    assert.equal(sleeps, (4000 / 4 + 5000) / 250);
    assert.equal(refreshAsked, true);
});

test('auto-backdoor types nothing into a busy or hidden Terminal', async (t) => {
    const { typed, page } = fakeTerminal(t, { disabled: true });

    const busy = await runAutoBackdoor();

    page.present = false;

    const hidden = await runAutoBackdoor();

    assert.deepEqual(typed, []);
    assert.equal(busy.refreshAsked || hidden.refreshAsked, false);
    assert.match(hidden.printed.at(-1), /Terminal is not showing or is busy/);
});

test('auto-backdoor does nothing without a snapshot or a target', async (t) => {
    const { typed } = fakeTerminal(t);

    const none = await runAutoBackdoor({ snap: null });
    const lowLevel = await runAutoBackdoor({ hackLevel: 0 });

    assert.deepEqual(typed, []);
    assert.match(none.printed[0], /no network snapshot/);
    assert.match(lowLevel.printed[0], /No server is ready/);
});

const stopMap = new Error('stop the map loop');

/**
 * Runs netmap.js's main until it returns, or until `loops` sleeps.
 * @param {import('node:test').TestContext} t
 * @param {object} opts
 * @param {object | null} [opts.snap] the snapshot on file; null for none
 * @param {boolean[]} [opts.window] whether its window shows, at each check
 *   after a sleep; past the end, as the last one
 * @param {number} [opts.loops]
 * @param {ProcessInfo[]} [opts.processes] running on home besides it
 */
async function runNetmap(t, { snap = snapshot(), window = [true], loops = 5, processes = [] } = {}) {
    const files = {
        [INSTANCE_VERSIONS_FILE]: JSON.stringify({ 'bin/netmap.js': INSTANCE_POLICY['bin/netmap.js'].version }),
    };

    if (snap !== null) files[SNAPSHOT_FILE] = JSON.stringify(snap);

    const self = { filename: 'bin/netmap.js', args: [], threads: 1, pid: 1, temporary: false };
    const printed = [];
    const terminal = [];
    const calls = [];
    let sleeps = 0;
    let checks = 0;

    globalThis.React = { createElement: (type, props, ...children) => ({ type, props, children }) };
    t.after(() => {
        delete globalThis.React;
    });

    // No scan, getServer or run: the map must start no scan.
    const ns = {
        args: [],
        pid: 1,
        getScriptName: () => 'bin/netmap.js',
        flags: (schema) => ({ ...Object.fromEntries(schema), _: [] }),
        read: (file) => files[file] ?? '',
        write: (file, data) => {
            files[file] = data;
        },
        ps: () => [...processes, self],
        kill: (pid) => {
            calls.push(['kill', pid]);
            return true;
        },
        disableLog: () => {},
        clearLog: () => printed.splice(0),
        print: (msg) => printed.push(msg),
        printRaw: () => {},
        tprint: (msg) => terminal.push(msg),
        getHackingLevel: () => 20,
        getRunningScript: () => {
            const shown = window[Math.min(checks, window.length - 1)];
            checks++;
            return { ...self, tailProperties: shown ? { x: 0, y: 0, width: 1, height: 1, minimized: false } : null };
        },
        ui: {
            openTail: () => calls.push(['openTail']),
            closeTail: (pid) => calls.push(['closeTail', pid]),
            setTailTitle: () => {},
            windowSize: () => [1920, 1080],
            resizeTail: () => {},
            moveTail: () => {},
        },
        sleep: async () => {
            sleeps++;
            if (sleeps === loops) throw stopMap;
        },
    };

    let returned = false;

    try {
        await netmap.main(ns);
        returned = true;
    } catch (error) {
        if (error !== stopMap) throw error;
    }

    return { returned, sleeps, checks, printed, terminal, calls, files };
}

test('the map stops once its window, seen open, is closed', async (t) => {
    const { returned, sleeps } = await runNetmap(t, { window: [true, true, false], loops: 10 });

    assert.equal(returned, true);
    assert.equal(sleeps, 3);
});

test('the map does not stop before its window has first been seen open', async (t) => {
    const late = await runNetmap(t, { window: [false, false, true, false], loops: 10 });

    assert.equal(late.returned, true, 'closed once it had shown');
    assert.equal(late.sleeps, 4);

    const never = await runNetmap(t, { window: [false], loops: 6 });

    assert.equal(never.returned, false, 'never shown, so never taken as closed');
});

test('the map keeps running while its window stays open', async (t) => {
    const { returned, checks } = await runNetmap(t, { window: [true], loops: 6 });

    assert.equal(returned, false);
    assert.equal(checks, 5);
});

test('a map started beside an open map of its version exits, and the open one keeps running', async (t) => {
    const open = { filename: 'bin/netmap.js', args: [], threads: 1, pid: 40, temporary: false };
    const { returned, calls, terminal } = await runNetmap(t, { processes: [open] });

    assert.equal(returned, true);
    assert.deepEqual(calls, [], 'killed nothing, and opened no window');
    assert.match(terminal.join('\n'), /already runs here \(pid 40\), so this copy exits/);
});

test('opening the map loads the snapshot on file and asks for no scan', async (t) => {
    const { printed, files } = await runNetmap(t, { loops: 1 });

    assert.match(printed[0], /^Snapshot taken \d+s ago; 1 port openers owned\.$/);
    assert.equal(files[REFRESH_REQUEST_FILE], undefined, 'no refresh request');
});

test('the map says when the network is completed, and only then', async (t) => {
    const completedLine = (printed) => printed.filter((line) => line.startsWith('Completed:'));

    const done = await runNetmap(t, { snap: { ...snapshot(), completed: true }, loops: 1 });

    assert.deepEqual(completedLine(done.printed), [
        'Completed: every server is rooted and backdoored. minder.js rescans only at its start, or when asked.',
    ]);

    for (const snap of [{ ...snapshot(), completed: false }, snapshot()]) {
        const open = await runNetmap(t, { snap, loops: 1 });

        assert.deepEqual(completedLine(open.printed), []);
    }
});
