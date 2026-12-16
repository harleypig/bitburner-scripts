// A small fake darknet and the `ns` calls the darknet scripts make against
// it, with the game's rules as of 3.0.2 that the scripts rely on: probe and
// authenticate reach only directly connected servers, a session belongs to
// one PID, scp and exec onto a darknet server need a session, darkweb always
// counts as authenticated, failed attempts are logged as JSON for heartbleed,
// an offline server (one the darknet deleted) answers getServerDetails with
// isOnline false, a hostname the game does not know makes it throw
// (src/Netscript/NetscriptHelpers.tsx getServer), and an empty port reads
// as 'NULL PORT DATA'. Ports are global and numbered. A
// stasis link is set only on the server the script runs on, and linking
// fails at the limit (src/DarkNet/effects/effects.ts). Blocked RAM counts
// as used RAM (src/DarkNet/effects/ramblock.ts), and exec refuses a script
// whose RAM does not fit, as the game does. getScriptRam answers 0 for a
// script that is not on the server, and exec throws on a thread count that
// is not a positive whole number, as the game does.
import { DarknetResponseCode, ProgramName } from './game-enums.mjs';

/**
 * @typedef {object} FakeDarknetServer
 * @property {string[]} links
 * @property {string} [password]
 * @property {string} [modelId]
 * @property {string} [hint]
 * @property {string} [data]
 * @property {boolean} [offline] getServerDetails reports it offline
 * @property {boolean} [dropsOnAuth] goes offline while an attempt is in flight
 * @property {number} [maxRam]
 * @property {number} [usedRam]
 * @property {number} [blockedRam]
 * @property {string[]} [caches]
 * @property {boolean} [stationary]
 * @property {string[]} [programs]
 */

export const stop = new Error('stop the script loop');

/** What a script missing from the `ram` option costs, in GB. */
const DEFAULT_SCRIPT_RAM = 4;

/**
 * Parses args the way the game's ns.flags does (the `arg` library): a
 * boolean takes no value, any other flag takes the next argument.
 */
function parseFlags(schema, args) {
    const options = Object.fromEntries(schema);
    const rest = [];

    for (let i = 0; i < args.length; i++) {
        const name = typeof args[i] === 'string' && args[i].startsWith('--') ? args[i].slice(2) : null;

        if (name === null || !(name in options)) {
            rest.push(args[i]);
            continue;
        }

        const fallback = schema.find(([key]) => key === name)[1];

        if (typeof fallback === 'boolean') options[name] = true;
        else options[name] = typeof fallback === 'number' ? Number(args[++i]) : String(args[++i]);
    }

    return { ...options, _: rest };
}

/**
 * @param {Record<string, FakeDarknetServer>} servers darkweb and the rest; home is added
 * @param {object} [opts]
 * @param {Record<string, Record<string, string>>} [opts.files] text files per host
 * @param {string[]} [opts.homePrograms]
 * @param {Record<string, number>} [opts.ram] GB per thread of each script; others cost DEFAULT_SCRIPT_RAM
 * @param {number} [opts.stasisLimit] getStasisLinkLimit; 1 or more in game
 * @param {string[]} [opts.linked] servers that start with a stasis link
 */
export function fakeDarknet(servers, { files = {}, homePrograms = [], ram = {}, stasisLimit = 1, linked = [] } = {}) {
    const world = {
        servers: { home: { links: ['darkweb'], maxRam: 64, programs: homePrograms }, ...servers },
        files: { home: {}, ...files },
        logs: {},
        sessions: new Set(),
        processes: [],
        execs: [],
        kills: [],
        scps: [],
        attempts: [],
        calls: [],
        ports: new Map(),
        linked: new Set(linked),
        stasisLimit,
        nextPid: 2,
    };

    for (const name of Object.keys(world.servers)) {
        world.files[name] ??= {};
        world.logs[name] = [];
    }

    const server = (name) => world.servers[name];

    const darknetServer = (name) => name !== 'home' && server(name) !== undefined && !server(name).offline;

    const scriptRam = (file) => ram[file] ?? DEFAULT_SCRIPT_RAM;

    const usedRam = (name) =>
        (server(name)?.usedRam ?? 0) +
        (server(name)?.blockedRam ?? 0) +
        world.processes.filter((p) => p.host === name).reduce((sum, p) => sum + scriptRam(p.filename) * p.threads, 0);

    /**
     * The `ns` one process sees.
     * @param {string} host
     * @param {(string | number | boolean)[]} args
     * @param {object} [hooks]
     * @param {number} [hooks.loops] the sleep that ends the run
     * @param {string} [hooks.script]
     */
    const nsFor = (host, args = [], { loops = 1, script = 'bin/darknet-crawler.js' } = {}) => {
        const pid = world.nextPid++;
        const printed = [];
        let sleeps = 0;

        const hasSession = (target) => target === 'darkweb' || world.sessions.has(`${pid}:${target}`);
        const queue = (port) => {
            if (!world.ports.has(port)) world.ports.set(port, []);
            return world.ports.get(port);
        };
        const connected = (target) => target === host || (server(host).links ?? []).includes(target);

        const ns = {
            enums: { DarknetResponseCode, ProgramName },
            pid,
            args,
            printed,
            getHostname: () => host,
            getScriptName: () => script,
            flags: (schema) => parseFlags(schema, args),
            disableLog: () => {},
            enableLog: () => {},
            getScriptLogs: () => [...printed],
            print: (message) => printed.push(message),
            tprint: (message) => printed.push(message),
            toast: () => {},
            read: (file) => world.files[host][file] ?? '',
            write: (file, data, mode) => {
                world.files[host][file] = mode === 'a' ? (world.files[host][file] ?? '') + data : data;
            },
            ls: (target, substring = '') =>
                [
                    ...Object.keys(world.files[target] ?? {}),
                    ...(server(target).caches ?? []),
                    ...(server(target).programs ?? []),
                ].filter((file) => file.includes(substring)),
            fileExists: (file, target) =>
                world.files[target]?.[file] !== undefined || (server(target)?.programs ?? []).includes(file),
            ps: (target) => world.processes.filter((p) => p.host === target),
            getServerMaxRam: (target) => server(target)?.maxRam ?? 0,
            getServerUsedRam: (target) => usedRam(target),
            getScriptRam: (file, target = host) => (world.files[target]?.[file] === undefined ? 0 : scriptRam(file)),
            sleep: async () => {
                sleeps++;
                if (sleeps >= loops) throw stop;
            },
            scp: (list, destination, source = host) => {
                if (destination !== 'home' && !hasSession(destination)) return false;
                let all = true;
                for (const file of [list].flat()) {
                    const content = world.files[source]?.[file];
                    if (content === undefined) all = false;
                    else world.files[destination][file] = content;
                }
                world.scps.push({ from: host, destination, source, files: [list].flat() });
                return all;
            },
            exec: (file, target, options, ...execArgs) => {
                const threads = typeof options === 'number' ? options : (options?.threads ?? 1);
                if (!Number.isInteger(threads) || threads < 1)
                    throw new TypeError(`exec: RunOptions.threads must be a positive integer, was ${threads}`);
                const record = { from: host, file, host: target, threads, args: execArgs, pid: 0 };
                world.execs.push(record);
                if (target !== host && (!hasSession(target) || !connected(target))) return 0;
                if (world.files[target][file] === undefined) return 0;
                const duplicate = world.processes.some(
                    (p) => p.host === target && p.filename === file && p.args.join() === execArgs.join(),
                );
                if (options?.preventDuplicates && duplicate) return 0;
                if (scriptRam(file) * threads > (server(target)?.maxRam ?? 0) - usedRam(target)) return 0;
                record.pid = world.nextPid++;
                world.processes.push({ host: target, filename: file, args: execArgs, pid: record.pid, threads });
                return record.pid;
            },
            kill: (killPid) => {
                const before = world.processes.length;
                world.processes = world.processes.filter((p) => p.pid !== killPid);
                world.kills.push({ from: host, pid: killPid });
                return world.processes.length < before;
            },
            port: {
                write: (port, data) => {
                    queue(port).push(data);
                    return null;
                },
                read: (port) => (queue(port).length > 0 ? queue(port).shift() : 'NULL PORT DATA'),
                peek: (port) => (queue(port).length > 0 ? queue(port)[0] : 'NULL PORT DATA'),
                clear: (port) => {
                    world.ports.set(port, []);
                },
            },
            dnet: {
                probe: () => [...(server(host).links ?? [])],
                getServerDetails: (target = host) => {
                    const s = server(target);
                    if (s === undefined) throw new Error(`Invalid host: '${target}'`);
                    if (!darknetServer(target)) return { isOnline: false, modelId: '', passwordLength: -1 };
                    return {
                        isOnline: true,
                        isConnectedToCurrentServer: connected(target),
                        hasSession: hasSession(target),
                        modelId: s.modelId ?? 'ZeroLogon',
                        passwordHint: s.hint ?? '',
                        data: s.data ?? '',
                        logTrafficInterval: -1,
                        passwordLength: (s.password ?? '').length,
                        passwordFormat: /^\d*$/.test(s.password ?? '') ? 'numeric' : 'alphanumeric',
                        blockedRam: s.blockedRam ?? 0,
                        difficulty: 1,
                        depth: 1,
                        requiredCharismaSkill: 0,
                        isStationary: Boolean(s.stationary),
                    };
                },
                authenticate: async (target, password) => {
                    world.attempts.push({ from: host, target, password });
                    if (!connected(target)) return { success: false, code: 351, message: 'Direct Connection Required' };
                    if (server(target)?.dropsOnAuth) server(target).offline = true;
                    if (!darknetServer(target)) return { success: false, code: 404, message: 'Not Found' };
                    const s = server(target);
                    if (password === (s.password ?? '')) {
                        s.rooted = true;
                        world.sessions.add(`${pid}:${target}`);
                        return { success: true, code: 200, message: 'Success' };
                    }
                    const entry = { code: 401, message: s.hint ?? '', data: s.data, passwordAttempted: password };
                    world.logs[target].unshift(JSON.stringify(entry));
                    return { success: false, code: 401, message: 'Unauthorized' };
                },
                heartbleed: async (target, options = {}) => {
                    world.calls.push(['heartbleed', target]);
                    if (!connected(target) || !darknetServer(target))
                        return { success: false, code: 404, message: 'Not Found', logs: [] };
                    return {
                        success: true,
                        code: 200,
                        message: 'Success',
                        logs: world.logs[target].slice(0, options.logsToCapture ?? 1),
                    };
                },
                connectToSession: (target, password) => {
                    world.calls.push(['connectToSession', target]);
                    const s = server(target);
                    if (!darknetServer(target) || !s.rooted || password !== (s.password ?? ''))
                        return { success: false, code: 401, message: 'Unauthorized' };
                    world.sessions.add(`${pid}:${target}`);
                    return { success: true, code: 200, message: 'Success' };
                },
                openCache: (file) => {
                    world.calls.push(['openCache', host, file]);
                    server(host).caches = server(host).caches.filter((c) => c !== file);
                    return { success: true, message: `opened ${file}` };
                },
                memoryReallocation: async (target) => {
                    world.calls.push(['memoryReallocation', target, host]);
                    if (!connected(target)) return { success: false, code: 351, message: 'Direct Connection Required' };
                    const s = server(target);
                    if ((s.blockedRam ?? 0) <= 0) return { success: false, code: 454, message: 'No RAM' };
                    s.blockedRam = Math.max(0, s.blockedRam - 4);
                    if (s.blockedRam === 0) s.caches = [...(s.caches ?? []), 'left_behind.cache'];
                    return { success: true, code: 200, message: 'Success' };
                },
                unleashStormSeed: () => {
                    world.calls.push(['unleashStormSeed', host]);
                    server(host).programs = (server(host).programs ?? []).filter((p) => p !== 'STORM_SEED.exe');
                    return { success: true, code: 200, message: 'Success' };
                },
                phishingAttack: async () => {
                    world.calls.push(['phishingAttack', host]);
                    return { success: true, code: 200, message: 'Success' };
                },
                setStasisLink: async (shouldLink = true) => {
                    world.calls.push(['setStasisLink', host, shouldLink]);
                    if (shouldLink && world.linked.size >= world.stasisLimit)
                        return { success: false, code: 453, message: 'Stasis Link Limit Reached' };
                    if (shouldLink) world.linked.add(host);
                    else world.linked.delete(host);
                    return { success: true, code: 200, message: 'Success' };
                },
                getStasisLinkLimit: () => world.stasisLimit,
                getStasisLinkedServers: () => [...world.linked],
                induceServerMigration: async (target) => {
                    world.calls.push(['induceServerMigration', target]);
                    return { success: true, code: 200, message: 'Success', progress: 1 };
                },
            },
        };

        // A process exec started is the one this run plays, so its RAM is
        // counted once.
        const started = world.processes.find(
            (p) => p.host === host && p.filename === script && p.args.join() === args.join() && !p.live,
        );

        if (started) {
            started.live = true;
            ns.pid = started.pid;
        } else world.processes.push({ host, filename: script, args, pid, threads: 1, live: true });

        return ns;
    };

    return { world, nsFor };
}
