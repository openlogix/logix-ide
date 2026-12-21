<!--
  The right-click menu of a block of Wizard code (the Wizard dialog's
  code, View code's Instantiation and Module): Copy, for the part of the
  block's code that's selected (the user's request, 2026-12-20), greyed out
  when none is, and Select All, which selects that block's code only (the
  user's request, 2026-12-18), not the whole page as the web view's Select
  All would.
  It closes on any click and on Escape.
-->
<script lang="ts">
  import { arrowNav } from "./arrowNav";
  import { onClosePopups } from "./popups";

  let {
    menu,
    onCopy,
    onClose,
  }: {
    /** The block right-clicked and where: null for no menu. */
    menu: { el: HTMLElement; x: number; y: number } | null;
    /** Puts the selected code of the block `el` on the clipboard. */
    onCopy: (text: string, el: HTMLElement) => void;
    onClose: () => void;
  } = $props();

  /** What was selected in the block when the menu opened: null for nothing.
   * Read then, since the menu's items take the focus, which may drop it. */
  const selected = $derived(menu ? selectionIn(menu.el) : null);

  $effect(() => onClosePopups(() => menu && onClose()));

  /** The part of the page's selection that's inside `el`. */
  function selectionIn(el: HTMLElement): { range: Range; text: string } | null {
    const sel = window.getSelection();
    // No visible code: the Wizard dialog keeps hidden code for its size.
    if (!sel || sel.rangeCount === 0 || el.innerText.trim() === "") return null;
    const range = sel.getRangeAt(0).cloneRange();
    if (!range.intersectsNode(el)) return null;
    const all = document.createRange();
    all.selectNodeContents(el);
    if (range.compareBoundaryPoints(Range.START_TO_START, all) < 0) {
      range.setStart(all.startContainer, all.startOffset);
    }
    if (range.compareBoundaryPoints(Range.END_TO_END, all) > 0) {
      range.setEnd(all.endContainer, all.endOffset);
    }
    const text = range.toString();
    return text === "" ? null : { range, text };
  }

  function selectAll(el: HTMLElement) {
    const range = document.createRange();
    range.selectNodeContents(el);
    select(range);
  }

  function select(range: Range) {
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  }
</script>

<svelte:window
  onclick={() => menu && onClose()}
  onkeydowncapture={(e) => {
    if (menu && e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    }
  }}
/>

{#if menu}
  {@const m = menu}
  <div
    class="context-menu"
    role="menu"
    tabindex="-1"
    aria-label="Code menu"
    use:arrowNav={{ items: "[role=menuitem]", whileOpen: true }}
    style:left="{m.x}px"
    style:top="{m.y}px"
  >
    <button
      role="menuitem"
      disabled={!selected}
      onclick={(e) => {
        e.stopPropagation();
        // Read before closing, which clears them.
        const s = selected;
        const el = m.el;
        onClose();
        if (!s) return;
        onCopy(s.text, el);
        // It stays selected, as Copy leaves it elsewhere.
        setTimeout(() => select(s.range));
      }}>Copy</button
    >
    <button
      role="menuitem"
      onclick={(e) => {
        e.stopPropagation();
        onClose();
        // After the click is done: focusing the clicked item drops a
        // selection made before.
        setTimeout(() => selectAll(m.el));
      }}>Select All</button
    >
  </div>
{/if}

<style>
  .context-menu {
    position: fixed;
    z-index: 1000;
    display: flex;
    flex-direction: column;
    min-width: 140px;
    padding: 4px 0;
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: 6px;
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.2);
  }
  .context-menu button {
    padding: 5px 14px;
    border: none;
    background: transparent;
    color: var(--fg);
    font: inherit;
    font-size: 13px;
    text-align: left;
    cursor: pointer;
  }
  .context-menu button:hover:not(:disabled),
  .context-menu button:focus:not(:disabled) {
    background: var(--accent);
    color: #fff;
    outline: none;
  }
  .context-menu button:disabled {
    color: var(--muted);
    cursor: default;
  }
</style>
