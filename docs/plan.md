# Plan for building the scripts

How the scripts become ours, one system at a time. The facts about each
system are in [the systems page][systems] and the rules our code follows
are in [the coding standards][standards]; this page links to both and
repeats neither.

## Aim

`minder.js` becomes the one script a player starts, doing the work
upstream needs both `autopilot.js` and `daemon.js` for. Each system gets
scripts of our own: compact, cheap in RAM, and tuned through arguments or
a config file rather than edits to the code. What that means in practice
is set by the standards, chiefly [One entry point][entry],
[Our scripts need not mirror upstream's][mirror] and
[RAM shapes the design][ramdesign].

## Where we are

The status table in [Whose scripts serve each system][whose] is the one
record of progress. Each system's row says whether its scripts are ours,
upstream's or a mix, and the row changes as the work below finishes. This
page holds no copy of it.

## How one system gets built

1. **Read what the system needs.** Its row in [the table][table] and the
   notes under it give the requirement; the API itself is read from the
   game's source at tag `v3.0.2`, in the places the root `CLAUDE.md` names
   under *Game source and documentation*.
2. **Read what upstream's script does**, as a description of behaviour
   worth keeping. It is not a file to port or to import from: code worth
   keeping is copied into a file of ours
   ([Our scripts need not mirror upstream's][mirror]).
3. **Decide the shape under the RAM rules**: what is a one-thread manager,
   what is a worker run with many threads, and which expensive calls go in
   a short-lived script that makes them and exits
   ([RAM shapes the design][ramdesign]).
4. **Put game facts and tunables in data modules**, with arguments and the
   config file overriding the defaults ([No magic values][magic]).
5. **Write it in our folders**, never in an upstream file
   ([Our code lives in folders][folders],
   [Upstream's files are left alone][upstream]).
6. **Test it**: behaviour tests under the fake `ns`, a RAM budget in
   `script-ram.test.mjs`, and a check in `data-modules.test.mjs` for each
   new game fact. `cd tests && node --test` passes.
7. **Hook it into `minder.js`** as a service, with the script to launch,
   how often to try, and the check that says the system's requirement is
   met. A script in `bin/` or `tools/` also gets its line in
   `data/aliases.js`, and one that must not run beside another copy of
   itself gets an entry in `INSTANCE_POLICY`
   ([A second copy of a script][second]).
8. **Run it in the game.** A passing test run does not show that a script
   works there.
9. **Update the records**: the system's row in
   [Whose scripts serve each system][whose], and the standards if a rule
   changed.

## When a system counts as ours

- `minder.js` launches it, or it is a script a person runs by hand and has
  an alias.
- Its scripts need no file of upstream's: they launch none, import from
  none and copy none to another server. Code copied from upstream into a
  file of ours is ours ([Our scripts need not mirror upstream's][mirror]).
- It has behaviour tests where it has logic, and a RAM budget.
- It has been run in the game.
- Its row in [Whose scripts serve each system][whose] reads Ours.

Upstream's scripts for the system stay in the repository, unchanged, even
then ([Upstream's files are left alone][upstream]).

## Order

This order is a proposal; the owner may reorder it. The principle is to
build first what a player with no Source-Files can use, then what
Singularity unlocks, then each gated system as its Source-File is earned.
The **Needs** column of [the table][table] decides where a system falls.

Within a phase, one system at a time, taken through the done-list above
before the next one starts.

### Done so far

Ours: the network snapshot and rooting, backdoors without Singularity, the
aliases, and removing our scripts from home.

Built, and needing no file of upstream's, but not yet ours because they
have not been run in the game with `lib/config.js`: the network map, the
darknet, and `minder.js` itself.

### Phase 1: core systems, no Source-File

- **Arguments, the config file and logging**: `getConfiguration` and `log`
  in `lib/config.js` ([Script options][options]), which `minder.js`, the
  network map and the darknet scripts use. Every system depends on it, so
  it comes first.
  It is written and tested; running it in the game is what is left.
- **The hacking batcher**: the hack, grow and weaken workers and the
  scheduler that runs them. It is the largest single piece and the main
  thing `daemon.js` does today. It uses `ns.formulas` once `Formulas.exe`
  is on home, which needs no Source-File ([Formulas.exe][formulas]).
- **Purchased servers.**
- **Hacknet nodes.**
- **Coding contracts.**
- **The stock market**, long positions only.
- **IPvGO**, without `ns.go.cheat`.
- **The rest of scripts, files and ports** that we use.

### Phase 2: Singularity

Needs Source-File 4, or being in BitNode-4. Outside BitNode-4 every
Singularity function costs up to 16 times its RAM
([Singularity][singularity]), so this is where short-lived scripts matter
most.

- **Programs and the TOR router.**
- **Player work**: factions, companies, crime, study and the gym.
- **Augmentations and installs.**
- **Travel.**
- **Home upgrades.**
- **The reset cycle** that `autopilot.js` drives today.

### Phase 3: gated systems, each once its Source-File is owned

Gangs, the corporation, Bladeburner, sleeves, grafting, Stanek's Gift, hash
servers, stock shorts and orders, and `ns.go.cheat`. The notes under
[the table][table] say which Source-File, and what else, each one needs.

### Last: workarounds

The casino, playing infiltration, and anything else with no API come last,
and only where the gain is worth depending on the game's markup
([Workarounds in this repository][workarounds]).

## What stays out

- No edits to upstream's files.
- No second orchestrator beside `minder.js`.
- No installing anywhere but the root of home; the standards say why
  ([Our code lives in folders][folders]).
- No CI.

[systems]: systems.md
[standards]: standards.md
[table]: systems.md#the-table
[singularity]: systems.md#singularity-source-file-4
[formulas]: systems.md#formulasexe-source-file-5
[workarounds]: systems.md#workarounds-in-this-repository
[whose]: systems.md#whose-scripts-serve-each-system
[upstream]: standards.md#upstreams-files-are-left-alone
[entry]: standards.md#one-entry-point
[folders]: standards.md#our-code-lives-in-folders
[mirror]: standards.md#our-scripts-need-not-mirror-upstreams
[magic]: standards.md#no-magic-values
[ramdesign]: standards.md#ram-shapes-the-design
[options]: standards.md#script-options
[second]: standards.md#a-second-copy-of-a-script
