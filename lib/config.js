// A script's options and its log. Each option's default is in the script's
// argsSchema; a JSON file named after the script, `<script>.config.txt`,
// overrides defaults for every run, and the command line overrides both.
// `--help` lists the options, each described by the `//` comment on its
// argsSchema row or, failing that, the comment lines just above it.
// Every ns call here costs 0 GB.

/** @typedef {[string, string | number | boolean | string[]][]} ArgsSchema */

//----------------------------------------------------------------------------
/**
 * Prints `message` to the script's log and, if asked, to the terminal.
 * @param {NS} ns
 * @param {string} message
 * @param {boolean} [alsoTerminal]
 * @returns {string} the message
 */
export function log(ns, message, alsoTerminal = false) {
    ns.print(message);

    if (alsoTerminal) ns.tprint(message);

    return message;
}

//----------------------------------------------------------------------------
/** How an option is written on the command line, as ns.flags reads it. */
const flag = (name) => (name.length === 1 ? '-' : '--') + name;

//----------------------------------------------------------------------------
/**
 * The `no-<name>` option for each true/false option, as [no-<name>, name],
 * except where `no-<name>` is itself an option: that one keeps its meaning.
 * @param {ArgsSchema} schema
 * @returns {[string, string][]}
 */
function negations(schema) {
    const names = new Set(schema.map(([name]) => name));

    return schema
        .filter(([name, value]) => typeof value === 'boolean' && !names.has(`no-${name}`))
        .map(([name]) => [`no-${name}`, name]);
}

//----------------------------------------------------------------------------
/**
 * Where `name` was last given among the arguments ns.flags reads as
 * options, or -1. Like ns.flags, it reads `--name=value` as `--name`,
 * `-ab` as `-a -b`, and nothing after `--`.
 * @param {ScriptArg[]} args
 * @param {string} name
 * @returns {number}
 */
function lastGiven(args, name) {
    const end = args.indexOf('--');
    const options = end === -1 ? args : args.slice(0, end);

    const names = (arg) => {
        if (typeof arg !== 'string' || !arg.startsWith('-')) return [];

        return arg.startsWith('--') ? [arg.slice(2).split('=')[0]] : [...arg.slice(1)];
    };

    return options.findLastIndex((arg) => names(arg).includes(name));
}

//----------------------------------------------------------------------------
/**
 * The overrides in a config file's text: a JSON object, or an array of
 * [name, value] pairs. Throws on bad JSON, an unknown name, or a value of
 * another type than the option's default.
 * @param {string} text
 * @param {ArgsSchema} argsSchema
 * @returns {Record<string, string | number | boolean | string[]>}
 */
function parseOverrides(text, argsSchema) {
    let overrides = JSON.parse(text);

    if (Array.isArray(overrides)) overrides = Object.fromEntries(overrides);

    if (overrides === null || typeof overrides !== 'object') throw new Error('it is not a JSON object');

    const defaults = Object.fromEntries(argsSchema);

    for (const [name, value] of Object.entries(overrides)) {
        if (!Object.hasOwn(defaults, name))
            throw new Error(`"${name}" is not an option; the options are ${Object.keys(defaults).join(', ')}`);

        if (typeof value !== typeof defaults[name])
            throw new Error(`"${name}" is ${JSON.stringify(value)}, but its default is a ${typeof defaults[name]}`);
    }

    return overrides;
}

//----------------------------------------------------------------------------
/**
 * Each option's description, from the script's own argsSchema rows: the
 * `//` comment on the row, or else the comment lines just above it.
 * @param {string} source the script's text
 * @returns {Map<string, string>}
 */
function optionNotes(source) {
    const notes = new Map();
    const start = source.indexOf('argsSchema = [');

    if (start === -1) return notes;

    let above = [];

    for (const line of source.slice(start).split('\n').slice(1)) {
        const text = line.trim();

        if (text.startsWith(']')) break;

        // match, not RegExp's exec: the game charges the name exec as
        // ns.exec, 1.3 GB, to every script importing this.
        const comment = text.match(/^\/\/\s*(.*)$/);

        if (comment) {
            above.push(comment[1]);
            continue;
        }

        const row = text.match(/^\[\s*'([^']+)'.*?\],?\s*(?:\/\/\s*(.*))?$/);

        if (row) notes.set(row[1], row[2] ?? above.join(' '));

        above = [];
    }

    return notes;
}

//----------------------------------------------------------------------------
/**
 * The --help text: each option, its default, any config file override,
 * and its description.
 * @param {NS} ns
 * @param {ArgsSchema} argsSchema the script's defaults
 * @param {ArgsSchema} schema the defaults with the config file applied
 * @param {string} configFile
 */
function helpText(ns, argsSchema, schema, configFile) {
    const script = ns.getScriptName();
    const notes = optionNotes(ns.read(script));

    const cells = argsSchema.map(([name, value], i) => [
        flag(name),
        JSON.stringify(value) + (schema[i][1] === value ? '' : ` (${configFile}: ${JSON.stringify(schema[i][1])})`),
        notes.get(name) ?? '',
    ]);

    const nameWidth = Math.max(...cells.map(([name]) => name.length));
    const valueWidth = Math.max(...cells.map(([, value]) => value.length));
    const rows = cells.map(([name, value, note]) =>
        `\n  ${name.padEnd(nameWidth)}  ${value.padEnd(valueWidth)}  ${note}`.trimEnd(),
    );

    return (
        `${script} options, with their defaults:${rows.join('')}` +
        '\nA true/false option takes no value: naming it sets it to true, and --no-<name> sets it to false.' +
        `\nDefaults can be overridden in ${configFile}, as JSON: { "name": value, ... }.`
    );
}

//----------------------------------------------------------------------------
/**
 * The script's options: the defaults in `argsSchema`, overridden by the
 * script's config file, then by the command line. On --help, or a bad
 * config file or argument, it says so on the terminal and returns null.
 * @param {NS} ns
 * @param {ArgsSchema} argsSchema
 * @returns {ReturnType<NS['flags']> | null}
 */
export function getConfiguration(ns, argsSchema) {
    const script = ns.getScriptName();
    const configFile = `${script}.config.txt`;
    const text = ns.read(configFile);
    let schema = argsSchema;

    if (text !== '') {
        try {
            const overrides = parseOverrides(text, argsSchema);

            schema = argsSchema.map(([name, value]) => [
                name,
                Object.hasOwn(overrides, name) ? overrides[name] : value,
            ]);
        } catch (error) {
            log(ns, `ERROR: ${configFile} was not applied: ${error.message}\nIt holds:\n${text}`, true);
            return null;
        }
    }

    if (ns.args.includes('--help')) {
        log(ns, helpText(ns, argsSchema, schema, configFile), true);
        return null;
    }

    const negated = negations(schema);
    let options;

    try {
        options = ns.flags([
            ...schema,
            ...negated.map(([negation]) => /** @type {[string, boolean]} */ ([negation, false])),
        ]);
    } catch (error) {
        log(ns, `ERROR: ${error.message}\n${helpText(ns, argsSchema, schema, configFile)}`, true);
        return null;
    }

    // Of --name and --no-name, the one given last wins.
    for (const [negation, name] of negated) {
        if (lastGiven(ns.args, negation) > lastGiven(ns.args, name)) options[name] = false;

        delete options[negation];
    }

    // ns.flags turns a number option's unparsable value into NaN.
    const notNumbers = schema.filter(([name, value]) => typeof value === 'number' && Number.isNaN(options[name]));

    if (notNumbers.length > 0) {
        log(ns, `ERROR: Not a number: ${notNumbers.map(([name]) => flag(name)).join(', ')}.`, true);
        return null;
    }

    const changed = argsSchema
        .filter(([name, value]) => options[name] !== value)
        .map(([name]) => `${flag(name)} ${JSON.stringify(options[name])}`);

    if (changed.length > 0) log(ns, `INFO: Options changed from their defaults: ${changed.join(', ')}.`);

    return options;
}
