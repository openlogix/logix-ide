// How the Code Wizards page and a Wizard's window name things: the Wizard
// after its group, as Project > Add Wizard Module leads to it, and the
// modules by their names.
import type { WizardList, WizardModule } from "./backend";

/** What goes before a Wizard's name, such as "Math > "; empty for a group Logix Engine doesn't list. */
export function groupPrefix(groups: WizardList["groups"], group: string): string {
  const name = groups.find((g) => g.id === group)?.name;
  return name ? `${name} > ` : "";
}

/**
 * The Wizards file with this module alone, on or off, for its diagram: every
 * other line is empty, so its lines keep their numbers (Go to source).
 */
export function moduleAlone(text: string, module: WizardModule): string {
  const { first_line, last_line } = module.code;
  return text
    .split("\n")
    .map((line, i) => (first_line <= i + 1 && i + 1 <= last_line ? line : ""))
    .join("\n");
}

/** The modules by name, letter case aside, numbers by value; those of one name as in the file. */
export function sortedModules(modules: WizardModule[]): WizardModule[] {
  return [...modules].sort(
    (a, b) =>
      a.module_name.localeCompare(b.module_name, "en", { numeric: true, sensitivity: "base" }) || a.index - b.index,
  );
}

/** The code's text before a line (from 0), the line and the text after it. */
export function splitAt(code: string, line: number): [string, string, string] {
  const lines = code.split("\n").map((l, i, all) => (i < all.length - 1 ? `${l}\n` : l));
  return [lines.slice(0, line).join(""), lines[line] ?? "", lines.slice(line + 1).join("")];
}
