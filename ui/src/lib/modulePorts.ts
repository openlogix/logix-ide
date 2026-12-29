/**
 * The ports of a Verilog module, read from its header, for the Wizard
 * dialog's symbol (WizardDialog.svelte). A Wizard's code declares its
 * ports in the header, one a line (ANSI style), with an optional comment
 * after each, which the symbol shows as the port's hover text. A comment
 * line of its own starts a group of ports, such as "// SD card", which the
 * symbol draws as a section (Logix Catalog's docs/wizards.md).
 */

export type PortDirection = "input" | "output" | "inout";

export interface ModulePort {
  name: string;
  direction: PortDirection;
  /** Its range as written, such as "[7:0]" or "[WIDTH-1:0]"; empty for one bit. */
  range: string;
  /** The comment after it, if any. */
  comment: string;
  /** The name of its group, such as "SD card"; empty before the first one. */
  group: string;
}

const PORT =
  /^\s*(input|output|inout)\b\s*(?:wire|reg|logic|tri)?\s*(?:signed\s*)?(\[[^\]]*\])?\s*([A-Za-z_][A-Za-z0-9_$]*)/;

/** The first module's ports, in the order declared; none when its header can't be read. */
export function modulePorts(text: string): ModulePort[] {
  const start = text.search(/\bmodule\s+[A-Za-z_]/);
  if (start < 0) return [];
  // The port list: from the "(" after the name and its parameters, if any,
  // to its matching ")".
  let i = text.indexOf("(", start);
  const hash = text.indexOf("#", start);
  if (hash >= 0 && hash < i) i = text.indexOf("(", skipParens(text, text.indexOf("(", hash)));
  if (i < 0) return [];
  const end = skipParens(text, i);
  const list = text.slice(i + 1, end - 1);
  const ports: ModulePort[] = [];
  let group = "";
  for (const line of list.split("\n")) {
    const cut = line.indexOf("//");
    const code = cut >= 0 ? line.slice(0, cut) : line;
    const comment = cut >= 0 ? line.slice(cut + 2).trim() : "";
    if (comment && !code.trim()) group = comment;
    const m = PORT.exec(code);
    if (!m) continue;
    ports.push({
      direction: m[1] as PortDirection,
      range: (m[2] ?? "").replace(/\s+/g, ""),
      name: m[3],
      comment,
      group,
    });
  }
  return ports;
}

/** The index just past the ")" that closes the "(" at `open`, skipping comments. */
function skipParens(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (c === "/" && text[i + 1] === "/") {
      const nl = text.indexOf("\n", i);
      i = nl < 0 ? text.length : nl;
    } else if (c === "/" && text[i + 1] === "*") {
      const e = text.indexOf("*/", i + 2);
      i = e < 0 ? text.length : e + 1;
    } else if (c === "(") depth++;
    else if (c === ")" && --depth === 0) return i + 1;
  }
  return text.length;
}
