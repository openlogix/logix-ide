/**
 * A Wizard's code in a file starts and ends with marker lines (Logix
 * Engine's `docs/tool-api.md`, Wizard code). Logix Engine reads them
 * (find_wizard_code); these only tell whether a file or a line has one,
 * for the menus and to check a line before replacing it.
 */
export const WIZARD_BEGIN = /^\s*\/\/ ---- Open Logix .+?: begin ----\s*$/m;
export const WIZARD_END = /^\s*\/\/ ---- Open Logix .+?: end \(#[0-9a-f]{4}\) ----\s*$/m;

/**
 * Whether a text has a Wizard's wrapper module: a `module` line between a
 * Wizard's begin and end lines (code inside another module has none).
 */
export function wizardModuleLines(text: string): boolean {
  let inside = false;
  for (const line of text.split("\n")) {
    if (WIZARD_BEGIN.test(line)) inside = true;
    else if (WIZARD_END.test(line)) inside = false;
    else if (inside && /^\s*module\s+[A-Za-z_]/.test(line)) return true;
  }
  return false;
}
