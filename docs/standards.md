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

`minder.js` and every script in `bin/` and `tools/`, the ones a person runs
by hand, each have a suggested Terminal alias. The list is
`data/aliases.js`, one line per alias giving its name, its command and what
it is for, and it is written down nowhere else. To set them all, type
`run /tools/set-aliases.js` in a Terminal connected to home, where the
scripts are. It sets each alias through the game's `ns.ui.alias`. It
overwrites an alias of the same name and never removes one, so an alias
dropped from the list stays until `unalias` removes it.

Why: the tool and the test read the one list, so there is no second copy
to drift. Each command is `home; run /<path>`. `run` starts a script on
the server the Terminal is connected to, and our scripts are on home, so
going home first makes an alias work from any server; it also leaves the
Terminal on home, which the owner chose over an alias that fails away from
home (2026-12-16). The path is from the root, so the command never depends
on the current directory, and the words typed after an alias go to `run`.

Checked by: `aliases.test.mjs`, which fails when a line is not
`home; run /<path>`, when it names a script that does not exist or one
that needs no alias, and when one of those scripts has no line. It also
checks each name against the game's rule for an alias name, and runs the
tool under a fake `ns` to check that it sets every alias in the list once,
in order.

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

Our scripts work only when installed at the root of home. `minder.js` and
the darknet crawler name each script by its path from the root, such as
`bin/refresh-network.js`, and pass that to `ns.run` or `ns.exec` as it is,
so after `git-pull.js --subfolder` they start nothing. Upstream's
`daemon.js` does work there, through `getFilePath` in `helpers.js`.

Why: `git-pull.js` installs at the root unless told otherwise, and a
subfolder install would need every script path routed through a helper.

Checked by: nothing.

## Our scripts need not mirror upstream's

A script of ours replaces upstream's by what it does, not file for file. One
of ours may do the work of several of upstream's, or none of upstream's may
match it. Its behaviour can be tuned through its arguments or a config file
(below).

A system's scripts are ours only when they need no file of upstream's: no
script of ours for it imports from one, launches one, or copies one to
another server. Code worth keeping from an upstream file is copied into a
file of ours, where it is ours like the rest; upstream's file stays as it
is. [Whose scripts serve each system][whose] marks each system by this
test.

Why: the aim is code that is ours, more compact and cheaper in RAM than
upstream's. A script that still imports upstream's code changes whenever a
pull from upstream changes that code.

Checked by: nothing.

## No magic values

A value whose meaning the code does not show lives in a named constant, in
one of two places:

- **Game facts**, names and values the game defines, come from `ns.enums`
  where the game has them there. Otherwise they go in `data/game.js` or
  another `data/game*.js` module, and each one has a check against the
  game's source in `data-modules.test.mjs`.
- **Tunables**, our own ports, thresholds, intervals and argument
  defaults, have their defaults in a data module. An argument, or the
  script's `.config.txt` file, overrides them at run time
  ([Script options][options]).

Our data modules:

| Module | Holds |
|---|---|
| `data/game.js`, `data/game-passwords.js` | game facts |
| `data/darknet.js` | the darknet scripts' own values |
| `data/aliases.js` | the suggested Terminal aliases |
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

## Script options

A script with options lists them in an `argsSchema = [` array, one
`['name', default]` row to a line, and reads them with `getConfiguration`
from `lib/config.js`. The default in `argsSchema` is overridden by the
script's config file, `<script>.config.txt`, and both are overridden by the
command line. The config file holds a JSON object, or an array of
`[name, value]` pairs.

A true/false option takes no value on the command line: `--name` sets it
to true, and `--no-name` sets it to false over both its default and the
config file. Of the two, the one given last wins. Where `no-<name>` is
itself an option of the script, such as `no-spread` in
`bin/darknet-crawler.js`, `--no-spread` means that option and
`--no-no-spread` turns it off. The config file has no `no-<name>` keys; it
turns an option off with `"name": false`. A `--no-<name>` that matches no
true/false option is refused like any unknown option.

`getConfiguration` returns null, and the script returns at once, when the
config file is not JSON, names an option the script does not have, or gives
a value of another type than the option's default, and when a number option
is given text that is not a number or the command line names an unknown
option. Each says why on the terminal. When options differ from their
defaults, one `INFO:` line in the script's log names them. `log`, from the
same file, prints to the script's log and, when asked, to the terminal.

`--help` lists each option with its default, any config file override, and
a description, then stops the script the same way. The description is the
`//` comment at the end of the option's row or, where the row has none,
the comment lines just above it, so every option needs one.

`lib/config.js` is in `CRAWLER_FILES`, so changing it means bumping
`CRAWLER_VERSION`.

Why: a tunable changes without an edit to the code
([No magic values][magic]), and a config file with a mistake in it stops
the script rather than leaving it running on values nobody chose.

Checked by: `config.test.mjs`, which runs `getConfiguration` under a fake
`ns` and fails when an override, a refusal or the `--help` text is wrong,
and when an option of any script of ours that calls it has no description.
Whether the game prints the same can only be seen in the game.

## A second copy of a script

A script that must not run beside another copy of itself has an entry in
`INSTANCE_POLICY` in `data/settings.js`, and calls `claimServer` from
`lib/instances.js` at the top of its `main`. The entry gives the script a
`policy`, `reject` or `replace`, and a `version`. The table, with the
reason for each entry, is written down nowhere else.

`claimServer` acts only when another copy of the same script file runs on
the same server, with any arguments. What the new copy does depends on the
running copy's version:

- **Older, or never recorded:** the new copy kills it and carries on,
  whatever the policy says.
- **Newer:** the new copy kills nothing, prints an `ERROR:` line saying
  that going back a version means killing every script and starting
  again, and exits.
- **The same:** under `reject` the new copy exits; under `replace` it
  kills the running copy and carries on.

A copy that carries on records its version in `Temp/script-versions.txt`.
Upstream's `cleanup.js` deletes everything under `Temp/`, this record
included, and copies still running then count as never recorded.

`bin/refresh-network.js` passes no `ns.kill` to `claimServer`, so it
exits beside any running copy, an older one included. The reason is RAM:
`ns.kill` costs 0.5 GB, and without it the refresher fits beside
`minder.js` on an 8 GB home. It runs for moments, so a running copy is
soon gone.

`bin/darknet-crawler.js` is not in the table and keeps its own rule, by
`CRAWLER_VERSION`: on home, a copy started beside one of its own version
or newer exits, and one started beside an older copy replaces it.

Bump a script's `version` whenever the script, or any `lib/` file it
imports at any depth, changes. A change to a `data/` file needs no bump.
A change to a `lib/` file shared by several listed scripts, such as
`lib/config.js` or `lib/instances.js`, bumps each of them. After the bump,
`node --test` fails once more and prints the version and hash to put in
`tests/instance-versions.json`; paste that line in.

Why: some scripts do harm as two copies, such as two walks of the network
writing one snapshot, or two copies typing into the Terminal over each
other. Others are run again to change their options, so the new copy
should win. A running script keeps the code it started with, so a version
is what tells a copy started from newer code to take over; without a bump,
a `reject` script would keep the old code running. Newer replacing older
holds for every script alike. Going back a version takes a full restart
and is not worked out script by script, even for a script as simple as
`bin/netmap.js`: the owner chose that (2026-12-18), since handling the
simple cases one by one leads on to the hard ones.

Checked by: `instances.test.mjs`. It runs each listed script's real `main`
under a fake `ns` beside a copy of the same, an older, a newer and an
unrecorded version, and alone, and fails when the script does other than
this rule says. It also fails when the scripts that call `claimServer` are
not exactly those in the table, when a script passes `ns.kill` other than
as the test expects, when a script or a `lib/` file it imports changed and
its version did not, and when `tests/instance-versions.json` does not
match the current versions and code. Nothing checks that a script which
should not run twice is in the table.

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
- **A manager run as one thread may be compact** and gather related work in
  one file, since its cost is paid once.
- **An expensive call needed rarely goes in a short-lived script** that
  makes the call and exits, so the long-running caller never pays for it.
  `bin/refresh-network.js` holds `getServer`'s 2 GB only while it writes
  the network snapshot. Upstream's `getNsDataThroughFile` in `helpers.js`
  does the same for any call: it writes the call into a temporary script,
  runs it with `ns.run`, and reads the result back from a file under
  `Temp/`.

Checked by: `script-ram.test.mjs`. It holds every script of ours,
`minder.js` and the scripts in `bin/`, `workers/` and `tools/`, to a RAM
budget pinned at what it costs now, and fails for a script with no budget.
It fails when an identifier in a script, or in what it imports, matches an
`ns` function the script never calls, and when the crawler, the looter and
one phishing thread no longer fit the smallest darknet server. Nothing
checks where `ns` calls and top-level code sit.

[whose]: systems.md#whose-scripts-serve-each-system
[ram]: systems.md#how-the-game-charges-script-ram
[options]: #script-options
[magic]: #no-magic-values
