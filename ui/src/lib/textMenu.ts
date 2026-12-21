// The right-click menu and Select All of the text people read and copy: the
// output pane, the Serial Monitor's output, and Wizard code (the Wizard
// dialog's, View code's Instantiation and Module). One native menu for all
// (the user's request, 2026-12-21), so each shows its shortcuts: Copy,
// Select All (that text only, not the whole page as the web view's own
// would) and, with `clear`, Clear Output.

import { flushSync } from "svelte";
import { backend } from "./backend";

/** What takes the focus for a text, and the text. */
const texts = new WeakMap<Element, () => HTMLElement | null | undefined>();
/** The text whose menu was shown last: Select All in it is for this one. */
let menuText: HTMLElement | null = null;
/** What was selected in it when the menu opened: what its Copy copies. */
let menuSelection = "";

/** Selects all of a text, and gives it the focus. */
export function selectText(el: HTMLElement) {
  el.focus({ preventScroll: true });
  // The Serial Monitor draws its last line again when the focus moves (its
  // caret goes): before selecting, or that line would drop out.
  flushSync();
  const range = document.createRange();
  range.selectNodeContents(el);
  select(range);
}

function select(range: Range) {
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

/** Edit > Select All: selects the text that has the focus; false if none has. */
export function selectFocusedText(): boolean {
  const el = document.activeElement && texts.get(document.activeElement)?.();
  if (!el) return false;
  selectText(el);
  return true;
}

/** The right-click menu's Select All. */
export function selectMenuText() {
  if (menuText?.isConnected) selectText(menuText);
}

/** The right-click menu's Copy. */
export async function copyMenuText() {
  if (menuSelection) await backend.copyText(menuSelection);
}

/**
 * Keeps only the part of the page's selection that's inside `el`, so Copy
 * copies that and nothing around it. False when there's none: a selection
 * elsewhere is left alone.
 */
function selectionWithin(el: HTMLElement): boolean {
  const selection = window.getSelection();
  // No visible text: the Wizard dialog keeps hidden code for its size.
  if (!selection || selection.rangeCount === 0 || el.innerText.trim() === "") return false;
  const range = selection.getRangeAt(0).cloneRange();
  if (!range.intersectsNode(el)) return false;
  const all = document.createRange();
  all.selectNodeContents(el);
  const before = range.compareBoundaryPoints(Range.START_TO_START, all) < 0;
  const after = range.compareBoundaryPoints(Range.END_TO_END, all) > 0;
  if (before) range.setStart(all.startContainer, all.startOffset);
  if (after) range.setEnd(all.endContainer, all.endOffset);
  if (range.toString() === "") return false;
  if (before || after) select(range);
  return true;
}

/**
 * Makes an element such a text: `use:textMenu`, with `clear` for Clear
 * Output. With `text`, the element only takes the focus for that text (the
 * Serial Monitor's hidden text area, which takes the keys): Select All
 * there selects the text, and it has no menu.
 */
export function textMenu(
  node: HTMLElement,
  options: { clear?: boolean; text?: () => HTMLElement | null | undefined } = {},
) {
  texts.set(node, options.text ?? (() => node));
  // Focusable, so the shortcuts go to it after a click.
  if (!options.text && !node.hasAttribute("tabindex")) node.tabIndex = -1;

  function onKey(e: KeyboardEvent) {
    // Cmd+A also comes as the Edit menu's item; this covers keyboards
    // without the menu (e.g. the end-to-end tests).
    if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "a") {
      e.preventDefault();
      selectFocusedText();
    }
  }
  function onMenu(e: MouseEvent) {
    e.preventDefault();
    menuText = node;
    node.focus({ preventScroll: true });
    const copy = selectionWithin(node);
    menuSelection = copy ? (window.getSelection()?.toString() ?? "") : "";
    backend.showTextMenu(copy, options.clear ?? false);
  }
  node.addEventListener("keydown", onKey);
  if (!options.text) node.addEventListener("contextmenu", onMenu);
  return {
    destroy() {
      node.removeEventListener("keydown", onKey);
      node.removeEventListener("contextmenu", onMenu);
      if (menuText === node) menuText = null;
    },
  };
}
