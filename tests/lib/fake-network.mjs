// A small fake network, a file system, and the `ns` calls our network
// scripts make against them, with the game's own rules as of 3.0.2: an
// opener or nuke only works if its program is on home, nuke needs enough
// open ports, the per-server getters that take a normal server throw for a
// hacknet server, and reading a missing file returns ''. ns.enums.ProgramName
// is the game's own enum, read from its source.
import { build } from 'esbuild';

import { gameSourceDir } from './game-source.mjs';

/** The game's CompletedProgramName, which ns.enums.ProgramName is at runtime. */
async function loadProgramName() {
    const result = await build({
        entryPoints: [`${gameSourceDir()}/src/Programs/Enums.ts`],
        bundle: true,
        format: 'esm',
        platform: 'node',
        write: false,
        logLevel: 'silent',
    });
    const bundle = Buffer.from(result.outputFiles[0].contents).toString('base64');

    return (await import(`data:text/javascript;base64,${bundle}`)).CompletedProgramName;
}

const ProgramName = await loadProgramName();

/**
 * @typedef {object} FakeHost
 * @property {string[]} links hosts this one connects to
 * @property {boolean} [rooted]
 * @property {number} [ports] open ports nuke needs
 * @property {number} [level] hacking level needed
 * @property {number} [maxRam]
 * @property {number} [usedRam]
 * @property {boolean} [hacknet]
 * @property {boolean} [ours] bought by the player
 * @property {boolean} [backdoored]
 * @property {number} [money] max money
 * @property {number} [security] min security
 */

const openerCalls = ['brutessh', 'ftpcrack', 'relaysmtp', 'httpworm', 'sqlinject'];

const openerPrograms = ['BruteSSH.exe', 'FTPCrack.exe', 'relaySMTP.exe', 'HTTPWorm.exe', 'SQLInject.exe'];

/**
 * Returns the fake `ns` calls, the record of what was called, and the files.
 * @param {Record<string, FakeHost>} hosts mutated as servers are rooted
 * @param {string[]} programs program files on home
 * @param {object} [opts]
 * @param {number} [opts.hackLevel]
 * @param {Record<string, string>} [opts.files] text files on home
 */
export function fakeNetwork(hosts, programs = ['NUKE.exe'], { hackLevel = 1, files = {} } = {}) {
    const calls = [];
    // The ports opened on each host; running an opener twice opens one port.
    const open = Object.fromEntries(Object.keys(hosts).map((h) => [h, new Set()]));

    const normal = (host) => {
        if (hosts[host].hacknet)
            throw new Error(`Cannot be executed on ${host}. The server must not be a hacknet server.`);
        return hosts[host];
    };

    const ns = {
        enums: { ProgramName },
        scan: (host) => hosts[host].links,
        hasRootAccess: (host) => Boolean(hosts[host].rooted),
        getServerMaxRam: (host) => hosts[host].maxRam ?? 0,
        getServerUsedRam: (host) => hosts[host].usedRam ?? 0,
        getServerNumPortsRequired: (host) => normal(host).ports ?? 0,
        getServerRequiredHackingLevel: (host) => normal(host).level ?? 1,
        fileExists: (file, host) => host === 'home' && programs.includes(file),
        getHackingLevel: () => hackLevel,
        read: (file) => files[file] ?? '',
        write: (file, data, mode) => {
            files[file] = mode === 'a' ? (files[file] ?? '') + data : data;
        },
        getServer: (host) => {
            const h = hosts[host];
            const normalOnly = h.hacknet
                ? {}
                : {
                      backdoorInstalled: Boolean(h.backdoored),
                      numOpenPortsRequired: h.ports ?? 0,
                      requiredHackingSkill: h.level ?? 1,
                      moneyMax: h.money ?? 0,
                      minDifficulty: h.security ?? 1,
                  };
            return {
                hostname: host,
                hasAdminRights: Boolean(h.rooted),
                maxRam: h.maxRam ?? 0,
                purchasedByPlayer: Boolean(h.ours || h.hacknet),
                ...normalOnly,
            };
        },
        nuke: (host) => {
            calls.push(['nuke', host]);
            const server = normal(host);
            if (server.rooted) return true;
            if (!programs.includes('NUKE.exe') || open[host].size < (server.ports ?? 0)) return false;
            server.rooted = true;
            return true;
        },
    };

    openerCalls.forEach((name, i) => {
        ns[name] = (host) => {
            calls.push([name, host]);
            normal(host);
            if (!programs.includes(openerPrograms[i])) return false;
            open[host].add(name);
            return true;
        };
    });

    return { ns, calls, files };
}
