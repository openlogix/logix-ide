// The editor's Verilog and SystemVerilog mode: CodeMirror's, with two changes
// to how it indents, so typing leaves lines where people put them.

import { StreamLanguage } from "@codemirror/language";
import { verilog } from "@codemirror/legacy-modes/mode/verilog";

/** The mode's state, as far as indenting needs it. */
interface State {
  context: { type: string; indented: number; align: boolean | null };
}

/**
 * A line that starts with what closes a block or a list, and has nothing
 * else yet: only then does typing move it, back to where the block started.
 * CodeMirror's mode moves a line for a bracket anywhere in it, such as the
 * `(` of `.clk(clk)` (the user's report, 2026-12-27).
 */
const CLOSES =
  /^\s*(?:[)\]}]|end|end(?:case|checker|class|clocking|config|function|generate|group|interface|module|package|primitive|program|property|specify|sequence|table|task)|join|join_any|join_none)$/;

export const verilogLanguage = StreamLanguage.define({
  ...verilog,
  indent(state, textAfter, cx) {
    const { type, indented, align } = (state as State).context;
    // The lines of a list in parentheses, such as an instance's connections:
    // 4 spaces, or the indentation above 4, as Auto Format has them (Verible's
    // --wrap_spaces), not one level.
    if (type === ")" && !align && !/^\s*\)/.test(textAfter)) return indented + Math.max(4, cx.unit);
    return verilog.indent!(state, textAfter, cx);
  },
  languageData: { ...verilog.languageData, indentOnInput: CLOSES },
});
