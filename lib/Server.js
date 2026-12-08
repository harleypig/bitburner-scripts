// Network queries and cracking for a fresh game: no singularity, no source
// files, a small home. Every `ns` call here is cheap and direct, and the game
// charges each one to every script that imports this file, so nothing goes
// in here that an importer would not want to pay for. Name nothing after an
// `ns` function this file does not call: the game bills by name.

import { networkParents, ownedOpenerPrograms, runPortOpener } from '../lib/snapshot.js';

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
     * @param {string[]} [programs] port openers; defaults to the ones owned
     */
    canCrack(programs = ownedOpenerPrograms(this.#ns)) {
        return !this.isRooted() && programs.length >= this.portsNeeded();
    }

    /**
     * Opens every port it can and nukes, but only when that is enough for
     * root; a server that cannot be rooted yet is left untouched.
     * @param {string[]} [programs] port openers; defaults to the ones owned
     * @returns {boolean} true if this call rooted the server
     */
    crack(programs = ownedOpenerPrograms(this.#ns)) {
        if (!this.canCrack(programs)) return false;

        for (const program of programs) runPortOpener(this.#ns, program, this.hostname);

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
    return [...networkParents(ns).keys()].map((hostname) => new Server(ns, hostname));
}

//----------------------------------------------------------------------------
/**
 * Cracks every server on the network that can be cracked now.
 * @param {NS} ns
 * @returns {Server[]} the servers this call rooted
 */
export function crackNetwork(ns) {
    const programs = ownedOpenerPrograms(ns);

    return discoverNetwork(ns).filter((server) => server.crack(programs));
}
