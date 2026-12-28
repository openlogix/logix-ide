// How the Code Wizards page and a Wizard's window name things: the Wizard
// after its group, as Project > Add Wizard Module leads to it, and the
// modules by their names.
import type { WizardList, WizardModule } from "./backend";

/** What goes before a Wizard's name, such as "Math > "; empty for a group Logix Engine doesn't list. */
export function groupPrefix(groups: WizardList["groups"], group: string): string {
  const name = groups.find((g) => g.id === group)?.name;
  return name ? `${name} > ` : "";
}

/** The modules by name, letter case aside, numbers by value; those of one name as in the file. */
export function sortedModules(modules: WizardModule[]): WizardModule[] {
  return [...modules].sort(
    (a, b) =>
      a.module_name.localeCompare(b.module_name, "en", { numeric: true, sensitivity: "base" }) || a.index - b.index,
  );
}
