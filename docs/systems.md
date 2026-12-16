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
starts `darknet-crawler.js` once it is on home; `minder.js` starts the
crawler once the program exists but does not buy it.

### Infiltration

`ns.infiltration` only reports: `getPossibleLocations` and
`getInfiltration`. The minigames have no API, and no script in this
repository plays them.

## Workarounds in this repository

Each reaches into the page with `eval('document')` or `eval('window')`,
which keeps the game's RAM calculator from charging for the names. All of
them depend on the game's markup and break when it changes.

- **`auto-backdoor.js`**, through `typeCommand` in `lib/terminal.js`:
  types `<route>;backdoor;home` into the Terminal's input by calling the
  input's React handlers. It stands in for `ns.singularity.connect` and
  `ns.singularity.installBackdoor`, so backdoors work without Source-File 4.
  It works only while the Terminal page is showing and idle. `minder.js`
  launches it whenever the network snapshot holds a server ready for one.
- **`netmap.js` and `scan.js`**: draw the network with links that type the
  `connect` and `backdoor` commands into the Terminal when clicked.
  `netmap.js` uses `typeCommand`; `scan.js` has its own copy of the same
  trick. The player still clicks, so these save typing rather than replace
  Singularity.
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
| <code>You&#114;eNotMeantToAccessThis</code> | Page | Open the developer menu, which release builds leave out of the sidebar. `dev-console.js` opens it. <!-- The entity in this row's name stops typos rewriting it. --> |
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
| Exploits given in the interface | `src/DevMenu.tsx`, `src/Locations/ui/SpecialLocation.tsx`, `src/Arcade/ui/BBCabinet.tsx`, `src/ui/Apr1.tsx` |

[src]: https://github.com/bitburner-official/bitburner-src/tree/v3.0.2
