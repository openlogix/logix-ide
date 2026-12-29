import { describe, expect, it } from "vitest";
import type { WizardModule } from "./backend";
import { groupPrefix, moduleAlone, sortedModules, splitAt } from "./wizardNames";

const groups = [{ id: "math", name: "Math", description: "" }];

describe("groupPrefix", () => {
  it("says a Wizard's group", () => expect(groupPrefix(groups, "math")).toBe("Math > "));
  it("is empty for a group that isn't listed", () => {
    expect(groupPrefix(groups, "")).toBe("");
    expect(groupPrefix(groups, "other")).toBe("");
  });
});

describe("sortedModules", () => {
  const module = (index: number, module_name: string) => ({ index, module_name }) as WizardModule;
  it("sorts by name, those of one name as in the file", () => {
    const file = [module(0, "uart"), module(1, "pll"), module(2, "Counter_16"), module(3, "counter_8"), module(4, "pll")];
    expect(sortedModules(file).map((m) => m.index)).toEqual([3, 2, 1, 4, 0]);
    expect(file[0].module_name).toBe("uart");
  });
});

describe("moduleAlone", () => {
  it("empties every other line, keeping the numbers", () => {
    const module = { code: { first_line: 3, last_line: 4 } } as WizardModule;
    expect(moduleAlone("a\nb\nc\nd\ne\n", module)).toBe("\n\nc\nd\n\n");
  });
});

describe("splitAt", () => {
  it("gives the text before a line, the line and the text after it", () => {
    expect(splitAt("a\nb\nc", 1)).toEqual(["a\n", "b\n", "c"]);
    expect(splitAt("a\nb", 1)).toEqual(["a\n", "b", ""]);
  });
});
