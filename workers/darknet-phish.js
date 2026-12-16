// Runs phishing attacks from the darknet server it is on, for as long as it
// lives. darknet-crawler.js starts it with as many threads as the spare RAM
// holds; money and the chance of a .cache file scale with threads.

/** @param {NS} ns */
export async function main(ns) {
    ns.disableLog('ALL');

    while (true) await ns.dnet.phishingAttack();
}
