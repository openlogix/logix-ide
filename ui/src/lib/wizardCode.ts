/**
 * A Wizard's code in a file starts and ends with marker lines (Logix
 * Engine's `docs/tool-api.md`, Wizard code). Logix Engine reads them
 * (find_wizard_code); these only tell whether a file or a line has one,
 * for the menus and to check a line before replacing it. As the engine,
 * they find the lines by their words alone (dashes, spaces and capitals
 * don't matter), and an end line needs no checksum.
 */
export const WIZARD_BEGIN = /^\s*\/\/[\s-]*begin\s+open\s+logix\s+wizard[\s-]*$/im;
export const WIZARD_END = /^\s*\/\/[\s-]*end\s+open\s+logix\s+wizard\b.*$/im;

