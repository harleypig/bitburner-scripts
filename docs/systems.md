# Game systems and what a script needs to use them

The major systems of Bitburner **3.0.2**, the script API for each, where it
sits in the game's sidebar, and what has to be true before a script can use
it. The game's source at tag `v3.0.2` is the authority for every requirement
here; the files are named in [Where these come from](#where-these-come-from).

The requirement column uses three labels:

- **Core**: available to scripts from the start of any BitNode.
- **Source-File**: the API needs that Source-File, or being in that BitNode.
  Being in BitNode N counts as owning Source-File N for this check
  (`canAccessBitNodeFeature` in `src/BitNode/BitNodeUtils.ts`), with the
  exceptions noted below.
- **Workaround**: no API covers it, or the API is locked, so a script in
  this repository drives the game's interface instead.

Where something else is needed as well (a purchase, a program on home,
joining something first), it is named beside the label and explained in the
notes.

## The table

| System | Script API | Sidebar entry | Needs |
|---|---|---|---|
| Hacking servers (hack, grow, weaken, scan, root) | core `ns` functions | Terminal, Active Scripts | Core; backdoors need SF4, or a workaround |
| Scripts and files, ports | core `ns`, `ns.port` | Script Editor, Active Scripts | Core |
| Programs (port openers and the rest) | `ns.singularity` (`purchaseProgram`, `createProgram`) | Create Program | Source-File 4; buying also needs a TOR router |
| Formulas | `ns.formulas` | none | Core + `Formulas.exe` on home |
| Purchased servers | `ns.cloud` | none; bought at a tech store in a city | Core |
| Hacknet nodes and hash servers | `ns.hacknet` | Hacknet | Core; hash servers need Source-File 9 |
| Coding contracts | `ns.codingcontract` | none; files found on servers | Core |
| Player work: factions, companies, crime, study, gym | `ns.singularity` | Factions, Job, City | Source-File 4 |
| Augmentations, installs, BitNode destruction | `ns.singularity` | Augmentations | Source-File 4 |
| Grafting | `ns.grafting` | Grafting | Source-File 10 + being in New Tokyo to graft |
| Travel and locations | `ns.singularity` | City, Travel | Source-File 4, or a workaround |
| Stock market | `ns.stock` | Stock Market | Core + purchases; shorts and orders need Source-File 8 |
| Gangs | `ns.gang` | Gang | Source-File 2 + karma + a gang faction |
| Sleeves | `ns.sleeve` | Sleeves | Source-File 10 |
| Bladeburner | `ns.bladeburner` | Bladeburner | Source-File 6 or 7 + joining the division |
| Corporation | `ns.corporation` | Corporation | Source-File 3 + money + API unlocks |
| Stanek's Gift | `ns.stanek` | Stanek's Gift | Source-File 13 + accepting the gift |
| IPvGO | `ns.go` | IPvGO | Core; `ns.go.cheat` needs Source-File 14.2 |
| Darknet | `ns.dnet` | DarkNet | Core + `DarkscapeNavigator.exe`, or Source-File 15 |
| Infiltration | `ns.infiltration` (information only) | none; started from a company location | Core for information; playing it is a workaround nobody here has |
| Casino | none | none; a location in Aevum | Workaround (`casino.js`) |

## Notes on the requirements

### Singularity (Source-File 4)

Every `ns.singularity` function throws without Source-File 4 or being in
BitNode-4 (`checkSingularityAccess` in `src/Netscript/NetscriptHelpers.tsx`).
Owning the Source-File is not the end of it: outside BitNode-4 each function
costs more RAM at the lower levels (`SF4Cost` in
`src/Netscript/RamCostGenerator.ts`).

| Where | RAM cost |
|---|---|
| In BitNode-4 | 1x |
| Source-File 4.1 | 16x |
| Source-File 4.2 | 4x |
| Source-File 4.3 | 1x |

Singularity covers `connect` and `installBackdoor`, so a backdoor is a
Singularity action even though the rest of hacking is core. Buying a
program through `purchaseProgram` also needs a TOR router, which
`purchaseTor` buys for $200k.

### Formulas.exe (Source-File 5)

`ns.formulas` throws unless `Formulas.exe` is on home. It costs $5b on the
dark web, and Source-File 5 (or being in BitNode-5) puts it on home at every
reset. Source-File 5 also unlocks `ns.getBitNodeMultipliers`.

### Hash servers (Source-File 9)

`ns.hacknet` is core. With Source-File 9, or in BitNode-9, hacknet nodes are
hash servers instead, unless the BitNode's options disable them
(`hasHacknetServers` in `src/Hacknet/HacknetHelpers.tsx`).

### Stock market (Source-File 8 for shorts and orders)

`ns.stock` is core, and its own `purchaseWseAccount`, `purchaseTixApi`,
`purchase4SMarketData` and `purchase4SMarketDataTixApi` buy the access it
needs, so no Singularity is involved. Base prices: WSE account $200m, TIX
API $5b, 4S data $1b, 4S TIX API $25b; the 4S prices scale with the
BitNode.

- Most functions need the TIX API.
- `getForecast` and `getVolatility` need the 4S TIX API.
- `buyShort` and `sellShort` need Source-File 8.2 or BitNode-8.
- `placeOrder`, `cancelOrder` and `getOrders` need Source-File 8.3 or
  BitNode-8.
- Source-File 8 at any level, or BitNode-8, grants the WSE account and the
  TIX API at every reset.

### Gangs (Source-File 2)

`ns.gang.createGang` is the way in. Outside BitNode-2 it needs Source-File 2
and karma at or below -54,000; in BitNode-2 there is no karma requirement.
Either way the player must already be a member of one of the gang factions.
Every other `ns.gang` function throws until a gang exists.

### Corporation (Source-File 3)

`ns.corporation.createCorporation` needs Source-File 3 or BitNode-3. A
self-funded corporation costs $150b; only in BitNode-3 can it be started on
seed money instead. Some BitNodes disable corporations.

The Warehouse API and Office API are corporation unlocks at $50b each, and
most `ns.corporation` functions throw without them. A corporation started
in BitNode-3, or with Source-File 3.3, has both from the start.

### Sleeves and grafting (Source-File 10)

`ns.sleeve` and `ns.grafting` need Source-File 10 or BitNode-10.

- **Sleeves.** Source-File 10 gives one sleeve per level and BitNode-10 one
  more, up to three. The Covenant sells up to five more and sells memory
  upgrades, in BitNode-10 only, both in its faction page and through
  `ns.sleeve.purchaseSleeve` and `ns.sleeve.upgradeMemory`, which also work
  only in BitNode-10.
- **Grafting.** `ns.grafting.graftAugmentation` throws unless the player is
  in New Tokyo, so a script without Singularity travel cannot get there.

### Bladeburner (Source-File 6 or 7)

Either Source-File unlocks both the division and its API; so does being in
BitNode-6 or BitNode-7. Every function throws until the player has joined
the division, which `ns.bladeburner.joinBladeburnerDivision` does once
strength, defense, dexterity and agility are 100 or more. Some BitNodes
disable Bladeburner.

### Stanek's Gift (Source-File 13)

`ns.stanek` throws until Stanek's Gift is installed. `ns.stanek.acceptGift`
installs it and joins the Church of the Machine God, but only with
Source-File 13 or in BitNode-13, and only while no augmentation other than
NeuroFlux Governor has been bought or installed. The Church is in
Chongqing.

### IPvGO (Source-File 14.2 for cheats)

`ns.go` is core. `ns.go.cheat` needs Source-File 14.2, or Source-File 14.1
while in BitNode-14 (`checkCheatApiAccess` in
`src/Go/effects/netscriptGoImplementation.ts`). This is the one place where
being in the BitNode is not enough on its own.

### Darknet (Source-File 15)

`ns.dnet` needs Source-File 15, BitNode-15, or `DarkscapeNavigator.exe` on
home (`hasDarknetAccess` in `src/DarkNet/utils/darknetAuthUtils.ts`). The
program costs $50m from the dark web, by hand or through
`ns.singularity.purchaseProgram`, and $30m at a location in Chongqing that
has no API. Source-File 15 or BitNode-15 puts it on home at every reset.

`daemon.js` buys it through `Tasks/program-manager.js` (Singularity) and
starts `bin/darknet-crawler.js` once it is on home; `minder.js` starts the
crawler once the program exists but does not buy it.

### Infiltration

`ns.infiltration` only reports: `getPossibleLocations` and
`getInfiltration`. The minigames have no API, and no script in this
repository plays them.

## Workarounds in this repository

Each reaches into the page with `eval('document')` or `eval('window')`,
which keeps the game's RAM calculator from charging for the names. All of
them depend on the game's markup and break when it changes.

- **`workers/auto-backdoor.js`**, through `typeCommand` in `lib/terminal.js`:
  types `<route>;backdoor;home` into the Terminal's input by calling the
  input's React handlers. It stands in for `ns.singularity.connect` and
  `ns.singularity.installBackdoor`, so backdoors work without Source-File 4.
  It works only while the Terminal page is showing and idle. `minder.js`
  launches it whenever the network snapshot holds a server ready for one.
- **`bin/netmap.js` and `scan.js`**: draw the network with links that type the
  `connect` and `backdoor` commands into the Terminal when clicked.
  `bin/netmap.js` uses `typeCommand`; `scan.js` has its own copy of the same
  trick. The player still clicks, so these save typing rather than replace
  Singularity. `bin/netmap.js` only reads the network snapshot, so opening
  it starts no scan. Closing its window stops it; minimising the window
  does not, and a window closed within the map's first `--interval` is
  never seen open, so that map keeps running with no window. A second map
  started beside an open one exits, so changing an open map's options
  means closing it first.

  By default `minder.js` opens the map once per run, when home's RAM, by
  the snapshot, reaches `NETMAP_HOME_RAM` in `data/settings.js`: what
  `minder.js`, the map and `bin/refresh-network.js` need together. Below
  that it says once that the map is waiting. A map already running when
  it is due counts as that one opening, and after the map exits
  `minder.js` does not open it again in the same run; running
  `bin/netmap.js` by hand opens it. While the snapshot is not completed,
  `minder.js` also runs `bin/refresh-network.js` once 3 seconds have
  passed since the last refresh, map open or not. The snapshot is
  completed when every server not ours is rooted and none is left that
  `workers/auto-backdoor.js` would backdoor at any hacking level, and the
  map then says so. From then on `minder.js` refreshes only at its start,
  when asked, or when the snapshot is missing, so a later change to the
  network reaches the map only through a run of `bin/refresh-network.js`
  or a new start of `minder.js`. `--no-netmap` opens no map and runs no
  regular refresh. A map started by hand on a smaller home keeps the
  refresher from launching, and `minder.js` then warns and works from the
  snapshot it has.
- **`casino.js`**: plays blackjack at the Iker Molina Casino by clicking the
  game's buttons, saving the game first and reloading the page without
  saving when it loses too much. It travels to Aevum with
  `ns.singularity.travelToCity` when it can and otherwise clicks through
  the Travel page, so it also stands in for Singularity travel.
- **`dev-console.js`**: finds the game's router through webpack's module
  table and opens the developer menu. It stands in for no API; the menu is
  a cheat page that release builds leave out of the sidebar.

`stats.js` and `stockmaster.js` also write into the page, to add lines to
the overview panel. That is display only and replaces no API.

## What cannot be scripted at all

- **The casino.** No API exists; `casino.js` is the only route.
- **Infiltration minigames.** `ns.infiltration` reports and does not play.
- **Buying `DarkscapeNavigator.exe` in Chongqing** for $30m. The $50m dark
  web route is scriptable with Source-File 4.
- **The Covenant's sleeves and memory outside BitNode-10.** Neither the
  faction page nor the API sells them there.

Without Source-File 4 the list grows by everything Singularity covers:
travel, work, joining factions, buying augmentations, installing them, and
buying programs. Of those, this repository works around backdoors and
travel to the casino.

## Where the sidebar and the systems do not line up

Systems with no sidebar entry:

- Purchased servers: bought at a tech store, reached through City.
- Coding contracts: files on servers, handled in the Terminal.
- Infiltration: started from a company's page in City.
- Casino: a location in Aevum, reached through City.
- Formulas and ports: APIs with no page of their own.

Entries that appear only once something is unlocked (`SidebarRoot.tsx`):

| Entry | Appears when |
|---|---|
| Factions | the player has an invitation, a faction, a rumour or any augmentation, or owns any Source-File |
| Augmentations | the player has bought or installed an augmentation, owns any Source-File, or has an exploit |
| Job | the player holds a job |
| Sleeves | the player has a sleeve |
| Grafting | Source-File 10 or BitNode-10 |
| Stock Market | the player owns a WSE account |
| Bladeburner | the player has joined the division |
| Corporation | the player owns a corporation |
| Gang | the player has a gang |
| Stanek's Gift | the gift is installed |
| IPvGO | a game has been played, or the player is in BitNode-14 |
| DarkNet | the darknet is reachable, as for `ns.dnet` |

IPvGO's first game is reached from the CIA in Sector-12 or DefComm in New
Tokyo, since the entry is not there yet.

Entries that are not systems: Stats, Milestones, Documentation,
Achievements and Options. A development build adds a Dev entry, which
`dev-console.js` opens in a release build.

## Whose scripts serve each system

This repository is being made ours: upstream's scripts are replaced with our
own, more compact ones that can be tuned from configs or command-line
arguments, with no need to match upstream's files one for one. The status
says how far each system has got:

- **Ours**: every script for it is our own, and none needs a file of
  upstream's ([Our scripts need not mirror upstream's][mirror]).
- **Upstream's**: every script for it is still upstream's.
- **Mixed**: some of each, or every script is our own but one still
  imports, launches or copies a file of upstream's.
- **None**: no script uses the system for its own sake.

A script is upstream's when it exists on the `main` branch, which mirrors
upstream. Our scripts are new files beside upstream's. Many of upstream's
files carry our changes on this fork, mostly fixes, and stay upstream's;
they are never reformatted, so pulls from upstream stay clean. To re-derive
the table, `git ls-files '*.js'` lists the scripts and
`git cat-file -e main:<path>` succeeds for upstream's, which also says
whether a file a script of ours imports, launches or copies is upstream's;
`git diff --name-only main...HEAD` lists the files we have changed.

| System | Status | Ours | Upstream's |
|---|---|---|---|
| Hacking servers | Mixed | `workers/auto-backdoor.js`, `bin/netmap.js`, `bin/refresh-network.js`, `lib/snapshot.js`, `lib/terminal.js` | `daemon.js`, `Remote/hack-target.js`, `Remote/grow-target.js`, `Remote/weak-target.js`, `Remote/manualhack-target.js`, `analyze-hack.js`, `scan.js`, `Tasks/crack-host.js`, `Tasks/backdoor-all-servers.js`, `Tasks/backdoor-all-servers.js.backdoor-one.js` |
| Scripts and files, ports | Mixed | `tools/delete-scripts.js` | `helpers.js`, `git-pull.js`, `sync-scripts.js`, `kill-all-scripts.js`, `cleanup.js`, `grep.js`, `run-command.js`, `Tasks/run-with-delay.js`, `Tasks/write-file.js` |
| Programs | Upstream's | | `Tasks/tor-manager.js`, `Tasks/program-manager.js` |
| Formulas | None | | |
| Purchased servers | Upstream's | | `host-manager.js` |
| Hacknet nodes and hash servers | Upstream's | | `hacknet-upgrade-manager.js`, `spend-hacknet-hashes.js` |
| Coding contracts | Upstream's | | `Tasks/contractor.js`, `Tasks/contractor.js.solver.js` |
| Player work | Upstream's | | `work-for-factions.js`, `crime.js`, `farm-intelligence.js`, `Remote/share.js` |
| Augmentations | Upstream's | | `faction-manager.js`, `ascend.js` |
| Grafting | None | | |
| Travel and locations | None | | |
| Stock market | Upstream's | | `stockmaster.js` |
| Gangs | Upstream's | | `gangs.js` |
| Sleeves | Upstream's | | `sleeve.js` |
| Bladeburner | Upstream's | | `bladeburner.js` |
| Corporation | None | | |
| Stanek's Gift | Upstream's | | `stanek.js`, `stanek.js.create.js`, `optimize-stanek.js`, `optimize-stanek.js.og.js` |
| IPvGO | Upstream's | | `go.js` |
| Darknet | Ours | `bin/darknet-crawler.js`, `workers/darknet-loot.js`, `workers/darknet-free-ram.js`, `workers/darknet-stasis.js`, `workers/darknet-migrate.js`, `workers/darknet-phish.js`, `lib/darknet.js`, `lib/darknet-solvers.js`, `data/darknet.js`, `data/game-passwords.js` | |
| Infiltration | None | | |
| Casino | Upstream's | | `casino.js` |

`Remote/share.js` calls `ns.share`, which lends the RAM it runs on to
faction reputation gain, so it sits with player work rather than hacking.
`daemon.js` is the hacking batcher and also starts most other systems'
scripts.

The crawler and every darknet worker but `workers/darknet-phish.js` import
`getConfiguration` or `log` from `lib/config.js`, ours, and the crawler
copies it to each darknet server it reaches. Darknet reads Ours by the
definitions above, but it has not been run in the game with
`lib/config.js`, so it does not yet count as ours in the plan
([When a system counts as ours][counts]).

The systems marked None are still used inside other systems' scripts:

- **Formulas**: `analyze-hack.js`, `daemon.js` and
  `hacknet-upgrade-manager.js` use `ns.formulas` when `Formulas.exe` is on
  home.
- **Grafting**: `autopilot.js` and `work-for-factions.js` check whether a
  graft is under way so as not to interrupt it; nothing starts one.
- **Travel**: `casino.js`, `daemon.js` and `work-for-factions.js` call
  `ns.singularity.travelToCity`.
- **Corporation** and **Infiltration**: no script uses either API.

Scripts tied to no one system:

| Group | Ours | Upstream's |
|---|---|---|
| Orchestrators, which start other scripts | `minder.js` | `autopilot.js` |
| Home upgrades (Singularity; no row above) | | `Tasks/ram-manager.js` |
| Display and tools | `tools/set-aliases.js`, `data/aliases.js` | `stats.js`, `reserve.js`, `dev-console.js`, `dump-ns-namespace.js` |
| Data modules used across systems | `data/game.js`, `data/settings.js` | |
| Options, the config file and logging | `lib/config.js` | |
| A second copy of a script | `lib/instances.js` | |

## How the game charges script RAM

The game works out a script's RAM from its code before the script runs
(`src/Script/RamCalculations.ts`) and holds that much for the whole run.
Each rule below was checked with the game's own calculator
(`tests/lib/game-ram.mjs`):

- **What is charged.** 1.6 GB, plus the cost of each distinct `ns`
  function the code can reach, times the thread count. Length of code is
  free, and a function called once costs the same as one called in a loop.
  Naming `document` or `window` adds 25 GB each.
- **Every branch counts.** The calculator cannot tell which branch will
  run. A shared function that calls `ns.hack`, `ns.grow` or `ns.weaken`
  depending on a parameter charges its importer for all three: 2.0 GB,
  against 1.7 GB for a script that calls only `ns.hack`. Passing the `ns`
  function in as an argument, as in `run(ns.hack, target)`, keeps the cost
  with the caller, which names only the one it uses: 1.7 GB.
- **Imports.** A named import charges what that function reaches. A
  module's top-level code is charged to every script that imports it.
  `import * as` charges what every function in the module reaches.
- **Re-exports.** The calculator does not resolve the path in
  `export { name } from '../x.js'`, so it fails on any script that reaches
  one, and the game refuses to run that script. Import the name, then
  export it in a separate statement.
- **By name, not by call.** Any identifier with the name of an `ns`
  function costs that function's RAM, `ns` call or not. A library function
  named `getResetInfo` adds 1 GB to a script that imports it; named
  `readResetInfo`, it adds nothing.
- **Free.** `ns.enums`, `ns.args`, and constants of our own.
- **Singularity.** A Singularity function is charged 16 times its listed
  cost with no Source-File 4 or with 4.1, outside BitNode-4, even though
  calling it there throws: `ns.singularity.travelToCity` is 32 GB. See
  [Singularity](#singularity-source-file-4) for the other levels.

What our own scripts do about these rules is a coding standard:
[RAM shapes the design](standards.md#ram-shapes-the-design).

## Source-File -1: exploits

Source-File -1, "Exploits in the BitNodes", is not earned by destroying a
BitNode. The game gives one level for each of eleven ways of breaking it,
shows a "SF -1 acquired!" toast for each new one, and lists the Source-File
on the Augmentations page once the first is found. Nothing but the
developer menu clears them, so they survive installs and new BitNodes.

Each exploit owned multiplies most of the player's multipliers (hacking,
combat, charisma, experience, reputation, crime, work, hacknet and darknet
money) by 1.001, and the four hacknet cost multipliers by 0.999. All eleven
come to about 1.1%.

None needs a Source-File. The column for where each is done uses four
labels:

- **Script**: an undocumented `ns` function, which costs no RAM.
- **Page**: code run in the game's page, from the browser's developer tools
  or from a script that reaches `window` or `document`, since scripts run
  in the page itself.
- **UI**: something done in the game's own interface.
- **Save file**: an edit to the save.

| Exploit | Done from | Trigger |
|---|---|---|
| `YoureNotMeantToAccessThis` | Page | Open the developer menu, which release builds leave out of the sidebar. `dev-console.js` opens it. |
| `UndocumentedFunctionCall` | Script | Call `ns.exploit()`. |
| `Bypass` | Script | Call `ns.bypass(eval("document"))` from a script whose RAM cost is exactly the 1.6 GB base. Naming `document` outright adds 25 GB, so the reference has to be hidden from the RAM calculator, and the script can call nothing else that costs RAM. |
| `RealityAlteration` | Script and Page | Call `ns.alterReality()` with the browser's debugger paused inside it, and set its local `x` to `true` before the `if (x)` check. The function's own code always leaves `x` false. |
| `INeedARainbow` | Script | Call `ns.rainbow("noodles")`. The guess is checked against a bcrypt hash, which `noodles` matches. |
| `N00dles` | UI | Eat noodles at the Noodle Bar in New Tokyo while owning any Source-File (`knowAboutBitverse`). |
| `Unclickable` | Page and UI | Click the hidden `#unclickable` element with a real click (`event.isTrusted`). Its computed style must read `display: none` and `visibility: hidden` when the game's handler runs, so it has to be shown to be clicked and hidden again by the time the handler checks. |
| `PrototypeTampering` | Page | Make `(55).toExponential()` return anything but `"5.5e+1"`, by replacing `Number.prototype.toExponential`, and leave it replaced until the check runs. A timer started at game load checks every 15 minutes. |
| `TimeCompression` | Page | Make a 15-second `setTimeout` come back with under 500 ms passed by `performance.now()`, for instance by replacing `window.setTimeout` or `performance.now`. A timer started at game load checks every 15 seconds. |
| `TrueRecursion` | UI | Play the arcade cabinet at the Arcade in New Tokyo, which embeds the legacy game from `bitburner-official.github.io`. The exploit is given when that frame posts the message `true`; the game's source does not show what in the legacy game sends it. |
| `EditSaveFile` | Save file | Add `EditSaveFile` to the player's exploits in the save. Nothing in the game gives it, and a comment in `src/Exploits/Exploit.ts` says editing the save is the intended route. |

`ns.openDevMenu()` does not open the developer menu, despite its name. It
opens the April Fools animation that the Terminal's `apr1` command shows,
and gives no exploit.

## Where these come from

All paths are in the [game's source at tag `v3.0.2`][src].

| Requirement | Source |
|---|---|
| Being in a BitNode counts as its Source-File | `src/BitNode/BitNodeUtils.ts` |
| Singularity access and RAM | `src/Netscript/NetscriptHelpers.tsx`, `src/Netscript/RamCostGenerator.ts` |
| Each namespace's own checks | `src/NetscriptFunctions/*.ts`, `src/NetscriptFunctions.ts` |
| What each Source-File grants per level | `src/BitNode/BitNode.tsx` |
| Grants at reset (`Formulas.exe`, WSE, TIX, `DarkscapeNavigator.exe`) | `src/Prestige.ts` |
| Gang, corporation and Bladeburner access | `src/PersonObjects/Player/PlayerObject*Methods.ts`, `src/Gang/helpers.ts`, `src/Corporation/helpers.ts` |
| Sleeve purchases | `src/PersonObjects/Sleeve/SleeveCovenantPurchases.tsx`, `src/Faction/ui/CovenantCampaign.tsx` |
| Stanek's Gift | `src/CotMG/Helper.tsx` |
| Darknet access | `src/DarkNet/utils/darknetAuthUtils.ts`, `src/DarkWeb/DarkWebItems.ts` |
| Sidebar entries | `src/Sidebar/ui/SidebarRoot.tsx` |
| Locations with no API | `src/Locations/ui/SpecialLocation.tsx` |
| The exploits, their effect and the Source-File -1 listing | `src/Exploits/*.ts*`, `src/PersonObjects/Player/PlayerObjectGeneralMethods.ts`, `src/Augmentation/ui/SourceFiles.tsx` |
| Exploits given by `ns` functions, and their RAM | `src/NetscriptFunctions/Extra.ts`, `src/Netscript/RamCostGenerator.ts`, `src/Script/RamCalculations.ts` |
| How a script's RAM is charged | `src/Script/RamCalculations.ts`, `src/Netscript/RamCostGenerator.ts`, `src/NetscriptWorker.ts` |
| Exploits given in the interface | `src/DevMenu.tsx`, `src/Locations/ui/SpecialLocation.tsx`, `src/Arcade/ui/BBCabinet.tsx`, `src/ui/Apr1.tsx` |

[src]: https://github.com/bitburner-official/bitburner-src/tree/v3.0.2
[mirror]: standards.md#our-scripts-need-not-mirror-upstreams
[counts]: plan.md#when-a-system-counts-as-ours
