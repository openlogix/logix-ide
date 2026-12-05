<!--
  A pin field with a menu of the FPGA's pins (the debugger's TX and RX pins
  in the net picker): typing filters the menu to the pins, or the board
  resources on them, that start with what's typed; ↓ and ↑ move in it, Enter
  or a click picks, Escape closes it. Any text can still be typed, so it
  works without a list (an engine without get_fpga_pins).
-->
<script lang="ts" module>
  /** A pin to offer: its name, and the board resources wired to it. */
  export interface PinChoice {
    pin: string;
    label: string;
  }
</script>

<script lang="ts">
  let {
    value = $bindable(""),
    pins,
    id,
    label,
  }: {
    value: string;
    /** The FPGA's pins, in the engine's order; empty for a plain field. */
    pins: PinChoice[];
    id: string;
    /** The field's accessible name, such as "TX pin". */
    label: string;
  } = $props();

  let open = $state(false);
  /** The highlighted entry in `shown`, for ↓, ↑ and Enter (-1: none). */
  let active = $state(-1);
  let list: HTMLUListElement | null = $state(null);

  /** The pins whose name, or a resource on them, starts with the text. */
  const shown = $derived.by(() => {
    const q = value.trim().toLowerCase();
    if (!q) return pins;
    return pins.filter(
      (p) =>
        p.pin.toLowerCase().startsWith(q) ||
        p.label
          .toLowerCase()
          .split(/,\s*/)
          .some((l) => l.startsWith(q)),
    );
  });

  function pick(p: PinChoice) {
    value = p.pin;
    open = false;
  }

  function show() {
    if (!pins.length) return;
    open = true;
    active = shown.findIndex((p) => p.pin === value.trim());
  }

  function move(by: number) {
    if (!open) return show();
    if (!shown.length) return;
    active = (active + by + shown.length) % shown.length;
    list?.children[active]?.scrollIntoView({ block: "nearest" });
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      move(e.key === "ArrowDown" ? 1 : -1);
    } else if (e.key === "Enter" && open && shown[active]) {
      e.preventDefault();
      e.stopPropagation();
      pick(shown[active]);
    } else if (e.key === "Escape" && open) {
      // Closes the menu, not the dialog.
      e.preventDefault();
      e.stopPropagation();
      open = false;
    }
  }
</script>

<span class="combo">
  <input
    {id}
    class="pin"
    role="combobox"
    aria-label={label}
    aria-expanded={open}
    aria-controls="{id}-list"
    aria-autocomplete="list"
    autocomplete="off"
    spellcheck="false"
    placeholder="pin"
    bind:value
    oninput={() => {
      show();
      active = shown.length ? 0 : -1;
    }}
    onfocus={show}
    onclick={show}
    onblur={() => (open = false)}
    onkeydown={onKey}
  />
  {#if open && shown.length}
    <ul id="{id}-list" role="listbox" aria-label="{label}s" bind:this={list}>
      {#each shown as p, i (p.pin)}
        <li
          role="option"
          aria-selected={i === active}
          class:active={i === active}
          onmousedown={(e) => {
            // Keeps the focus in the field until the pick.
            e.preventDefault();
            pick(p);
          }}
        >
          <span class="name">{p.pin}</span>
          {#if p.label}<span class="label">{p.label}</span>{/if}
        </li>
      {/each}
    </ul>
  {/if}
</span>

<style>
  .combo {
    position: relative;
    display: inline-block;
  }
  input {
    width: 56px;
    padding: 3px 6px;
    font: inherit;
    border: 1px solid var(--border);
    border-radius: 4px;
    background: var(--bg);
    color: var(--fg);
  }
  ul {
    position: absolute;
    top: calc(100% + 2px);
    left: 0;
    z-index: 5;
    min-width: 180px;
    max-height: 220px;
    margin: 0;
    padding: 2px 0;
    overflow: auto;
    list-style: none;
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: 4px;
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.2);
  }
  li {
    display: flex;
    gap: 10px;
    padding: 2px 8px;
    cursor: pointer;
    white-space: nowrap;
  }
  li.active,
  li:hover {
    background: color-mix(in srgb, var(--accent) 18%, transparent);
  }
  .name {
    min-width: 32px;
    font-variant-numeric: tabular-nums;
  }
  .label {
    color: var(--muted);
  }
</style>
