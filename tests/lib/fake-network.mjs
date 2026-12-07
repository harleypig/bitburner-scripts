// A small fake network and the `ns` calls lib/Server.js makes against it,
// with the game's own rules for them as of 3.0.2: an opener or nuke only
// works if its program is on home, nuke needs enough open ports, and the
// per-server getters that take a normal server throw for a hacknet server.

/**
 * @typedef {object} FakeHost
 * @property {string[]} links hosts this one connects to
 * @property {boolean} [rooted]
 * @property {number} [ports] open ports nuke needs
 * @property {number} [level] hacking level needed
 * @property {number} [maxRam]
 * @property {number} [usedRam]
 * @property {boolean} [hacknet]
 */

const openerCalls = ['brutessh', 'ftpcrack', 'relaysmtp', 'httpworm', 'sqlinject'];

const openerPrograms = ['BruteSSH.exe', 'FTPCrack.exe', 'relaySMTP.exe', 'HTTPWorm.exe', 'SQLInject.exe'];

/**
 * Returns the fake `ns` calls and the record of what was called.
 * @param {Record<string, FakeHost>} hosts mutated as servers are rooted
 * @param {string[]} programs program files on home
 */
export function fakeNetwork(hosts, programs = ['NUKE.exe']) {
    const calls = [];
    // The ports opened on each host; running an opener twice opens one port.
    const open = Object.fromEntries(Object.keys(hosts).map((h) => [h, new Set()]));

    const normal = (host) => {
        if (hosts[host].hacknet)
            throw new Error(`Cannot be executed on ${host}. The server must not be a hacknet server.`);
        return hosts[host];
    };

    const ns = {
        scan: (host) => hosts[host].links,
        hasRootAccess: (host) => Boolean(hosts[host].rooted),
        getServerMaxRam: (host) => hosts[host].maxRam ?? 0,
        getServerUsedRam: (host) => hosts[host].usedRam ?? 0,
        getServerNumPortsRequired: (host) => normal(host).ports ?? 0,
        getServerRequiredHackingLevel: (host) => normal(host).level ?? 1,
        fileExists: (file, host) => host === 'home' && programs.includes(file),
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

    return { ns, calls };
}
