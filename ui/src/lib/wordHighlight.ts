// Highlights every instance of a selected word in read-only code, such as a
// Wizard's code in its dialog and in the Wizards page's View (the user's
// request, 2026-12-16): selecting a word marks it wherever it appears in the
// code elements of the same container, ignoring case (Verilog names are case
// sensitive, but a reader looking for a name wants its look-alikes too).
//
// It uses the CSS Custom Highlight API, which marks text without changing the
// DOM, so the selection stays as it is. Where the web view lacks it, nothing is
// highlighted.

/** The CSS highlight's name; `app.css` styles `::highlight(wizard-word)`. */
export const HIGHLIGHT_NAME = "wizard-word";

const WORD = /^[A-Za-z0-9_$]+$/;
const WORD_CHAR = /[A-Za-z0-9_$]/;

/** The word a selection names, or null: one word, spaces around it aside. */
export function selectedWord(selection: string): string | null {
  const word = selection.trim();
  return WORD.test(word) ? word : null;
}

/**
 * Where `word` appears in `text` as a whole word, ignoring case: each match's
 * start and end offsets.
 */
export function wordRanges(text: string, word: string): [number, number][] {
  const out: [number, number][] = [];
  if (!word) return out;
  const hay = text.toLowerCase();
  const needle = word.toLowerCase();
  let at = hay.indexOf(needle);
  while (at !== -1) {
    const end = at + needle.length;
    const before = at > 0 ? text[at - 1] : "";
    const after = end < text.length ? text[end] : "";
    if (!WORD_CHAR.test(before) && !WORD_CHAR.test(after)) out.push([at, end]);
    at = hay.indexOf(needle, end);
  }
  return out;
}

/**
 * Where `query` appears in `text`, inside words too, ignoring case: each
 * match's start and end offsets (CodeSearch.svelte).
 */
export function textMatches(text: string, query: string): [number, number][] {
  const out: [number, number][] = [];
  if (!query) return out;
  const hay = text.toLowerCase();
  const needle = query.toLowerCase();
  for (let at = hay.indexOf(needle); at !== -1; at = hay.indexOf(needle, at + needle.length))
    out.push([at, at + needle.length]);
  return out;
}

type HighlightApi = {
  highlights: Map<string, unknown>;
  Highlight: new (...ranges: Range[]) => { priority: number };
};

/** What `find` matches in the text shown in `node`'s `selector` elements, in order. */
export function codeRanges(
  node: HTMLElement,
  selector: string,
  find: (text: string) => [number, number][],
): Range[] {
  const ranges: Range[] = [];
  for (const el of node.querySelectorAll(selector)) {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
      // Text hidden only to keep a size (WizardDialog's refused values) isn't shown.
      if (t.parentElement?.closest("[aria-hidden='true']")) continue;
      for (const [start, end] of find(t.textContent ?? "")) {
        const r = document.createRange();
        r.setStart(t, start);
        r.setEnd(t, end);
        ranges.push(r);
      }
    }
  }
  return ranges;
}

/** The CSS Custom Highlight API, or null where the web view lacks it. */
export function highlightApi(): HighlightApi | null {
  const css = (globalThis as { CSS?: { highlights?: Map<string, unknown> } }).CSS;
  const Highlight = (globalThis as { Highlight?: HighlightApi["Highlight"] }).Highlight;
  return css?.highlights && Highlight ? { highlights: css.highlights, Highlight } : null;
}

/**
 * Svelte action on a container: selecting a word in one of its elements that
 * match `selector` highlights the word's instances in all of them.
 */
export function wordHighlight(node: HTMLElement, selector = "pre") {
  const api = highlightApi();
  if (!api) return {};
  let current = selector;

  const clear = () => api.highlights.delete(HIGHLIGHT_NAME);

  const update = () => {
    const sel = document.getSelection();
    const anchor = sel?.anchorNode;
    const inside =
      sel && !sel.isCollapsed && anchor && node.contains(anchor) &&
      (anchor instanceof Element ? anchor : anchor.parentElement)?.closest(current);
    const word = inside ? selectedWord(sel.toString()) : null;
    if (!word) {
      clear();
      return;
    }
    const ranges = codeRanges(node, current, (text) => wordRanges(text, word));
    api.highlights.set(HIGHLIGHT_NAME, new api.Highlight(...ranges));
  };

  document.addEventListener("selectionchange", update);
  return {
    update(next: string = "pre") {
      current = next;
      update();
    },
    destroy() {
      document.removeEventListener("selectionchange", update);
      clear();
    },
  };
}
