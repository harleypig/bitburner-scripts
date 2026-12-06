// A deliberate type error. The type-check test expects the compiler to report
// it, which proves the check sees the game's API types and can fail.

/** @param {NS} ns */
export function main(ns) {
    ns.getServerMaxRam(12345);
}
