/**
 * A Wizard's code in a file starts and ends with marker lines (Logix
 * Engine's `docs/tool-api.md`, Wizard code). Logix Engine reads them
 * (find_wizard_code); this finds them only to show a block's module
 * alone (moduleCode), for the Wizard dialog and the Wizards page. As the
 * engine,
 * they find the lines by their words alone (dashes, spaces and capitals
 * don't matter), and an end line needs no checksum.
 */
const WIZARD_BEGIN = /^\s*\/\/[\s-]*begin\s+open\s+logix\s+wizard[\s-]*$/im;
const WIZARD_END = /^\s*\/\/[\s-]*end\s+open\s+logix\s+wizard\b.*$/im;


/**
 * A Wizard's code without its marks: the lines between its begin and end
 * lines, after the hint and the values it was made with (the JSON from the
 * `// {` line to the `// }` line, Logix Engine's `docs/tool-api.md`), so
 * the module and its own comments, those above it included (what it does
 * and how to use it). As Logix Engine, the values end at the first `}`
 * right after `// ` (inner braces are indented); without one, every
 * comment line that opens the block is left out. Text without a begin
 * line is given as it is.
 */
export function moduleCode(block: string): string {
  const lines = block.split("\n");
  const begin = lines.findIndex((l) => new RegExp(WIZARD_BEGIN.source, "i").test(l));
  if (begin < 0) return block;
  let end = lines.findIndex((l, i) => i > begin && new RegExp(WIZARD_END.source, "i").test(l));
  if (end < 0) end = lines.length;
  // The comment lines that open the block: the hint, the values, then the
  // module's own comments.
  let i = begin + 1;
  while (i < end && /^\s*\/\//.test(lines[i])) i++;
  const values = lines.slice(begin + 1, i).findIndex((l) => /^\s*\/\/ ?\}\s*$/.test(l));
  if (values >= 0) i = begin + 2 + values;
  return lines.slice(i, end).join("\n");
}
