// Network queries and cracking for a fresh game: no singularity, no source
// files, a small home. Every `ns` call here is cheap and direct, and the game
// charges each one to every script that imports this file, so nothing goes
// in here that an importer would not want to pay for. Name nothing after an
// `ns` function this file does not call: the game bills by name.

/**
 * A port-opening program and the call that runs it.
 * @typedef {{program: string, openPort: (ns: NS, host: string) => boolean}} PortOpener
 */

/** @type {PortOpener[]} */
const PORT_OPENERS = [
    { program: 'BruteSSH.exe', openPort: (ns, host) => ns.brutessh(host) },
    { program: 'FTPCrack.exe', openPort: (ns, host) => ns.ftpcrack(host) },
    { program: 'relaySMTP.exe', openPort: (ns, host) => ns.relaysmtp(host) },
    { program: 'HTTPWorm.exe', openPort: (ns, host) => ns.httpworm(host) },
    { program: 'SQLInject.exe', openPort: (ns, host) => ns.sqlinject(host) },
];

//----------------------------------------------------------------------------
/**
 * The port openers the player has on home.
 * @param {NS} ns
 * @returns {PortOpener[]}
 */
export function ownedPortOpeners(ns) {
    return PORT_OPENERS.filter((opener) => ns.fileExists(opener.program, 'home'));
}

//----------------------------------------------------------------------------
/** One server on the network. Every query asks the game afresh. */
export class Server {
    /** @type {NS} */
    #ns;

    /**
     * @param {NS} ns
     * @param {string} hostname
     */
    constructor(ns, hostname) {
        this.#ns = ns;
        this.hostname = hostname;
    }

    isRooted() {
        return this.#ns.hasRootAccess(this.hostname);
    }

    maxRamGb() {
        return this.#ns.getServerMaxRam(this.hostname);
    }

    usedRamGb() {
        return this.#ns.getServerUsedRam(this.hostname);
    }

    freeRamGb() {
        return this.maxRamGb() - this.usedRamGb();
    }

    /** Throws for a hacknet server, which is always rooted. */
    portsNeeded() {
        return this.#ns.getServerNumPortsRequired(this.hostname);
    }

    /** Throws for a hacknet server. Nuking does not depend on it. */
    hackLevelNeeded() {
        return this.#ns.getServerRequiredHackingLevel(this.hostname);
    }

    /**
     * Whether `crack` would root this server now.
     * @param {PortOpener[]} [openers] defaults to the ones the player owns
     */
    canCrack(openers = ownedPortOpeners(this.#ns)) {
        return !this.isRooted() && openers.length >= this.portsNeeded();
    }

    /**
     * Opens every port it can and nukes, but only when that is enough for
     * root; a server that cannot be rooted yet is left untouched.
     * @param {PortOpener[]} [openers] defaults to the ones the player owns
     * @returns {boolean} true if this call rooted the server
     */
    crack(openers = ownedPortOpeners(this.#ns)) {
        if (!this.canCrack(openers)) return false;

        for (const opener of openers) opener.openPort(this.#ns, this.hostname);

        return this.#ns.nuke(this.hostname);
    }
}

//----------------------------------------------------------------------------
/**
 * Every server reachable from home, home first.
 * @param {NS} ns
 * @returns {Server[]}
 */
export function discoverNetwork(ns) {
    const found = ['home'];

    for (let i = 0; i < found.length; i++)
        for (const neighbour of ns.scan(found[i])) if (!found.includes(neighbour)) found.push(neighbour);

    return found.map((hostname) => new Server(ns, hostname));
}

//----------------------------------------------------------------------------
/**
 * Cracks every server on the network that can be cracked now.
 * @param {NS} ns
 * @returns {Server[]} the servers this call rooted
 */
export function crackNetwork(ns) {
    const openers = ownedPortOpeners(ns);

    return discoverNetwork(ns).filter((server) => server.crack(openers));
}
