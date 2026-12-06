/** @param {NS} ns */
export async function main(ns) {
  globalThis.webpack_require ?? globalThis.webpackChunkbitburner.push([[-1], {}, w => globalThis.webpack_require = w]);
  Object.keys(globalThis.webpack_require.m).forEach(k => Object.values(globalThis.webpack_require(k)).forEach(p => p?.toPage?.('Dev')));
}