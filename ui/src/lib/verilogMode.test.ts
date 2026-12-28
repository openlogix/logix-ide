import { indentOnInput, indentUnit } from "@codemirror/language";
import { insertNewlineAndIndent } from "@codemirror/commands";
import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { verilogLanguage } from "./verilogMode";

/** Types the text at the | in `code`, a character at a time (\n is Enter). */
function type(code: string, text: string, unit = 2): string {
  const at = code.indexOf("|");
  let state = EditorState.create({
    doc: code.slice(0, at) + code.slice(at + 1),
    selection: { anchor: at },
    extensions: [verilogLanguage, indentOnInput(), indentUnit.of(" ".repeat(unit))],
  });
  for (const c of text) {
    if (c === "\n") {
      insertNewlineAndIndent({ state, dispatch: (tr) => (state = tr.state) });
      continue;
    }
    const { head } = state.selection.main;
    state = state.update({
      changes: { from: head, insert: c },
      selection: { anchor: head + 1 },
      userEvent: "input.type",
    }).state;
  }
  return state.doc.toString();
}

const instance =
  "module main;\n  random_16bit random_numbers (\n      .number(number),|\n  );\nendmodule";

describe("indenting while typing", () => {
  it("puts a new connection under the ones before it, and leaves it there", () => {
    expect(type(instance, "\n.seeded(seeded)")).toContain(
      "\n      .number(number),\n      .seeded(seeded)\n  );",
    );
  });

  it("leaves a line where it was put, whatever brackets are typed in it", () => {
    const odd = instance.replace(",|", ",\n         |");
    expect(type(odd, ".a(b[3:0]), .c({d})")).toContain("\n         .a(b[3:0]), .c({d})\n");
  });

  it("indents a list's lines as Auto Format does, for a larger indentation too", () => {
    expect(type("module main (|", "\ninput clk", 2)).toBe("module main (\n    input clk");
    expect(type("module main (|", "\ninput clk", 4)).toBe("module main (\n    input clk");
    expect(type("module main (|", "\ninput clk", 8)).toBe("module main (\n        input clk");
  });

  it("moves a line that closes a block or a list back", () => {
    expect(type("module main (\n    input clk|", "\n)")).toBe("module main (\n    input clk\n)");
    const block = "module main;\n  always @(posedge clk) begin\n    a <= b;|";
    expect(type(block, "\nend")).toBe(block.replace("|", "\n  end"));
    expect(type("module main;\n  wire a;|", "\nendmodule")).toBe(
      "module main;\n  wire a;\nendmodule",
    );
  });
});
