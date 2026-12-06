// Type-checks the scripts against the game's API definitions, using the
// JSDoc types the scripts already carry.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { gameSourceDir, repoDir } from './game-source.mjs';
import { scriptFiles } from './scripts.mjs';

const testsDir = dirname(dirname(fileURLToPath(import.meta.url)));

export const fixtureFile = join(testsDir, 'fixtures', 'type-error.js');

export const baselineFile = join(testsDir, 'typecheck-baseline.json');

/**
 * Run the compiler over every script plus the fixture.
 * @returns {{file: string, line: number, code: string, message: string}[]}
 *   One entry per error, with `file` relative to the repo root.
 */
export function typeErrors() {
    const gameDir = gameSourceDir();
    const workDir = mkdtempSync(join(tmpdir(), 'bitburner-typecheck-'));

    // The in-game editor offers every API type (NS, Player, Server, ...) as a
    // global, and the scripts' JSDoc relies on that. Dropping the `export`
    // keywords turns the definitions module into the same global declarations.
    const globals = join(workDir, 'netscript-globals.d.ts');
    const definitions = readFileSync(join(gameDir, 'src', 'ScriptEditor', 'NetscriptDefinitions.d.ts'), 'utf8');

    writeFileSync(globals, definitions.replace(/^export (?=declare |interface |type |enum )/gm, ''));

    const project = join(workDir, 'tsconfig.json');

    writeFileSync(
        project,
        JSON.stringify({
            compilerOptions: {
                allowJs: true,
                checkJs: true,
                noEmit: true,
                target: 'esnext',
                module: 'esnext',
                moduleResolution: 'bundler',
                lib: ['esnext', 'dom'],
                skipLibCheck: true,
                // The scripts were not written for strict checking; without
                // this the count is dominated by implicit-any noise.
                strict: false,
            },
            files: [globals, fixtureFile, ...scriptFiles()],
        }),
    );

    const tsc = join(testsDir, 'node_modules', '.bin', 'tsc');
    // Run from the repo root: the compiler reports paths relative to where it runs.
    const result = spawnSync(tsc, ['--project', project, '--pretty', 'false'], { cwd: repoDir, encoding: 'utf8' });

    rmSync(workDir, { recursive: true, force: true });

    if (result.error) throw result.error;

    const errors = [];

    // Continuation lines of a multi-line message are indented and skipped.
    for (const [, file, line, code, message] of result.stdout.matchAll(/^(\S.*?)\((\d+),\d+\): error (TS\d+): (.*)$/gm))
        errors.push({ file: relative(repoDir, resolve(repoDir, file)), line: Number(line), code, message });

    if (errors.length === 0 && result.status !== 0)
        throw new Error(`tsc failed without reporting a type error:\n${result.stdout}${result.stderr}`);

    return errors;
}

/**
 * Group errors by where and what they are, ignoring line numbers so that an
 * unrelated edit higher up a file does not change the result.
 * @param {ReturnType<typeof typeErrors>} errors
 * @returns {Record<string, number>} Count per "file: code: message", sorted.
 */
export function countByKind(errors) {
    const counts = {};

    for (const { file, code, message } of errors) {
        const key = `${file}: ${code}: ${message}`;

        counts[key] = (counts[key] ?? 0) + 1;
    }

    return Object.fromEntries(Object.entries(counts).sort(([a], [b]) => (a < b ? -1 : 1)));
}
