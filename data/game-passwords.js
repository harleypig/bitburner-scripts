// The character sets, word lists and numbers the game builds darknet
// passwords from, for the solvers in lib/darknet-solvers.js. Game data,
// copied from the game's source at the targeted version: correct a value
// only to match the game. Data only: no functions, no imports, no `ns`.
// tests/data-modules.test.mjs checks each against the game's source.

/** The character sets the game builds passwords from (dictionaryData.ts). */
export const DIGITS = '0123456789';
export const LETTERS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';

// From src/DarkNet/models/dictionaryData.ts, and the primes from
// controllers/ServerGenerator.ts.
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

/**
 * KingOfTheHill: the main hill peaks at 10,000 m and the highest side hill
 * at 10,000 - 2,600 * 0.95 = 7,530 m (getKingOfTheHillAltitude). Hills
 * overlap, so a reading on a side hill can reach about 7,594 m, while the
 * scan's sample nearest the main peak, at most half a hill width off it,
 * reads at least 10,000 * e^-0.25, about 7,788 m. The ceiling sits between.
 */
export const PEAK_ALTITUDE = 10000;
export const SIDE_HILL_CEILING = 7600;
