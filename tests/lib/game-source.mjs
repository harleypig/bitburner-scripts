// Fetches the game's source at the version these scripts target, so the tests
// read the real API definitions and contract code instead of a copy of them.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// The one place the targeted game version is pinned for the tests. Keep it in
// step with the version named in CLAUDE.md.
export const GAME_TAG = 'v3.0.2';

const GAME_REPO = 'https://github.com/bitburner-official/bitburner-src.git';

const testsDir = dirname(dirname(fileURLToPath(import.meta.url)));

export const repoDir = dirname(testsDir);

// Outside the checkout, so every worktree of this repo shares one clone
// instead of each fetching its own.
const cacheDir = join(process.env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'bitburner-scripts-tests');

/** Path to a checkout of the game source at GAME_TAG, cloned on first use. */
export function gameSourceDir() {
    const target = join(cacheDir, `bitburner-src-${GAME_TAG}`);

    if (existsSync(join(target, 'src', 'ScriptEditor', 'NetscriptDefinitions.d.ts'))) return target;

    mkdirSync(cacheDir, { recursive: true });

    // Test files run in parallel processes, so clone beside the target and
    // rename into place: whichever process finishes first wins.
    const scratch = `${target}.partial-${process.pid}`;

    rmSync(scratch, { recursive: true, force: true });

    execFileSync(
        'git',
        [
            '-c',
            'advice.detachedHead=false',
            'clone',
            '--quiet',
            '--depth',
            '1',
            '--branch',
            GAME_TAG,
            GAME_REPO,
            scratch,
        ],
        { stdio: ['ignore', 'ignore', 'inherit'] },
    );

    try {
        renameSync(scratch, target);
    } catch (error) {
        rmSync(scratch, { recursive: true, force: true });

        if (!existsSync(target)) throw error;
    }

    return target;
}
