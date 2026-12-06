# Bitburner scripts

Scripts for the incremental game [Bitburner][game], currently targeting
game version **3.0.2**.

## Language

The scripts are **JavaScript**: `.js` ES modules, typed only through JSDoc
annotations such as `/** @param {NS} ns */`, which the in-game editor checks
against the game's TypeScript definitions. There are no `.ts` files, and
`.gitignore` excludes `*.ts`. There is no `package.json` or `tsconfig.json`;
the code runs inside the game, not under Node.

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
  is its default. `gh` targets the fork's parent by default, so pass
  `--repo harleypig/bitburner-scripts --base harleypig` when opening a pull
  request.
- **No CI.** This repository does not use CI and will not. Do not propose
  or scaffold it, do not wait on checks, and do not report its absence as a
  gap. Verification is local (for example `node --check`, and auditing `ns`
  calls against the definitions above) plus a run in the game.

[game]: https://github.com/bitburner-official/bitburner-src
