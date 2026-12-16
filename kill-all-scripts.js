import { scanAllServers } from './helpers.js'
import { readDetails } from './lib/darknet.js'

// the purpose of cascade kill is to kill all scripts running on any server in the game
// but saving the host that you run it on for last (so that it doesn't kill itself prematurely)
/** @param {NS} ns **/
export async function main(ns) {
    var startingNode = ns.getHostname();
    const serverList = scanAllServers(ns);

    // Darknet servers never show in a scan, so take the ones the darknet
    // crawler has seen. One the darknet has since deleted no longer exists,
    // and naming it would throw.
    for (const server of Object.keys(readDetails(ns)?.servers ?? {}))
        if (!serverList.includes(server) && ns.serverExists(server))
            serverList.push(server);

    // Send the kill command to all servers
    for (const server of serverList) {
        // skip if this host, we save it for last
        if (server == startingNode)
            continue;

        // skip if not running anything
        if (ns.ps(server).length === 0)
            continue;

        // kill all scripts
        ns.killall(server);
    }

    // Remove the .js files from every server but this one
    for (const server of serverList) {
        // skip if this host, we save it for last
        if (server == startingNode)
            continue;
        // Remove script files the daemon would have copied over (in case we update the source)
        for (let file of ns.ls(server, '.js'))
            ns.rm(file, server)
    }

    // wait to kill these. This kills itself, obviously.
    ns.killall(startingNode);
}