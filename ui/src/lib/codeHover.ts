// The editor's hover box (hover.ts) over read-only code: a Code Wizard's code
// in its window, and View code's two parts (the user's request, 2026-12-29).
// The box is outside the dialog, so the dialog's search and word highlights
// (CodeSearch.svelte, wordHighlight.ts) don't find its text.
import { defaultHighlightStyle } from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import { oneDarkHighlightStyle } from "@codemirror/theme-one-dark";
import type { Definition } from "./backend";
import { declarationBox, nameAt, type NameInCode } from "./hover";
import { verilogLanguage } from "./verilogMode";

/** How long the mouse rests on a name, as in the editor. */
const DELAY_MS = 300;
/** How far the mouse may be from the name or the box before the box goes. */
const MARGIN = 6;

export interface CodeHover {
  /** A name's declaration; null shows nothing. */
  lookup: (at: NameInCode) => Promise<Definition | null>;
  /** The name in the box was clicked: shows its declaration. */
  go: (to: Definition) => void;
  /** Whether the declaration is on the hovered line: the name is no link. */
  isHere: (at: NameInCode, to: Definition) => boolean;
}

/** The name at an offset of Verilog text. */
export function nameInText(text: string, offset: number): NameInCode | null {
  return nameAt(EditorState.create({ doc: text }), offset, verilogLanguage.parser.parse(text));
}

/** Where the mouse is in the element's text, and the name's place on screen. */
function under(node: HTMLElement, x: number, y: number): { at: NameInCode; rect: DOMRect } | null {
  const caret = document.caretRangeFromPoint?.(x, y);
  const text = caret?.startContainer;
  if (!caret || !(text instanceof Text) || !node.contains(text)) return null;
  // Text kept only for its size (a Wizard's refused values).
  if (text.parentElement?.closest("[aria-hidden='true']")) return null;
  const before = document.createRange();
  before.selectNodeContents(node);
  before.setEnd(text, caret.startOffset);
  const at = nameInText(node.textContent ?? "", before.toString().length);
  if (!at) return null;
  // The name is in one text node: only whole lines are split off.
  const lineStart = text.data.lastIndexOf("\n", caret.startOffset - 1) + 1;
  const name = document.createRange();
  name.setStart(text, lineStart + at.column);
  name.setEnd(text, lineStart + at.column + at.name.length);
  const rect = name.getBoundingClientRect();
  return near(rect, x, y, 0) ? { at, rect } : null;
}

function near(r: DOMRect, x: number, y: number, margin: number): boolean {
  return x >= r.left - margin && x <= r.right + margin && y >= r.top - margin && y <= r.bottom + margin;
}

/** Settings' theme, as app.css has it. */
function isDark(): boolean {
  const theme = document.documentElement.dataset.theme;
  return theme === "dark" || (theme !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
}

/** Svelte action on a `pre` of code; nothing without `lookup`'s answer. */
export function codeHover(node: HTMLElement, options: CodeHover) {
  let current = options;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let shown: { box: HTMLElement; rect: DOMRect } | null = null;
  let asked = 0;

  function hide() {
    clearTimeout(timer);
    asked++;
    shown?.box.remove();
    shown = null;
  }

  async function show(x: number, y: number) {
    const L = (window as any).__d ?? [];
    L.push('show');
    const found = under(node, x, y);
    L.push('found ' + JSON.stringify(found));
    if (!found) return;
    const { at, rect } = found;
    const run = ++asked;
    const to = await current.lookup(at).catch((e) => (L.push('error ' + JSON.stringify(e) + String(e)), null));
    L.push(`run ${run} ${asked} to ${JSON.stringify(to)}`);
    if (run !== asked || !to?.declaration || !node.isConnected) return;
    const style = isDark() ? oneDarkHighlightStyle : defaultHighlightStyle;
    const follow = () => {
      hide();
      current.go(to);
    };
    const box = document.createElement("div");
    box.className = "code-hover";
    box.append(declarationBox((tags) => style.style(tags), to, at.name, current.isHere(at, to) ? null : follow));
    // The keys stay with the dialog.
    box.onmousedown = (e) => e.preventDefault();
    document.body.append(box);
    // Above the name, or below it without the room.
    const size = box.getBoundingClientRect();
    const top = rect.top - size.height;
    box.style.top = `${top >= 4 ? top : rect.bottom}px`;
    box.style.left = `${Math.max(4, Math.min(rect.left, window.innerWidth - size.width - 4))}px`;
    shown = { box, rect };
  }

  function onMove(e: MouseEvent) {
    const { clientX: x, clientY: y } = e;
    if (shown) {
      if (near(shown.rect, x, y, MARGIN) || near(shown.box.getBoundingClientRect(), x, y, MARGIN)) return;
    }
    hide();
    // Not while selecting text.
    if (e.buttons || !(e.target instanceof Node) || !node.contains(e.target)) return;
    timer = setTimeout(() => void show(x, y), DELAY_MS);
  }
  function onDown(e: MouseEvent) {
    if (!(e.target instanceof Node) || !shown?.box.contains(e.target)) hide();
  }
  function onScroll(e: Event) {
    if (!(e.target instanceof Node) || !shown?.box.contains(e.target)) hide();
  }

  document.addEventListener("mousemove", onMove);
  document.addEventListener("mousedown", onDown, true);
  document.addEventListener("scroll", onScroll, true);
  document.addEventListener("keydown", hide, true);
  window.addEventListener("blur", hide);
  return {
    update(next: CodeHover) {
      current = next;
    },
    destroy() {
      hide();
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mousedown", onDown, true);
      document.removeEventListener("scroll", onScroll, true);
      document.removeEventListener("keydown", hide, true);
      window.removeEventListener("blur", hide);
    },
  };
}
