import { readdirSync } from 'node:fs';
import { join } from 'node:path';

import { repoDir } from './game-source.mjs';

/** Every script in the repo, found by walking it so a new file is covered. */
export function scriptFiles(dir = repoDir) {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const path = join(dir, entry.name);

        if (entry.isDirectory())
            return entry.name.startsWith('.') || path === join(repoDir, 'tests') ? [] : scriptFiles(path);

        return entry.name.endsWith('.js') ? [path] : [];
    });
}
