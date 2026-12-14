/**
 * A Wizard's code in a file starts and ends with marker lines (Logix
 * Engine's `docs/tool-api.md`, Wizard code). Logix Engine reads them
 * (find_wizard_code); these only tell whether a file or a line has one,
 * for the menus and to check a line before replacing it.
 */
export const WIZARD_BEGIN = /^\s*\/\/ ---- Open Logix .+?: begin ----\s*$/m;
export const WIZARD_END = /^\s*\/\/ ---- Open Logix .+?: end \(#[0-9a-f]{4}\) ----\s*$/m;

