# Coding standards

The rules our own code in this repository follows. Each gives the rule, the
reason for it, and what checks it; where nothing checks a rule, it says so,
and review is the only check. The folder layout and these rules are still
taking shape and will change as the scripts do; this page says what holds
now.

## Upstream's files are left alone

A file is upstream's when it exists on the `main` branch. We do not change
upstream's files from here on. New code, shared code included, goes in
files of our own. Some upstream files already carry earlier changes of ours
([Whose scripts serve each system][whose]); they stay as they are.

Why: pulls from upstream then apply cleanly, so its later work stays
available to us.

Checked by: nothing stops an edit. Biome never formats upstream's scripts,
and `fix-config-scope.test.mjs` fails if the fix config would rewrite one.

## One entry point

`minder.js` is the one script a player starts to run the game, as
`run minder.js` or through an alias. It launches whatever else is needed.
There is no second orchestrator beside it, as upstream has with
`autopilot.js` and `daemon.js`.

Scripts meant to be run by hand, in `bin/` and `tools/`, each get a
suggested terminal alias. The list, and a tool that sets the aliases, are
tracked in [issue 31][aliases].

Checked by: nothing.

## Our code lives in folders

| Folder | What goes there |
|---|---|
| root | `minder.js`, and no other script of ours |
| `bin/` | scripts a person runs by hand |
| `workers/` | scripts other scripts launch |
| `lib/` | code other scripts import |
| `data/` | data-only modules (below) |
| `tools/` | one-off utilities |

A script that is both run by hand and launched by another goes in `bin/`.

Why: our files stay apart from upstream's, which fill the root, `Remote/`
and `Tasks/`.

Checked by: `biome.json` and `.pre-commit-config-fix.yaml` name these
folders and `minder.js` as ours, so a script of ours outside them is
treated as upstream's: never formatted, and linted with warnings only.
`fix-config-scope.test.mjs` fails when the two configs disagree.

## Our scripts need not mirror upstream's

A script of ours replaces upstream's by what it does, not file for file. One
of ours may do the work of several of upstream's, or none of upstream's may
match it. Its behaviour can be tuned through its arguments or a config file
(below).

Why: the aim is code that is ours, more compact and cheaper in RAM than
upstream's.

## No magic values

A value whose meaning the code does not show lives in a named constant, in
one of two places:

- **Game facts**, names and values the game defines, come from `ns.enums`
  where the game has them there. Otherwise they go in `data/game.js` or
  another `data/game*.js` module, and each one has a check against the
  game's source in `data-modules.test.mjs`.
- **Tunables**, our own ports, thresholds, intervals and argument
  defaults, have their defaults in a data module. An argument, or the
  script's `.config.txt` file, which `getConfiguration` in `helpers.js`
  reads, overrides them at run time.

Our data modules:

| Module | Holds |
|---|---|
| `data/game.js`, `data/game-passwords.js` | game facts |
| `data/darknet.js` | the darknet scripts' own values |
| `data/settings.js` | every other value of ours |

`data/darknet.js` is in `CRAWLER_FILES`, so the crawler copies it to every
darknet server it reaches; changing it means bumping `CRAWLER_VERSION` in
the same file. A change to `data/settings.js` never needs that bump.

A data module holds only `export const` declarations of literals, arrays
and objects, plus comments: no functions, calls, imports or `ns`. A module
that needs a value from a data module imports it, then exports it in a
second statement; the one-statement `export { x } from` form makes the game
refuse to run the script ([How the game charges script RAM][ram]).

Left in code on purpose: `'home'`, the text the solvers parse out of the
game's logs, CSS values, and the start of a loop.

Why data modules rather than files read at run time: a file read at run
time has to be copied to every server the script runs on, is not
type-checked, and shows a typo only mid-run. A data module is a separate
file, so an edit to a value cannot break the code around it, and a mistake
in one fails `node --test` before it reaches the game.

Checked by: `data-modules.test.mjs` (every `data/` module is data only,
every game fact has a check and matches the game's source, and
`CRAWLER_FILES` lists every darknet script and what it imports).
`script-ram.test.mjs` runs the game's RAM calculator over every script, so
the re-export form fails it. Nothing checks that a value in code should
have been a constant.

## RAM shapes the design

The game charges a script's RAM from its code before it runs; the rules are
in [How the game charges script RAM][ram] and are not repeated here. What
follows from them for our code:

- **`ns` calls stay at the edges**, in the script that needs them, not in
  shared code.
- **Library functions are generic over data.** Where a shared function
  would choose between `ns` functions, the caller passes the `ns` function
  in as an argument, as in `run(ns.hack, target)`, rather than the shared
  function branching between `ns` calls; every branch is charged.
- **No library function is named after an `ns` function.** The name alone
  is charged.
- **No top-level code in a library.** It is charged to every script that
  imports the library.
- **Workers run with many threads stay tiny and separate**, since every GB
  is paid once per thread.
- **An expensive call needed rarely goes in a short-lived script** that
  makes the call and exits, so the long-running caller never pays for it.

Checked by: `script-ram.test.mjs`, for the darknet scripts only. It holds
each to a RAM budget, and fails when an identifier in one of them, or in
what it imports, matches an `ns` function the script never calls. Nothing
checks the other scripts' RAM, or where `ns` calls and top-level code sit.

[whose]: systems.md#whose-scripts-serve-each-system
[ram]: systems.md#how-the-game-charges-script-ram
[aliases]: https://github.com/harleypig/bitburner-scripts/issues/31
