// The modules in data/ hold values and nothing else, so editing one cannot
// break code. Each must be data only: `export const` declarations of
// literals, arrays and objects, which may name another constant of the same
// file, and comments. The game-fact modules, data/game*.js, hold only names
// and values the game defines, and each one is checked here against the
// game's source at the pinned tag. The modules are found by listing data/,
// so a new one is covered without a change here.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { test } from 'node:test';
import { parse } from 'acorn';

import { loadGameDarknet } from './lib/game-darknet.mjs';
import { ProgramName } from './lib/game-enums.mjs';
import { gameSourceDir, repoDir } from './lib/game-source.mjs';

const dataDir = join(repoDir, 'data');

const dataModules = readdirSync(dataDir)
    .filter((name) => name.endsWith('.js'))
    .map((name) => `data/${name}`);

const gameModules = dataModules.filter((path) => /^data\/game[^/]*\.js$/.test(path));

const parseModule = (path) =>
    parse(readFileSync(join(repoDir, path), 'utf8'), { ecmaVersion: 'latest', sourceType: 'module' });

/** The node types a data module may hold. */
const DATA_NODES = new Set([
    'Program',
    'ExportNamedDeclaration',
    'VariableDeclaration',
    'VariableDeclarator',
    'Literal',
    'ArrayExpression',
    'ObjectExpression',
    'Property',
    'Identifier',
    'UnaryExpression',
    'TemplateLiteral',
    'TemplateElement',
]);

/**
 * Why `path` is not data only, one line per reason; empty when it is.
 * @param {string} path
 */
function dataOnlyProblems(path) {
    const ast = parseModule(path);
    const problems = [];
    const declared = new Set();

    for (const statement of ast.body) {
        if (
            statement.type !== 'ExportNamedDeclaration' ||
            statement.declaration?.type !== 'VariableDeclaration' ||
            statement.declaration.kind !== 'const'
        ) {
            problems.push(`line ${lineOf(path, statement.start)}: ${statement.type} is not an export const`);
            continue;
        }

        for (const declarator of statement.declaration.declarations) declared.add(declarator.id.name);
    }

    const visit = (node, parent, key) => {
        if (!DATA_NODES.has(node.type)) {
            problems.push(`line ${lineOf(path, node.start)}: ${node.type}`);
            return;
        }

        if (node.type === 'Property' && (node.computed || node.method || node.kind !== 'init'))
            problems.push(`line ${lineOf(path, node.start)}: a computed, method or accessor property`);

        if (node.type === 'TemplateLiteral' && node.expressions.length > 0)
            problems.push(`line ${lineOf(path, node.start)}: a template literal with an expression`);

        // A name is a declaration, a property key, or another constant of
        // this file; anything else (`ns`, a global, an import) is code.
        const isKey = parent?.type === 'Property' && key === 'key';
        const isDeclaration = parent?.type === 'VariableDeclarator' && key === 'id';

        if (node.type === 'Identifier' && !isKey && !isDeclaration && !declared.has(node.name))
            problems.push(`line ${lineOf(path, node.start)}: ${node.name} is not a constant of this file`);

        for (const [childKey, value] of Object.entries(node)) {
            const children = Array.isArray(value) ? value : [value];

            for (const child of children)
                if (child !== null && typeof child === 'object' && typeof child.type === 'string')
                    visit(child, node, childKey);
        }
    };

    if (problems.length === 0) visit(ast, null, null);

    return problems;
}

/** The 1-based line of a character offset in a repository file. */
function lineOf(path, offset) {
    return readFileSync(join(repoDir, path), 'utf8').slice(0, offset).split('\n').length;
}

test('data/ holds modules, and the game-fact ones are among them', () => {
    assert.ok(dataModules.length > 0, 'no .js files in data/');
    assert.ok(gameModules.length > 0, 'no data/game*.js modules');
});

for (const path of dataModules) {
    test(`${path} is data only`, () => {
        assert.deepEqual(dataOnlyProblems(path), []);
    });
}

//----------------------------------------------------------------------------
// The game's values, each read from its source. Where the game keeps a value
// inside code rather than in an exported constant, it is read from the text.

/** The first capture of `pattern` in a game source file; fails if absent. */
function gameText(file, pattern) {
    const text = readFileSync(join(gameSourceDir(), file), 'utf8');
    const match = text.match(pattern);

    assert.ok(match, `${file} no longer matches ${pattern}; read it and update the check`);

    return match.slice(1);
}

const darknet = await loadGameDarknet();
const { dictionaries } = darknet;

/** For each game-fact constant, what the game holds. */
const GAME_VALUES = {
    DARKSCAPE_NAVIGATOR: () => ProgramName.darkscape,
    EMPTY_PORT: () => gameText('src/NetscriptPort.ts', /const emptyPortData = "([^"]+)"/)[0],
    WORLD_DAEMON: () => gameText('src/Server/data/SpecialServers.ts', /WorldDaemon: "([^"]+)"/)[0],
    BACKDOOR_TIME_SHARE: () =>
        1 / Number(gameText('src/Terminal/commands/backdoor.ts', /calculateHackingTime\(server, Player\) \/ (\d+)/)[0]),
    SCRIPT_EXTENSIONS: () => {
        const file = 'src/Paths/ScriptFilePath.ts';
        const [legacy] = gameText(file, /legacyScriptExtension = "([^"]+)"/);
        const [list] = gameText(file, /validScriptExtensions = \[([^\]]+)\]/);

        return list.split(',').map((item) => (item.trim() === 'legacyScriptExtension' ? legacy : JSON.parse(item)));
    },
    CACHE_EXTENSION: () => gameText('src/Paths/CacheFilePath.ts', /path\.endsWith\("([^"]+)"\)/)[0],
    DIGITS: () => dictionaries.numbers,
    LETTERS: () => dictionaries.letters,
    DEFAULT_PASSWORDS: () => [...dictionaries.defaultSettingsDictionary],
    DOG_NAMES: () => [...dictionaries.dogNameDictionary],
    EU_COUNTRIES: () => [...dictionaries.EUCountries],
    COMMON_PASSWORDS: () => [...dictionaries.commonPasswordDictionary],
    SMALL_PRIMES: () => darknet.smallPrimes,
    LARGE_PRIMES: () => darknet.largePrimes,
    LARGE_PRIME_DIFFICULTY: () =>
        Number(
            gameText(
                'src/DarkNet/controllers/ServerGenerator.ts',
                /getPasswordMadeUpOfPrimesProduct = [\s\S]*?if \(difficulty > (\d+)\)/,
            )[0],
        ),
    PEAK_ALTITUDE: () =>
        Number(
            gameText(
                'src/DarkNet/effects/authentication.ts',
                /getAltitudeGivenHillSpecs\(x, password, (\d+), width\)/,
            )[0],
        ),
};

/**
 * Game facts that are bounds derived from the game rather than copies of
 * one of its values, each checked against the bound it stands for.
 */
const GAME_BOUNDS = {
    // A side hill peaks at least step × low below the main one; the ceiling
    // sits above that and below the main peak.
    SIDE_HILL_CEILING: (value, facts) => {
        const [step, , low] = gameText(
            'src/DarkNet/effects/authentication.ts',
            /\(i - passwordHillIndex\) \* (\d+)\) \* \(rng\.random\(\) \* ([\d.]+) \+ ([\d.]+)\)/,
        ).map(Number);
        const highestSideHill = facts.PEAK_ALTITUDE - step * low;

        assert.ok(
            value >= highestSideHill && value < facts.PEAK_ALTITUDE,
            `SIDE_HILL_CEILING ${value} is not in [${highestSideHill}, ${facts.PEAK_ALTITUDE})`,
        );
    },
};

const gameFacts = {};

for (const path of gameModules) Object.assign(gameFacts, await import(join(repoDir, path)));

test('every game-fact constant has a check, and every check a constant', () => {
    const checked = [...Object.keys(GAME_VALUES), ...Object.keys(GAME_BOUNDS)].sort();

    assert.deepEqual(Object.keys(gameFacts).sort(), checked);
});

for (const [name, expected] of Object.entries(GAME_VALUES)) {
    test(`game fact ${name} matches the game's source`, () => {
        assert.ok(name in gameFacts, `${name} is not exported by any data/game*.js`);
        assert.deepEqual(gameFacts[name], expected());
    });
}

for (const [name, check] of Object.entries(GAME_BOUNDS)) {
    test(`game fact ${name} is within the game's bound`, () => {
        assert.ok(name in gameFacts, `${name} is not exported by any data/game*.js`);
        check(gameFacts[name], gameFacts);
    });
}

//----------------------------------------------------------------------------
// The crawler copies CRAWLER_FILES to every darknet server it spreads to, so
// the list must hold every file the darknet scripts import.

/** The repository files `path` imports, directly or not, `path` included. */
function importClosure(path, seen = new Set()) {
    if (seen.has(path)) return seen;

    seen.add(path);

    for (const statement of parseModule(path).body) {
        if (statement.type !== 'ImportDeclaration' && !statement.source) continue;

        const target = normalize(join(dirname(path), statement.source.value));

        importClosure(target, seen);
    }

    return seen;
}

const darknetData = await import(join(dataDir, 'darknet.js'));

test('CRAWLER_FILES holds every darknet script and every file they import', () => {
    const needed = new Set(darknetData.DARKNET_SCRIPTS.flatMap((script) => [...importClosure(script)]));

    assert.deepEqual(
        [...needed].filter((file) => !darknetData.CRAWLER_FILES.includes(file)).sort(),
        [],
        'add these to CRAWLER_FILES, and bump CRAWLER_VERSION',
    );
});

test('MODULO_PROBES are coprime, at most 32, and multiply past any BigMo%od password', () => {
    const probes = darknetData.MODULO_PROBES;
    const gcd = (a, b) => (b === 0 ? a : gcd(b, a % b));
    // The server answers a guess n with (password % n) % (((n - 1) % 32) + 1),
    // which is password % n while n is at most 32.
    const [limit] = gameText('src/DarkNet/effects/authentication.ts', /\(\(\(input - 1\) % (\d+)\) \+ 1\)/);

    for (const probe of probes) assert.ok(probe <= Number(limit), `${probe} is over ${limit}`);

    for (const [i, a] of probes.entries())
        for (const b of probes.slice(i + 1)) assert.equal(gcd(a, b), 1, `${a} and ${b} share a factor`);

    assert.ok(
        probes.reduce((product, probe) => product * BigInt(probe), 1n) > 10n ** 13n,
        'the probes do not cover a 13-digit password',
    );
});
