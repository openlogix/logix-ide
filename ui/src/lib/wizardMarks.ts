/**
 * Shows a Wizard's code in the editor (the user's choice, 2026-12-13): its
 * lines, from its begin line to its end line, get a light tint, and its
 * begin line a small label, "PLL Wizard · Edit", that opens it in its
 * Wizard (as the right-click menu's Edit Wizard Code). Code changed by hand
 * since the Wizard wrote it gets its label in a warning color.
 *
 * The blocks come from Logix Engine (find_wizard_code), which reads the
 * marker lines and checks their checksum: the editor asks again a moment
 * after the text stops changing, only for a file with a begin line, and
 * moves the marks with the edits meanwhile.
 */
import { RangeSetBuilder, StateEffect, StateField, type Extension } from "@codemirror/state";
import {
  Decoration,
  EditorView,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
  type ViewUpdate,
} from "@codemirror/view";
import type { WizardCode } from "./backend";
import { WIZARD_BEGIN } from "./wizardCode";

/** How long the text must stay unchanged before asking the engine again. */
const QUIET_MS = 400;

const setBlocks = StateEffect.define<WizardCode[]>();

class LabelWidget extends WidgetType {
  constructor(
    readonly name: string,
    readonly edited: boolean,
    readonly problem: string | undefined,
    readonly onClick: (view: EditorView, pos: number) => void,
  ) {
    super();
  }
  eq(other: LabelWidget) {
    return other.name === this.name && other.edited === this.edited && other.problem === this.problem;
  }
  toDOM(view: EditorView) {
    const label = document.createElement("button");
    label.type = "button";
    label.className = "cm-wizard-label" + (this.edited || this.problem ? " cm-wizard-edited" : "");
    // "PLL Wizard · Edit", with "Edit" (or what's wrong) standing out.
    const part = (text: string, cls?: string) => {
      const span = document.createElement("span");
      if (cls) span.className = cls;
      span.textContent = text;
      label.append(span);
    };
    part(this.name);
    if (this.problem) {
      part(" · ");
      part("can't be opened", "cm-wizard-note");
    } else {
      if (this.edited) {
        part(" · ");
        part("edited by hand", "cm-wizard-note");
      }
      part(" · ");
      part("Edit", "cm-wizard-action");
    }
    label.title = this.problem
      ? this.problem
      : this.edited
        ? `Changed by hand since the ${this.name} wrote it. Edit opens it in its Wizard, which replaces it.`
        : `Code made by the ${this.name}. Edit opens it in its Wizard, with the values it was made with.`;
    label.addEventListener("mousedown", (e) => e.preventDefault());
    label.addEventListener("click", (e) => {
      e.preventDefault();
      this.onClick(view, view.posAtDOM(label));
    });
    return label;
  }
  ignoreEvent() {
    return true;
  }
}

function decorations(
  doc: EditorView["state"]["doc"],
  blocks: WizardCode[],
  onClick: (view: EditorView, pos: number) => void,
): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  const sorted = [...blocks].sort((a, b) => a.first_line - b.first_line);
  for (const b of sorted) {
    if (b.first_line < 1 || b.last_line > doc.lines || b.first_line > b.last_line) continue;
    const kind = b.edited || b.problem ? "cm-wizard-line cm-wizard-line-edited" : "cm-wizard-line";
    for (let n = b.first_line; n <= b.last_line; n++) {
      const line = doc.line(n);
      builder.add(line.from, line.from, Decoration.line({ class: kind }));
      if (n === b.first_line) {
        builder.add(
          line.to,
          line.to,
          Decoration.widget({ widget: new LabelWidget(b.name, b.edited, b.problem, onClick), side: 1 }),
        );
      }
    }
  }
  return builder.finish();
}

// Logix IDE's own colors (app.css): its accent teal, and its warning amber
// for code changed by hand. A thin bar on the block's left edge and a faint
// tint say where it is; the label is a small chip, quiet but for "Edit".
const ACCENT = "var(--accent, #00878f)";
const WARNING = "var(--warning-mark, #e0a100)";
const theme = EditorView.baseTheme({
  ".cm-wizard-line": {
    backgroundImage: `linear-gradient(color-mix(in srgb, ${ACCENT} 6%, transparent), color-mix(in srgb, ${ACCENT} 6%, transparent))`,
    boxShadow: `inset 3px 0 0 color-mix(in srgb, ${ACCENT} 70%, transparent)`,
  },
  ".cm-wizard-line-edited": {
    backgroundImage: `linear-gradient(color-mix(in srgb, ${WARNING} 7%, transparent), color-mix(in srgb, ${WARNING} 7%, transparent))`,
    boxShadow: `inset 3px 0 0 ${WARNING}`,
  },
  ".cm-wizard-label": {
    marginLeft: "1.25em",
    padding: "0.05em 0.55em",
    border: "none",
    borderRadius: "4px",
    font: "inherit",
    fontFamily: "system-ui, -apple-system, sans-serif",
    fontSize: "0.78em",
    lineHeight: "1.4",
    verticalAlign: "0.08em",
    cursor: "pointer",
    backgroundColor: `color-mix(in srgb, ${ACCENT} 13%, transparent)`,
  },
  "&light .cm-wizard-label": { color: "#4b5563" },
  "&dark .cm-wizard-label": { color: "#9aa4ae" },
  ".cm-wizard-label .cm-wizard-action": { fontWeight: "600" },
  "&light .cm-wizard-label .cm-wizard-action": { color: "var(--accent-strong, #005c5f)" },
  "&dark .cm-wizard-label .cm-wizard-action": { color: "#4fc3c9" },
  ".cm-wizard-label:hover": { backgroundColor: `color-mix(in srgb, ${ACCENT} 24%, transparent)` },
  ".cm-wizard-label.cm-wizard-edited": { backgroundColor: `color-mix(in srgb, ${WARNING} 18%, transparent)` },
  ".cm-wizard-label.cm-wizard-edited:hover": { backgroundColor: `color-mix(in srgb, ${WARNING} 30%, transparent)` },
  "&light .cm-wizard-label.cm-wizard-edited .cm-wizard-action, &light .cm-wizard-label .cm-wizard-note": { color: "#8a5a00" },
  "&dark .cm-wizard-label.cm-wizard-edited .cm-wizard-action, &dark .cm-wizard-label .cm-wizard-note": { color: "#f2c94c" },
});

/**
 * The tint and labels. `find` asks Logix Engine for a text's Wizard code;
 * `onEdit` opens the Wizard of the code whose label was clicked, after the
 * cursor was put on its begin line.
 */
export function wizardMarks(
  find: (text: string) => Promise<WizardCode[]>,
  onEdit: () => void,
): Extension {
  const onClick = (view: EditorView, pos: number) => {
    view.dispatch({ selection: { anchor: view.state.doc.lineAt(pos).from } });
    view.focus();
    onEdit();
  };

  const field = StateField.define<DecorationSet>({
    create: () => Decoration.none,
    update(marks, tr) {
      for (const e of tr.effects) if (e.is(setBlocks)) return decorations(tr.state.doc, e.value, onClick);
      return tr.docChanged ? marks.map(tr.changes) : marks;
    },
    provide: (f) => EditorView.decorations.from(f),
  });

  const lookup = ViewPlugin.fromClass(
    class {
      timer: ReturnType<typeof setTimeout> | null = null;
      done = false;
      constructor(readonly view: EditorView) {
        this.schedule(0);
      }
      update(u: ViewUpdate) {
        if (u.docChanged) this.schedule(QUIET_MS);
      }
      schedule(ms: number) {
        if (this.timer) clearTimeout(this.timer);
        this.timer = setTimeout(() => this.run(), ms);
      }
      async run() {
        this.timer = null;
        const doc = this.view.state.doc;
        const text = doc.toString();
        let blocks: WizardCode[] = [];
        if (WIZARD_BEGIN.test(text)) {
          try {
            blocks = await find(text);
          } catch {
            return; // Keep the marks; the next edit asks again.
          }
        }
        // Only for the text it was asked about: an edit since asks again.
        if (this.done || this.view.state.doc !== doc) return;
        if (blocks.length === 0 && this.view.state.field(field).size === 0) return;
        this.view.dispatch({ effects: setBlocks.of(blocks) });
      }
      destroy() {
        this.done = true;
        if (this.timer) clearTimeout(this.timer);
      }
    },
  );

  return [field, lookup, theme];
}
