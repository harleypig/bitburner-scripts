// Types commands into the game's Terminal through its React input, the way
// scan.js does. Unofficial: it relies on the page's markup, and works only
// while the Terminal is the page showing.
//
// Never submit while the input is disabled. The game disables it while a
// command such as `backdoor` runs, and a submit then throws inside the
// game's executeCommands, whose cleanup cancels the running command
// (src/Terminal/Terminal.ts, executeCommand and its finally block).

/** @returns {HTMLInputElement | null} */
function terminalInput() {
    // biome-ignore lint/security/noGlobalEval: the bare name `document` costs 25 GB of RAM, and the game's calculator does not look inside a string.
    return eval('document').getElementById('terminal-input');
}

//----------------------------------------------------------------------------
/**
 * Whether the Terminal can take a command.
 * @returns {'missing' | 'busy' | 'idle'} missing when another page is showing
 */
export function terminalState() {
    const input = terminalInput();

    if (!input) return 'missing';

    return input.disabled ? 'busy' : 'idle';
}

//----------------------------------------------------------------------------
/**
 * Types `command` and presses Enter, only if the Terminal is idle.
 * `a;b;c` runs in order, each waiting for the one before to finish.
 * @param {string} command
 * @returns {boolean} false if nothing was typed
 */
export function typeCommand(command) {
    const input = terminalInput();

    if (!input || input.disabled) return false;

    const propsKey = Object.keys(input).find((key) => key.startsWith('__reactProps'));

    if (!propsKey) return false;

    input.value = command;
    input[propsKey].onChange({ target: input });

    // onChange re-renders at once and replaces the handlers; the old onKeyDown
    // would submit the value from before the change, which is empty.
    input[propsKey].onKeyDown({ key: 'Enter', preventDefault: () => {} });

    return true;
}
