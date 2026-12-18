<!--
  The Add Wizard Module menu: an item per Wizard group, whose Wizards open
  to its side, as in Project > Add Wizard Module (the user's request,
  2026-12-18: easier than the whole list), greyed out where the board
  can't use them. The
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
  /** The group whose Wizards show, by its ID. */
  let open: string | null = $state(null);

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
    <div class="group" role="none" onmouseenter={() => (open = g.id)}>
      <button
        role="menuitem"
        class="group-item"
        class:open={open === g.id}
        aria-haspopup="menu"
        aria-expanded={open === g.id}
        onclick={() => (open = open === g.id ? null : g.id)}
        >{g.name}<span class="arrow" aria-hidden="true">▸</span></button
      >
      {#if open === g.id}
        <div class="submenu" role="menu" aria-label={g.name}>
          {#each g.items as w (w.id)}
            <button
              role="menuitem"
              disabled={!w.available}
              title={w.available ? w.description : w.reason}
              onclick={() => {
                onClose();
                onAdd(w);
              }}>{w.name.replace(/ Wizard$/, "")}…</button
            >
          {/each}
        </div>
      {/if}
    </div>
  {/each}
  {#if extra}
    <div class="line"></div>
    <button
      role="menuitem"
      onmouseenter={() => (open = null)}
      onclick={() => {
        onClose();
        extra.onclick();
      }}>{extra.label}</button
    >
  {/if}
</div>

<style>
  .add-menu,
  .submenu {
    position: absolute;
    z-index: 30;
    min-width: 170px;
    background: var(--bg);
    color: var(--fg);
    border: 1px solid var(--border);
    border-radius: 6px;
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.15);
    padding: 4px 0;
    font-size: 13px;
    text-align: left;
  }
  .add-menu {
    left: 0;
    top: calc(100% + 4px);
  }
  .add-menu.right {
    left: auto;
    right: 0;
  }
  .group {
    position: relative;
  }
  /* A group's Wizards open to its side: to the right, or to the left for
     a menu at the right edge (the Wizards page's). */
  .submenu {
    top: -5px;
    left: 100%;
  }
  .add-menu.right .submenu {
    left: auto;
    right: 100%;
  }
  button {
    display: flex;
    align-items: center;
    width: 100%;
    text-align: left;
    border: none;
    background: none;
    color: var(--fg);
    font: inherit;
    padding: 4px 14px;
    white-space: nowrap;
  }
  .arrow {
    margin-left: auto;
    padding-left: 16px;
    color: var(--muted);
  }
  button:hover:not(:disabled),
  button.open {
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
