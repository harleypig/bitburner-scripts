// Password solvers for darknet servers, one per server model, keyed by the
// modelId that ns.dnet.getServerDetails reports. Every model in the game's
// src/DarkNet/Enums.ts ModelIds at v3.0.2 has one, except the Labyrinth,
// which is a maze walked with `go north` style commands rather than a
// password. Add a model by adding an entry to `solvers`.
//
// Nothing here calls `ns`: a solver works only through the tryPassword
// function it is handed, so importing this file costs no RAM, and the tests
// can drive a solver against the game's own password checker. The game's RAM
// calculator charges any name that matches an ns function, so no name here
// may be one: `attempt` would cost 10 GB as ns.codingcontract.attempt.

/** The character sets the game builds passwords from (dictionaryData.ts). */
export const DIGITS = '0123456789';
export const LETTERS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';

// Copied from the game's src/DarkNet/models/dictionaryData.ts and
// controllers/ServerGenerator.ts; a test fails if they drift from it.
export const DEFAULT_PASSWORDS = ['admin', 'password', '0000', '12345'];

export const DOG_NAMES = ['fido', 'spot', 'rover', 'max'];

export const EU_COUNTRIES = [
    'Austria',
    'Belgium',
    'Bulgaria',
    'Croatia',
    'Republic of Cyprus',
    'Czech Republic',
    'Denmark',
    'Estonia',
    'Finland',
    'France',
    'Germany',
    'Greece',
    'Hungary',
    'Ireland',
    'Italy',
    'Latvia',
    'Lithuania',
    'Luxembourg',
    'Malta',
    'Netherlands',
    'Poland',
    'Portugal',
    'Romania',
    'Slovakia',
    'Slovenia',
    'Spain',
    'Sweden',
];

export const COMMON_PASSWORDS = [
    '123456',
    'password',
    '12345678',
    'qwerty',
    '123456789',
    '12345',
    '1234',
    '111111',
    '1234567',
    'dragon',
    '123123',
    'baseball',
    'abc123',
    'football',
    'monkey',
    'letmein',
    '696969',
    'shadow',
    'master',
    '666666',
    'qwertyuiop',
    '123321',
    'mustang',
    '1234567890',
    'michael',
    '654321',
    'superman',
    '1qaz2wsx',
    '7777777',
    '121212',
    '0',
    'qazwsx',
    '123qwe',
    'trustno1',
    'jordan',
    'jennifer',
    'zxcvbnm',
    'asdfgh',
    'hunter',
    'buster',
    'soccer',
    'harley',
    'batman',
    'andrew',
    'tigger',
    'sunshine',
    'iloveyou',
    '2000',
    'charlie',
    'robert',
    'thomas',
    'hockey',
    'ranger',
    'daniel',
    'starwars',
    '112233',
    'george',
    'computer',
    'michelle',
    'jessica',
    'pepper',
    '1111',
    'zxcvbn',
    '555555',
    '11111111',
    '131313',
    'freedom',
    '777777',
    'pass',
    'maggie',
    '159753',
    'aaaaaa',
    'ginger',
    'princess',
    'joshua',
    'cheese',
    'amanda',
    'summer',
    'love',
    'ashley',
    '6969',
    'nicole',
    'chelsea',
    'biteme',
    'matthew',
    'access',
    'yankees',
    '987654321',
    'dallas',
    'austin',
    'thunder',
    'taylor',
    'matrix',
];

/** Every prime factor of a Factori-Os password is in one of these lists. */
export const SMALL_PRIMES = [
    2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89, 97,
];

export const LARGE_PRIMES = [
    1069, 1409, 1471, 1567, 1597, 1601, 1697, 1747, 1801, 1889, 1979, 1999, 2063, 2207, 2371, 2503, 2539, 2693, 2741,
    2753, 2801, 2819, 2837, 2909, 2939, 3169, 3389, 3571, 3761, 3881, 4217, 4289, 4547, 4729, 4789, 4877, 4943, 4951,
    4957, 5393, 5417, 5419, 5441, 5519, 5527, 5647, 5779, 5881, 6007, 6089, 6133, 6389, 6451, 6469, 6547, 6661, 6719,
    6841, 7103, 7549, 7559, 7573, 7691, 7753, 7867, 8053, 8081, 8221, 8329, 8599, 8677, 8761, 8839, 8963, 9103, 9199,
    9343, 9467, 9551, 9601, 9739, 9749, 9859,
];

/**
 * Large primes are only multiplied in above this difficulty
 * (getPasswordMadeUpOfPrimesProduct).
 */
export const LARGE_PRIME_DIFFICULTY = 12;

// Prime powers whose product, about 1.44e14, exceeds the largest BigMo%od
// password (13 digits). Each must be at most 32, where the server's reply
// to a guess n reduces to password % n.
const MODULO_PROBES = [32, 27, 25, 7, 11, 13, 17, 19, 23, 29, 31];

/**
 * KingOfTheHill: the main hill peaks at 10,000 m; the highest side hill at
 * 10,000 - 2,600 * 0.95.
 */
const PEAK_ALTITUDE = 10000;
const SIDE_HILL_CEILING = 7600;

/**
 * What one failed attempt told us, read from the server's log line for it.
 * @typedef {object} Feedback
 * @property {string} message
 * @property {string} data '' when the server gave none
 */

/**
 * @typedef {object} AttemptResult
 * @property {boolean} success
 * @property {Feedback | null} feedback null unless asked for, or when the logs could not be read
 */

/**
 * What a solver gets. `tryPassword` throws once the crawler gives up on the
 * server (attempts used up, server gone), so a solver need not check.
 * @typedef {object} SolverContext
 * @property {string} hostname
 * @property {{ modelId: string, passwordHint: string, data: string, passwordLength: number,
 *   passwordFormat: string, difficulty: number }} details
 * @property {(guess: string, wantFeedback?: boolean) => Promise<AttemptResult>} tryPassword
 */

/** @typedef {(ctx: SolverContext) => Promise<string | null>} Solver */

//----------------------------------------------------------------------------
/**
 * The characters a password of this format is built from, or null for a
 * format the game never generates for a solvable model.
 * @param {string} format DarknetServerDetails.passwordFormat
 */
export function charsetFor(format) {
    if (format === 'numeric') return DIGITS;

    if (format === 'alphabetic') return LETTERS;

    if (format === 'alphanumeric') return DIGITS + LETTERS;

    return null;
}

//----------------------------------------------------------------------------
/**
 * Finds the log line heartbleed returned for `guess`. The game logs each
 * attempt as JSON of { code, message, data, passwordAttempted }, among
 * plain-text noise and other scripts' attempts; the newest comes first.
 * @param {string[]} logs
 * @param {string} guess
 * @returns {Feedback | null}
 */
export function feedbackFor(logs, guess) {
    for (const line of logs) {
        let entry;

        try {
            entry = JSON.parse(line);
        } catch {
            continue;
        }

        if (entry === null || typeof entry !== 'object' || entry.passwordAttempted !== guess) continue;

        return { message: String(entry.message ?? ''), data: entry.data == null ? '' : String(entry.data) };
    }

    return null;
}

//----------------------------------------------------------------------------
/**
 * Tries each candidate in turn.
 * @param {SolverContext} ctx
 * @param {Iterable<string>} candidates
 */
async function tryAll(ctx, candidates) {
    for (const guess of candidates) if ((await ctx.tryPassword(guess)).success) return guess;

    return null;
}

//----------------------------------------------------------------------------
/**
 * The words of a dictionary that could be this server's password.
 * @param {SolverContext} ctx
 * @param {string[]} words
 */
function fitting(ctx, words) {
    const length = ctx.details.passwordLength;

    return length >= 0 ? words.filter((word) => word.length === length) : words;
}

//----------------------------------------------------------------------------
/** @param {string[]} words */
function dictionary(words) {
    return (ctx) => tryAll(ctx, fitting(ctx, words));
}

//----------------------------------------------------------------------------
/**
 * The smallest and largest numeric password of `length` digits; the game
 * strips leading zeros, so only a one-digit password starts with 0.
 * @param {number} length
 */
function numericRange(length) {
    return [length > 1 ? 10 ** (length - 1) : 0, 10 ** length - 1];
}

//----------------------------------------------------------------------------
/**
 * Binary search, guided by whether each guess was too high.
 * @param {SolverContext} ctx
 * @param {number} low
 * @param {number} high
 * @param {(feedback: Feedback) => boolean | null} tooHigh null when the reply makes no sense
 */
async function bisect(ctx, low, high, tooHigh) {
    while (low <= high) {
        const guess = String(Math.floor((low + high) / 2));
        const result = await ctx.tryPassword(guess, true);

        if (result.success) return guess;

        if (result.feedback === null) return null;

        const isHigh = tooHigh(result.feedback);

        if (isHigh === null) return null;

        if (isHigh) high = Number(guess) - 1;
        else low = Number(guess) + 1;
    }

    return null;
}

//----------------------------------------------------------------------------
/**
 * Reads a too-high / too-low reply.
 * @param {string} highWord the reply when the guess was too high
 * @param {string} lowWord the reply when it was too low
 * @returns {(feedback: Feedback) => boolean | null}
 */
function direction(highWord, lowWord) {
    return (feedback) => {
        if (feedback.data === highWord) return true;

        if (feedback.data === lowWord) return false;

        return null;
    };
}

//----------------------------------------------------------------------------
/**
 * Roman numerals as the game writes them, `nulla` being zero.
 * @param {string} text
 */
export function decodeRoman(text) {
    if (text.trim().toLowerCase() === 'nulla') return 0;

    const values = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
    let total = 0;
    let previous = 0;

    for (const char of [...text.trim()].reverse()) {
        const value = values[char];

        total += value < previous ? -value : value;

        previous = value;
    }

    return total;
}

//----------------------------------------------------------------------------
/**
 * A number written in a possibly fractional base, digits 0-9 then A-Z.
 * @param {string} digits
 * @param {number} base
 */
export function parseBaseN(digits, base) {
    const symbols = DIGITS + LETTERS.slice(26);
    let place = digits.split('.')[0].length - 1;
    let total = 0;

    for (const char of digits) {
        if (char === '.') continue;

        total += symbols.indexOf(char) * base ** place;

        place--;
    }

    return total;
}

//----------------------------------------------------------------------------
/**
 * Evaluates a MathML expression without eval. The game decorates it with
 * look-alike operators, an `ns.exit(),` inside a parenthesis, and code
 * after a comma, all of which its own cleanArithmeticExpression drops.
 * @param {string} expression
 * @returns {number} NaN if it cannot be read
 */
export function evaluateExpression(expression) {
    const cleaned = expression
        .replaceAll('ҳ', '*')
        .replaceAll('÷', '/')
        .replaceAll('➕', '+')
        .replaceAll('➖', '-')
        .replaceAll('ns.exit(),', '')
        .split(',')[0];
    const tokens = cleaned.match(/\d*\.?\d+|[-+*/()]/g) ?? [];
    let at = 0;

    const factor = () => {
        const token = tokens[at++];

        if (token === '-') return -factor();

        if (token === '(') {
            const value = sum();

            at++;

            return value;
        }

        return Number(token);
    };

    const product = () => {
        let value = factor();

        while (tokens[at] === '*' || tokens[at] === '/')
            value = tokens[at++] === '*' ? value * factor() : value / factor();

        return value;
    };

    const sum = () => {
        let value = product();

        while (tokens[at] === '+' || tokens[at] === '-')
            value = tokens[at++] === '+' ? value + product() : value - product();

        return value;
    };

    return tokens.length === 0 ? Number.NaN : sum();
}

//----------------------------------------------------------------------------
/**
 * Every distinct ordering of `chars`, without a leading zero unless it is
 * one character long.
 * @param {string} chars
 */
export function distinctPermutations(chars) {
    const sorted = [...chars].sort();
    const used = sorted.map(() => false);
    const results = [];
    const current = [];

    const extend = () => {
        if (current.length === sorted.length) {
            results.push(current.join(''));
            return;
        }

        for (let i = 0; i < sorted.length; i++) {
            if (used[i] || (i > 0 && sorted[i] === sorted[i - 1] && !used[i - 1])) continue;

            if (current.length === 0 && sorted[i] === '0' && sorted.length > 1) continue;

            used[i] = true;
            current.push(sorted[i]);
            extend();
            current.pop();
            used[i] = false;
        }
    };

    extend();

    return results;
}

//----------------------------------------------------------------------------
/**
 * Sum of squared digit differences, what PHP 5.4 reports as an RMS deviation.
 * @param {string} a
 * @param {string} b
 */
function squaredError(a, b) {
    let total = 0;

    for (let i = 0; i < a.length; i++) total += (Number(a[i]) - Number(b[i])) ** 2;

    return total;
}

//----------------------------------------------------------------------------
/** @type {Solver} */
async function sortedEcho(ctx) {
    const chars = ctx.details.data || (ctx.details.passwordHint.trim().split(/\s+/).at(-1) ?? '');
    let candidates = distinctPermutations(chars);

    // Under five characters, or at the wrong length, it says no more.
    if (chars.length < 5) return tryAll(ctx, candidates);

    while (candidates.length > 0) {
        const guess = candidates[0];
        const result = await ctx.tryPassword(guess, true);

        if (result.success) return guess;

        const deviation = result.feedback?.data.match(/RMS Deviation:([\d.]+)/);

        if (!deviation) return null;

        // Recovered exactly: the error is an integer and three decimals of a
        // deviation of at most 9 over at most 9 digits round to well under
        // 0.5.
        const error = Math.round(Number(deviation[1]) ** 2 * guess.length);

        candidates = candidates.filter((candidate) => candidate !== guess && squaredError(guess, candidate) === error);
    }

    return null;
}

//----------------------------------------------------------------------------
/**
 * Finds a password from a count of characters in the right place, as
 * DeepGreen and RateMyPix.Auth report. Counts each character first, then
 * places them one position at a time against a filler character.
 * @param {SolverContext} ctx
 * @param {(feedback: Feedback) => number | null} exactCount
 */
async function solveByExactCount(ctx, exactCount) {
    const length = ctx.details.passwordLength;
    const charset = charsetFor(ctx.details.passwordFormat);

    if (charset === null || length < 1) return null;

    const ask = async (guess) => {
        const result = await ctx.tryPassword(guess, true);

        if (result.success) return { found: guess };

        const count = result.feedback === null ? null : exactCount(result.feedback);

        if (count === null || Number.isNaN(count)) throw Object.assign(new Error('unreadable reply'), { giveUp: true });

        return { count };
    };

    const counts = new Map();
    let counted = 0;

    for (const char of charset) {
        if (counted === length) {
            counts.set(char, 0);
            continue;
        }

        const reply = await ask(char.repeat(length));

        if (reply.found !== undefined) return reply.found;

        counts.set(char, reply.count);
        counted += reply.count;
    }

    // A filler absent from the password makes each probe's answer 0 or 1;
    // a present one shifts it by its count, which is known.
    const filler = charset.split('').find((char) => counts.get(char) === 0) ?? charset[0];
    const fillerCount = counts.get(filler);
    const remaining = new Map([...counts].filter(([, count]) => count > 0));
    const password = [];

    for (let position = 0; position < length; position++) {
        const options = [...remaining.keys()];

        for (let i = 0; i < options.length && password[position] === undefined; i++) {
            const char = options[i];

            if (i === options.length - 1) {
                password[position] = char;
                break;
            }

            if (char === filler) continue;

            const probe = filler.repeat(position) + char + filler.repeat(length - position - 1);
            const reply = await ask(probe);

            if (reply.found !== undefined) return reply.found;

            if (reply.count === fillerCount + 1) password[position] = char;
            else if (reply.count === fillerCount - 1) password[position] = filler;
        }

        const placed = password[position];

        if (placed === undefined) return null;

        remaining.set(placed, remaining.get(placed) - 1);

        if (remaining.get(placed) === 0) remaining.delete(placed);
    }

    return tryAll(ctx, [password.join('')]);
}

//----------------------------------------------------------------------------
/** @type {Solver} */
async function yesnt(ctx) {
    const length = ctx.details.passwordLength;
    const charset = charsetFor(ctx.details.passwordFormat);

    if (charset === null || length < 1) return null;

    const known = new Array(length).fill(null);

    for (const char of charset) {
        const guess = known.map((k) => k ?? char).join('');
        const result = await ctx.tryPassword(guess, true);

        if (result.success) return guess;

        if (result.feedback === null) return null;

        result.feedback.data.split(',').forEach((answer, i) => {
            if (answer === 'yes') known[i] = guess[i];
        });

        if (known.every((k) => k !== null)) return tryAll(ctx, [known.join('')]);
    }

    return null;
}

//----------------------------------------------------------------------------
/** @type {Solver} */
async function timingAttack(ctx) {
    const length = ctx.details.passwordLength;
    const charset = charsetFor(ctx.details.passwordFormat);

    if (charset === null || length < 1) return null;

    let known = '';

    while (known.length < length) {
        let advanced = false;

        for (const char of charset) {
            const guess = (known + char).padEnd(length, charset[0]);
            const result = await ctx.tryPassword(guess, true);

            if (result.success) return guess;

            const mismatch = result.feedback?.message.match(/\((-?\d+)\)/);

            if (!mismatch) return null;

            // Every character before the first mismatch is right.
            const index = Number(mismatch[1]);

            if (index > known.length) {
                known = guess.slice(0, index);
                advanced = true;
                break;
            }
        }

        if (!advanced) return null;
    }

    return tryAll(ctx, [known]);
}

//----------------------------------------------------------------------------
/** @type {Solver} */
async function divisibility(ctx) {
    const primes = [...SMALL_PRIMES];

    if (ctx.details.difficulty > LARGE_PRIME_DIFFICULTY) primes.push(...LARGE_PRIMES);

    let product = 1n;

    for (const prime of primes) {
        // A divisor probe equal to the password is accepted as it.
        while (true) {
            const guess = String(product * BigInt(prime));
            const result = await ctx.tryPassword(guess, true);

            if (result.success) return guess;

            if (result.feedback?.data !== 'true') break;

            product *= BigInt(prime);
        }

        if (prime === SMALL_PRIMES.at(-1) && (await ctx.tryPassword(String(product))).success) return String(product);
    }

    return tryAll(ctx, [String(product)]);
}

//----------------------------------------------------------------------------
/** @type {Solver} */
async function tripleModulo(ctx) {
    let value = 0n;
    let modulus = 1n;

    for (const probe of MODULO_PROBES) {
        const result = await ctx.tryPassword(String(probe), true);

        if (result.success) return String(probe);

        const remainder = Number(result.feedback?.data);

        if (result.feedback === null || !Number.isInteger(remainder)) return null;

        // Chinese remainder theorem, one modulus at a time.
        const n = BigInt(probe);

        while (value % n !== BigInt(remainder)) value += modulus;

        modulus *= n;
    }

    return tryAll(ctx, [String(value)]);
}

//----------------------------------------------------------------------------
/** @type {Solver} */
async function kingOfTheHill(ctx) {
    const length = ctx.details.passwordLength;
    const [low, high] = numericRange(length);

    if (length < 3)
        return tryAll(
            ctx,
            Array.from({ length: high - low + 1 }, (_, i) => String(low + i)),
        );

    // Hill width, as getKingOfTheHillAltitude sets it.
    const width = 10 ** (length - 2) + 1;

    const altitude = async (x) => {
        const guess = String(Math.round(x));
        const result = await ctx.tryPassword(guess, true);

        if (result.success) return { found: guess };

        const value = Number(result.feedback?.data);

        if (result.feedback === null || Number.isNaN(value))
            throw Object.assign(new Error('no altitude'), { giveUp: true });

        return { value };
    };

    // Samples a width apart: the one nearest the main peak beats any side
    // hill, so the scan stops there.
    let best = { x: low, value: -1 };

    for (let x = low; x <= high + width; x += width) {
        const reply = await altitude(x);

        if (reply.found !== undefined) return reply.found;

        if (reply.value > best.value) best = { x, value: reply.value };

        if (reply.value > SIDE_HILL_CEILING) break;
    }

    // Near the main peak the altitude is one Gaussian, so its distance from
    // the peak follows from its height; step to whichever side is higher.
    for (let step = 0; step < 30; step++) {
        const distance = width * Math.sqrt(Math.max(Math.log(PEAK_ALTITUDE / best.value), 0));
        const tries = distance < 0.5 ? [best.x, best.x - 1, best.x + 1] : [best.x - distance, best.x + distance];
        let moved = false;

        for (const x of tries) {
            const reply = await altitude(x);

            if (reply.found !== undefined) return reply.found;

            if (reply.value > best.value) {
                best = { x: Math.round(x), value: reply.value };
                moved = true;
            }
        }

        if (!moved && distance < 0.5) return null;
    }

    return null;
}

//----------------------------------------------------------------------------
/** @type {Solver} */
async function packetSniffer(ctx) {
    const length = ctx.details.passwordLength;
    const charset = charsetFor(ctx.details.passwordFormat);

    if (charset === null || length < 1) return null;

    const usable = (text) => [...text].every((char) => charset.includes(char));
    const escaped = ctx.hostname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const labelled = new RegExp(` ${escaped}:(\\S+) `);
    let candidates = null;
    let guess = charset[0].repeat(length);

    // Each failed attempt captures fresh traffic with the password somewhere
    // in it; keep the substrings every capture shares.
    for (let capture = 0; capture < 20; capture++) {
        const result = await ctx.tryPassword(guess, true);

        if (result.success) return guess;

        if (result.feedback === null) return null;

        const traffic = result.feedback.data;
        const match = traffic.match(labelled);

        if (match && match[1].length === length) {
            guess = match[1];
            continue;
        }

        const seen = new Set();

        for (let i = 0; i + length <= traffic.length; i++) {
            const piece = traffic.slice(i, i + length);

            if (usable(piece)) seen.add(piece);
        }

        candidates = candidates === null ? seen : new Set([...candidates].filter((piece) => seen.has(piece)));
        candidates.delete(guess);

        if (candidates.size === 0) return null;

        [guess] = candidates;
    }

    return null;
}

//----------------------------------------------------------------------------
/**
 * The solver for each server model, keyed by modelId.
 * @type {Record<string, Solver>}
 */
export const solvers = {
    ZeroLogon: (ctx) => tryAll(ctx, ['']),
    'DeskMemo_3.1': (ctx) => tryAll(ctx, [ctx.details.passwordHint.trim().split(/\s+/).at(-1) ?? '']),
    'FreshInstall_1.0': dictionary(DEFAULT_PASSWORDS),
    'CloudBlare(tm)': (ctx) => tryAll(ctx, [ctx.details.data.replace(/[^0-9]/g, '')]),
    Laika4: dictionary(DOG_NAMES),
    TopPass: dictionary(COMMON_PASSWORDS),
    'EuroZone Free': dictionary(EU_COUNTRIES),
    // Twice the buffer of one repeated character overwrites the expected
    // value with what was typed, so the two halves compare equal.
    Pr0verFl0: (ctx) => {
        const length =
            ctx.details.passwordLength > 0
                ? ctx.details.passwordLength
                : Number(ctx.details.passwordHint.match(/(\d+) bytes/)?.[1]);

        return Number.isInteger(length) && length > 0 ? tryAll(ctx, ['A'.repeat(length * 2)]) : Promise.resolve(null);
    },
    'PHP 5.4': sortedEcho,
    DeepGreen: (ctx) => solveByExactCount(ctx, (feedback) => Number(feedback.data.split(',')[0])),
    'RateMyPix.Auth': (ctx) => solveByExactCount(ctx, (feedback) => (feedback.data.match(/\u{1F336}/gu) ?? []).length),
    NIL: yesnt,
    '2G_cellular': timingAttack,
    'PrimeTime 2': (ctx) => {
        let rest = Number(ctx.details.data);
        let largest = 1;

        for (let factor = 2; factor * factor <= rest; factor++) {
            while (rest % factor === 0) {
                largest = factor;
                rest /= factor;
            }
        }

        return tryAll(ctx, [String(rest > 1 ? rest : largest)]);
    },
    BellaCuore: (ctx) => {
        const [first, second] = ctx.details.data.split(',');

        if (second === undefined) return tryAll(ctx, [String(decodeRoman(first))]);

        return bisect(ctx, decodeRoman(first), decodeRoman(second), direction('ALTUS NIMIS', 'PARUM BREVIS'));
    },
    'AccountsManager_4.2': (ctx) => {
        const [low, high] = numericRange(ctx.details.passwordLength);

        return bisect(ctx, low, high, direction('Lower', 'Higher'));
    },
    110100100: (ctx) =>
        tryAll(ctx, [
            ctx.details.data
                .split(' ')
                .map((bits) => String.fromCharCode(Number.parseInt(bits, 2)))
                .join(''),
        ]),
    OctantVoxel: (ctx) => {
        const [base, digits] = ctx.details.data.split(',');

        return tryAll(ctx, [String(Math.round(parseBaseN(digits, Number(base))))]);
    },
    MathML: (ctx) => tryAll(ctx, [String(evaluateExpression(ctx.details.data))]),
    'Factori-Os': divisibility,
    'BigMo%od': tripleModulo,
    KingOfTheHill: kingOfTheHill,
    OpenWebAccessPoint: packetSniffer,
    OrdoXenos: (ctx) => {
        const [masked, masks] = ctx.details.data.split(';');
        const bytes = (masks ?? '').split(' ').map((bits) => Number.parseInt(bits, 2));

        return tryAll(ctx, [
            masked
                .split('')
                .map((char, i) => String.fromCharCode(char.charCodeAt(0) ^ bytes[i]))
                .join(''),
        ]);
    },
};
