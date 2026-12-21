<!--
  The right-click menu of a block of Wizard code (the Wizard dialog's
  code, View code's Instantiation and Module): Select All, which selects
  that block's code only (the user's request, 2026-12-18), not the whole
  page as the web view's Select All would; Edit > Copy then copies it.
  It closes on any click and on Escape.
-->
<script lang="ts">
  import { arrowNav } from "./arrowNav";
  import { onClosePopups } from "./popups";

  let {
    menu,
    onClose,
  }: {
    /** The block right-clicked and where: null for no menu. */
    menu: { el: HTMLElement; x: number; y: number } | null;
    onClose: () => void;
  } = $props();

  $effect(() => onClosePopups(() => menu && onClose()));

  function selectAll(el: HTMLElement) {
    const range = document.createRange();
    range.selectNodeContents(el);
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
