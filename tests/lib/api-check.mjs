// Checks `ns.*` references in script text against the game's API definitions.
//
// It reads text, not syntax, on purpose: the game's own API-break scan is a
// text search, so a stale name inside a comment or a command string (the
// scripts run many calls as strings through temp scripts) matters as much as
// one in live code.

/**
 * Parse the top-level members of every `interface X {}` and `type X = {}`
 * block in the game's NetscriptDefinitions.d.ts.
 * @param {string} definitions The text of NetscriptDefinitions.d.ts
 * @returns {Map<string, Map<string, {type: string|null, deprecated: boolean}>>}
 */
export function parseDefinitions(definitions) {
    const types = new Map();

    const block = /^(?:export )?(?:declare )?(?:interface (\w+)[^{\n]*|type (\w+) = )\{\n([\s\S]*?)^\}/gm;

    // A member is a 2-space-indented name; deeper indentation is a nested type
    // literal. The doc comment group must not run past its own closing marker,
    // or one comment could swallow the members between it and a later one.
    const member = /((?:^  \/\*\*(?:(?!\*\/)[\s\S])*\*\/\n)?)^  (?:readonly )?(\w+)\??(?:: (\w+);|\s*[(:<])/gm;

    for (const [, interfaceName, typeName, body] of definitions.matchAll(block)) {
        const members = new Map();

        for (const [, doc, name, type] of body.matchAll(member))
            members.set(name, { type: type ?? null, deprecated: doc.includes('@deprecated') });

        types.set(interfaceName ?? typeName, members);
    }

    return types;
}

/**
 * Find references to API members that do not exist or are deprecated.
 * @param {string} text Script source
 * @param {ReturnType<typeof parseDefinitions>} types
 * @returns {{problems: {line: number, reference: string, kind: 'unknown'|'deprecated'}[], checked: number}}
 */
export function checkText(text, types) {
    const problems = [];
    let checked = 0;

    text.split('\n').forEach((lineText, index) => {
        for (const [, chain] of lineText.matchAll(/\bns((?:\.\w+)+)/g)) {
            let owner = types.get('NS');
            let reference = 'ns';

            // Walk the chain for as long as each step's type is one we parsed;
            // past that (a call's return value, an array, a primitive) the
            // definitions cannot tell us what is valid.
            for (const segment of chain.slice(1).split('.')) {
                reference += `.${segment}`;
                checked++;

                const found = owner.get(segment);

                if (!found) {
                    problems.push({ line: index + 1, reference, kind: 'unknown' });
                    break;
                }

                if (found.deprecated)
                    problems.push({ line: index + 1, reference, kind: 'deprecated' });

                owner = types.get(found.type);

                if (!owner)
                    break;
            }
        }
    });

    return { problems, checked };
}
