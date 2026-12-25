<!--
  Search in read-only code: the Code Wizards page's View code (its two parts
  as one) and a Wizard's dialog. A magnifier button, or ⌘F (Ctrl+F), opens a
  field that highlights every match in the code as you type, whatever its case,
  with "2 of 7" and buttons to go to the next and the previous one (Enter,
  Shift+Enter), around at the ends. Escape closes the search, and only then
  the dialog.

  It goes in the dialog's header and searches the dialog's `selector`
  elements. The matches follow the code when it changes, without scrolling.
  Like wordHighlight.ts, it marks text with the CSS Custom Highlight API.
-->
<script lang="ts">
  import { tick } from "svelte";
  import Icon from "./Icon.svelte";
  import { codeRanges, highlightApi, textMatches } from "./wordHighlight";

  let { selector = "pre" }: { selector?: string } = $props();

  /** The CSS highlights' names, styled in `app.css`. */
  const MATCH = "code-match";
  const CURRENT = "code-match-current";
  const api = highlightApi();
  const mac = navigator.platform.startsWith("Mac");

  let root = $state<HTMLElement>();
  let field = $state<HTMLInputElement>();
  let open = $state(false);
  let query = $state("");
  let count = $state(0);
  let current = $state(0);
  let ranges: Range[] = [];
  /** What had the focus before the search, to give it back. */
  let before: Element | null = null;

  const dialog = () => root?.closest<HTMLElement>('[role="dialog"]') ?? null;

  function mark() {
    if (!api) return;
    if (!ranges.length) {
      api.highlights.delete(MATCH);
      api.highlights.delete(CURRENT);
      return;
    }
    const now = new api.Highlight(ranges[current]);
    // Over the other matches and the selected word's highlight.
    now.priority = 2;
    const all = new api.Highlight(...ranges);
    all.priority = 1;
    api.highlights.set(MATCH, all);
    api.highlights.set(CURRENT, now);
  }

  /** Finds the matches again; the current one keeps its number if it can. */
  function find() {
    const box = dialog();
    ranges = open && query && box ? codeRanges(box, selector, (t) => textMatches(t, query)) : [];
    count = ranges.length;
    current = Math.min(current, Math.max(0, count - 1));
    mark();
  }

  /** Scrolls the current match into view, past the parts' sticky titles. */
  function show() {
    const range = ranges[current];
    const box = dialog();
    if (!range || !box) return;
    const TOP = 44;
    const EDGE = 12;
    for (let el = range.startContainer.parentElement; el && el !== box; el = el.parentElement) {
      const style = getComputedStyle(el);
      const r = range.getBoundingClientRect();
      const b = el.getBoundingClientRect();
      if (/auto|scroll/.test(style.overflowY) && el.scrollHeight > el.clientHeight) {
        if (r.top < b.top + TOP || r.bottom > b.top + el.clientHeight - EDGE)
          el.scrollTop += r.top - b.top - el.clientHeight / 2;
      }
      if (/auto|scroll/.test(style.overflowX) && el.scrollWidth > el.clientWidth) {
        if (r.left < b.left + EDGE || r.right > b.left + el.clientWidth - EDGE)
          el.scrollLeft += r.left - b.left - el.clientWidth / 2;
      }
    }
  }

  function typed() {
    current = 0;
    find();
    show();
  }

  function go(step: number) {
    if (!count) return;
    current = (current + step + count) % count;
    mark();
    show();
  }

  async function openSearch() {
    const box = dialog();
    const sel = document.getSelection();
    const text = sel?.toString() ?? "";
    const at = sel?.rangeCount ? sel.getRangeAt(0) : null;
    const inCode = at?.startContainer.parentElement?.closest(selector);
    if (!open) before = document.activeElement;
    open = true;
    // Text selected in the code is what to search for, from where it is.
    if (at && inCode && box?.contains(inCode) && text.trim() && !text.includes("\n")) query = text;
    current = 0;
    find();
    if (at && inCode && count) {
      const from = ranges.findIndex((r) => r.compareBoundaryPoints(Range.START_TO_START, at) >= 0);
      current = Math.max(0, from);
      mark();
    }
    show();
    await tick();
    field?.focus({ preventScroll: true });
    field?.select();
  }

  function closeSearch() {
    open = false;
    find();
    const box = dialog();
    const back = before && before !== document.body && box?.contains(before) ? before : box;
    (back as HTMLElement | null)?.focus({ preventScroll: true });
    before = null;
  }

  // Before the dialog's own Escape, and the editor's search behind it.
  function onKey(e: KeyboardEvent) {
    const key = e.key.toLowerCase();
    if (key === "f" && (mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey) && !e.altKey && !e.shiftKey) {
      void openSearch();
    } else if (e.key === "Escape" && open) {
      closeSearch();
    } else if (e.key === "Enter" && e.target === field) {
      go(e.shiftKey ? -1 : 1);
    } else {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
  }

  // The code changes under the search: another value, or an instantiation
  // that has just come.
  $effect(() => {
    const box = dialog();
    if (!box) return;
    const text = () => [...box.querySelectorAll(selector)].map((el) => el.textContent).join("\0");
    let last = text();
    const watch = new MutationObserver(() => {
      const now = text();
      if (now === last) return;
      last = now;
      find();
    });
    watch.observe(box, { childList: true, characterData: true, subtree: true });
    return () => {
      watch.disconnect();
      api?.highlights.delete(MATCH);
      api?.highlights.delete(CURRENT);
    };
  });
</script>

<svelte:window onkeydowncapture={onKey} />

<!-- Next to the title, away from the window's ×, in a box with an × of its
     own: at the right it read as if the window's × closed the search (the
     user's report, 2026-12-24). -->
<div class="search" class:open bind:this={root}>
  <button
    title={open ? "Close the search (Esc)" : `Search the code (${mac ? "⌘F" : "Ctrl+F"})`}
    aria-label="Search"
    aria-pressed={open}
    onclick={() => (open ? closeSearch() : openSearch())}
  >
    <Icon name="search" size={16} />
  </button>
  {#if open}
    <input
      type="text"
      placeholder="Search the code"
      aria-label="Search the code"
      autocomplete="off"
      autocapitalize="off"
      spellcheck="false"
      bind:this={field}
      bind:value={query}
      oninput={typed}
    />
    <!-- Not role=status: the dialogs have their own. -->
    <span class="count" class:none={query !== "" && !count} aria-live="polite"
      >{#if query}{count ? `${current + 1} of ${count}` : "No matches"}{/if}</span
    >
    <button title="Previous match (Shift+Enter)" aria-label="Previous match" disabled={!count} onclick={() => go(-1)}>
      <Icon name="up" size={16} />
    </button>
    <button title="Next match (Enter)" aria-label="Next match" disabled={!count} onclick={() => go(1)}>
      <Icon name="down" size={16} />
    </button>
    <button title="Close the search (Esc)" aria-label="Close the search" onclick={closeSearch}>
      <Icon name="close" size={12} />
    </button>
  {/if}
</div>

<style>
  .search {
    box-sizing: border-box;
    display: flex;
    align-items: center;
    /* The header keeps its height when the field shows. */
    height: 28px;
    margin: -5px auto -5px 14px;
    flex: none;
    border: 1px solid transparent;
    border-radius: 6px;
  }
  .search.open {
    padding-right: 2px;
    border-color: var(--border);
  }
  .search.open:focus-within {
    border-color: var(--accent);
    box-shadow: 0 0 0 1px var(--accent);
  }
  /* Room for "100 of 100", so the buttons stay in place. */
  .count {
    min-width: 76px;
    margin-right: 4px;
    text-align: right;
    font-size: 12px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .count.none {
    color: var(--error-mark);
  }
  input {
    box-sizing: border-box;
    width: 160px;
    height: 24px;
    margin: 0;
    padding: 0 4px;
    font: inherit;
    font-size: 13px;
    border: none;
    outline: none;
    background: none;
    color: var(--fg);
  }
  button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 26px;
    height: 24px;
    padding: 0;
    border: none;
    border-radius: 4px;
    background: none;
    color: var(--muted);
    cursor: pointer;
  }
  button:hover:not(:disabled) {
    background: var(--tabs-bg);
    color: var(--fg);
  }
  button:disabled {
    opacity: 0.4;
    cursor: default;
  }
</style>
