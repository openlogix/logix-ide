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


/**
 * A Wizard's code without its marks: the lines between its begin and end
 * lines, after the comment lines that open the block (the hint and the
 * values it was made with), so the module and its own comments. Text
 * without a begin line is given as it is.
 */
export function moduleCode(block: string): string {
  const lines = block.split("\n");
  const begin = lines.findIndex((l) => new RegExp(WIZARD_BEGIN.source, "i").test(l));
  if (begin < 0) return block;
  let end = lines.findIndex((l, i) => i > begin && new RegExp(WIZARD_END.source, "i").test(l));
  if (end < 0) end = lines.length;
  let i = begin + 1;
  while (i < end && /^\s*\/\//.test(lines[i])) i++;
  return lines.slice(i, end).join("\n");
}
