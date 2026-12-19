# Bitburner scripts

Scripts for the incremental game [Bitburner][game], currently targeting
game version **3.0.2**.

## Language

The scripts are **JavaScript**: `.js` ES modules, typed only through JSDoc
annotations such as `/** @param {NS} ns */`, which the in-game editor checks
against the game's TypeScript definitions. There are no `.ts` files, and
`.gitignore` excludes `*.ts`. The scripts have no `package.json` or
`tsconfig.json`; they run inside the game, not under Node. The only Node
tooling is in `tests/`.

## Game source and documentation

The game's source is the authority for the `ns` API. Do not rely on memory
of it; the API changes between releases.

- **Repository:** <https://github.com/bitburner-official/bitburner-src>
- **Ref:** tag `v3.0.2`, which matches the targeted game version. The
  `stable` and `dev` branches point at other commits, so read the API from
  the tag. When the targeted version changes, use that version's `vX.Y.Z`
  tag and update this file.

Inside that repository, at the tag:

| Path | What it holds |
|------|---------------|
| `src/ScriptEditor/NetscriptDefinitions.d.ts` | The authoritative `ns` API types |
| `markdown/` | Generated per-function API reference (`bitburner.*.md`) |
| `src/Documentation/doc/en/` | In-game docs and `changelog.md` |
| `src/utils/APIBreaks/<version>.ts` | Source of the in-game "API BREAK INFO" messages |
| `src/NetscriptFunctions.ts`, `src/NetscriptFunctions/` | The API's implementation, for behaviour the types do not show |
| `src/Netscript/RamCostGenerator.ts` | RAM cost of each function |

The game finds API-break matches by text search, so a deprecated name inside
commented-out code still triggers the warning.

## Working rules

- **Never write to `main`.** `harleypig` is this fork's master branch.
  `main` mirrors upstream's `main` and takes no commits, merges, pushes or
  pull requests of our own. The one exception is the repository owner
  pulling from upstream when upstream updates its code. Base all work on
  `harleypig`.
- **Nothing goes upstream unless explicitly requested.** This is a fork of
  `alainbryden/bitburner-scripts`. Do not open issues or pull requests
  there, and do not suggest it for routine fixes; upstream takes only
  significant changes. Fixes land on this fork's `harleypig` branch, which
  is its default. The repository `gh` works on is a setting stored in each
  clone: set it once with `gh repo set-default harleypig/bitburner-scripts`,
  or pass `--repo harleypig/bitburner-scripts` on each command. A pull
  request's base is `harleypig`, and passing
  `--repo harleypig/bitburner-scripts --base harleypig` to `gh pr create` is
  always safe.
- **`git-pull.js` downloads from this fork.** By default it fetches the
  `harleypig` branch of `harleypig/bitburner-scripts` and skips the `Temp/`,
  `tests/` and `.github/` folders (its `--omit-folder` default). Pass
  `--github`, `--repository` or `--branch` to download from somewhere else.
  `README.md` is upstream's file, and its install instructions still name
  upstream.
- **No CI.** This repository does not use CI and will not. Do not propose
  or scaffold it, do not wait on checks, and do not report its absence as a
  gap. Verification is local (the tests below, and `node --check`) plus a
  run in the game.

## Coding standards

Our coding standards, which every change to our own code follows, are in
`docs/standards.md`, imported here so every session has them:

@docs/standards.md

## Tests

Run them from `tests/` (written and run with Node 24):

```bash
cd tests
npm ci      # once; installs the test dependencies
node --test
```

The first run clones the game source at the pinned tag into
`~/.cache/bitburner-scripts-tests/` (or under `$XDG_CACHE_HOME`), which
takes about a minute and needs network; later runs, in any worktree, take a
couple of seconds. The tag is pinned in `tests/lib/game-source.mjs`. Change
it there and in this file together when the targeted game version changes.

What the tests check, most of it against the game's own source:

- **API conformance** (`api-conformance.test.mjs`): every `ns.*` reference
  in every script exists and is not deprecated in
  `NetscriptDefinitions.d.ts`. It reads text, so comments and command
  strings count, as they do for the game's own API-break scan.
- **Contract solvers** (`contract-solvers.test.mjs`): each coding-contract
  solver is run against contracts produced by the game's generators and
  judged by the game's answer checkers, and every contract type the game
  has must have a solver. Contracts are random, so a failure prints the
  data that caused it.
- **Type check** (`typecheck.test.mjs`): the TypeScript compiler checks the
  scripts' JSDoc types against the game's definitions, which catches wrong
  arguments and misused return values. The scripts currently have no type
  errors, so `typecheck-baseline.json` is empty. Any error a change brings
  in is recorded there, and the test fails on an error that is not in the
  baseline, and on a baseline entry that no longer occurs. After fixing
  errors or pulling from upstream, run `npm run typecheck:update` in
  `tests/` and review the diff.
- **Script behaviour** (`script-behaviour.test.mjs` and the
  `behaviour-*.test.mjs` files): some scripts' `main` is run under Node
  with a fake `ns`, to check behaviour that needs no game. Where a script
  fetches data through a temporary script, the fake runs that script too.
  Each test covers a fixed bug or a behaviour that has broken before, such
  as which arguments a script reads, how many times it retries, or what it
  prints and toasts.
- **Darknet solvers** (`darknet-solvers.test.mjs`): each password solver in
  `lib/darknet-solvers.js` must crack servers made by the game's own
  generators, judged by the game's password checker, within the crawler's
  default attempt limit. Every darknet model except the Labyrinth must have
  a solver. Generators are random, so each model is tried across a range of
  difficulties.
- **Data modules** (`data-modules.test.mjs`): every module in `data/` is
  data only, and every constant in a `data/game*.js` module has a check
  and matches the game's source. Also checks that `CRAWLER_FILES` lists
  every darknet script and every file they import.
- **Script RAM** (`script-ram.test.mjs`): the game's own RAM calculator
  measures each script of ours (`minder.js` and the scripts in `bin/`,
  `workers/` and `tools/`), and the test fails when one costs more than its
  budget in the test, or has no budget; each budget is pinned at the
  script's cost now, and raising one is a decision. The calculator charges
  by name, so the test also fails when an identifier that is not an `ns`
  call matches an `ns` function: rename it. A further check fails if that
  one stops following imports and would pass on nothing. It also runs the
  calculator over every script, upstream's included, and fails on any it
  cannot measure, since the game will not run such a script.
- **Second copies** (`instances.test.mjs`): each script in
  `INSTANCE_POLICY` in `data/settings.js` is run under a fake `ns` beside
  another copy of itself of an older, the same, a newer and an unrecorded
  version, and must exit or replace it as the table and the version rule
  say. It also fails
  when a script, or a `lib/` file it imports, changes without a version
  bump, and prints the line to put in `tests/instance-versions.json`.
- **Aliases** (`aliases.test.mjs`): every line of `data/aliases.js` is
  `home; run /<path>` and runs a script that exists, and `minder.js` and
  every script in `bin/` and `tools/` has a line. `tools/set-aliases.js`
  is run under a fake `ns` that records its `ns.ui.alias` calls.
- **Fix-config scope** (`fix-config-scope.test.mjs`): every script is sorted
  into ours or upstream's by `biome.json`'s upstream override, and the test
  fails when one of ours is missing from the fix config's `files` pattern
  (its formatting would go unfixed and fail the commit), or when an upstream
  script matches it (the fix config would rewrite it).

Not tested: anything that needs a running game. That covers what an API
call returns, script orchestration, timing, and RAM use other than our
scripts' static cost. A passing run does not show that a script
works in the game.

## Pre-commit

`.pre-commit-config.yaml` runs on every commit and only checks: file
hygiene, a guard against committing to `main`, the linters below, and the
tests above whenever a script or test file changes. Run `pre-commit install`
once per clone. The linter hooks run from container images, so they need
Docker.

`.pre-commit-config-fix.yaml` holds the hooks that modify files (whitespace
fixes, Biome formatting and safe lint fixes, markdownlint and spelling
fixes). It only ever touches our own files, never upstream's: the tests,
the config files, `CLAUDE.md`, `docs/` and our own scripts. It is never
installed; run it by hand:

```bash
pre-commit run --config .pre-commit-config-fix.yaml --files <file>...
```

### Linters

**Biome** lints and formats JavaScript and JSON, configured in `biome.json`
in two tiers:

- **Upstream scripts** (every `*.js` file not named as ours) are never
  formatted, so pulls from upstream stay clean. They are linted with the
  recommended rules, minus the style rules upstream's code does not follow.
  Rules that point at likely bugs (undeclared variables, unreachable code,
  use before declaration and similar) are warnings: shown on every commit
  that touches the file, never blocking. Any other recommended rule is an
  error.
- **Our own files** get the full recommended rules and the formatter:
  4-space indent, single quotes, 120 columns. They are `*.mjs`, JSON, and
  our own scripts: `minder.js` and the `bin/`, `data/`, `lib/`, `tools/`
  and `workers/` folders, which `biome.json` names as negated entries in
  its upstream override.

A new folder or root script of our own goes in two places together: a
negated entry in that override, and the top-level `files` pattern of
`.pre-commit-config-fix.yaml`. `fix-config-scope.test.mjs` fails when the
two disagree.

**markdownlint** checks Markdown, configured in `.markdownlint.json`.
`README.md` is upstream's and is excluded.

**typos** spell-checks our own files except `.js` scripts, which it skips
whether ours or upstream's, and the generated JSON files in `tests/`.
Upstream's README is excluded too; its misspellings, and those in
upstream's scripts, are left as upstream wrote them.

No secret scanner is used, by decision: this repository is only for the
game.

[game]: https://github.com/bitburner-official/bitburner-src
