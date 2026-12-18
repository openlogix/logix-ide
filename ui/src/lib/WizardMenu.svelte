<!--
  The Add Wizard Module menu: a gray band per Wizard group, its Wizards
  indented under it, greyed out where the board can't use them. The
  Wizards page's Add Wizard Module button and the toolbar's Wizards button
  show the same one (the user's request, 2026-12-18), placed under their
  button inside a `position: relative` wrapper. A click outside the
  wrapper, or Escape, closes it.
-->
<script lang="ts">
  import type { WizardInfo, WizardList } from "./backend";

  let {
    wizards,
    loading = false,
    align = "left",
    extra = null,
    onAdd,
    onClose,
  }: {
    wizards: WizardList;
    /** The Wizards are still being listed: says so until they come. */
    loading?: boolean;
    /** Which edge of the button the menu lines up with. */
    align?: "left" | "right";
    /** A last item after a line, such as Show wizards.sv. */
    extra?: { label: string; onclick: () => void } | null;
    onAdd: (wizard: WizardInfo) => void;
    onClose: () => void;
  } = $props();

  let menu: HTMLDivElement | undefined = $state();

  const groups = $derived(
    wizards.groups
      .map((g) => ({ ...g, items: wizards.wizards.filter((w) => w.group === g.id) }))
      .filter((g) => g.items.length > 0),
  );

  function outside(e: PointerEvent) {
    const wrap = menu?.parentElement;
    if (wrap && !wrap.contains(e.target as Node)) onClose();
  }
</script>

<svelte:window
  onpointerdown={outside}
  onkeydown={(e) => {
    if (e.key === "Escape") onClose();
  }}
/>

<div class="add-menu" class:right={align === "right"} role="menu" bind:this={menu}>
  {#if groups.length === 0}
    <div class="note">{loading ? "Listing the Wizards…" : "No Wizards for this board."}</div>
  {/if}
  {#each groups as g (g.id)}
    <div class="add-group">{g.name}</div>
    {#each g.items as w (w.id)}
      <button
        role="menuitem"
        disabled={!w.available}
        title={w.available ? w.description : w.reason}
        onclick={() => {
          onClose();
          onAdd(w);
        }}>{w.name.replace(/ Wizard$/, "")}</button
      >
    {/each}
  {/each}
  {#if extra}
    <div class="line"></div>
    <button
      role="menuitem"
      class="extra"
      onclick={() => {
        onClose();
        extra.onclick();
      }}>{extra.label}</button
    >
  {/if}
</div>

<style>
  .add-menu {
    position: absolute;
    left: 0;
    top: calc(100% + 4px);
    z-index: 30;
    min-width: 200px;
    max-height: 60vh;
    overflow: auto;
    background: var(--bg);
    color: var(--fg);
    border: 1px solid var(--border);
    border-radius: 6px;
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.15);
    padding: 4px 0;
    font-size: 13px;
    text-align: left;
  }
  .add-menu.right {
    left: auto;
    right: 0;
  }
  /* Each group a gray band, as the Wizards page's groups, its Wizards
     indented under it, so the hierarchy shows (the user's request, 2026-12-18). */
  .add-group {
    margin: 6px 6px 2px;
    padding: 3px 8px;
    font-size: 12px;
    font-weight: 600;
    background: var(--group-bg);
    color: var(--group-fg);
    border-radius: 4px;
  }
  .add-group:first-child {
    margin-top: 2px;
  }
  button {
    display: block;
    width: 100%;
    text-align: left;
    border: none;
    background: none;
    color: var(--fg);
    font: inherit;
    padding: 4px 20px 4px 22px;
    white-space: nowrap;
  }
  button.extra {
    padding-left: 14px;
  }
  button:hover:not(:disabled) {
    background: var(--tabs-bg);
  }
  button:disabled {
    color: var(--muted);
    cursor: default;
  }
  .line {
    border-top: 1px solid var(--border);
    margin: 4px 0;
  }
  .note {
    padding: 4px 14px;
    color: var(--muted);
  }
</style>
