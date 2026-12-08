<!--
  A text field with a menu of suggestions (the debugger's TX and RX pins
  and its test points' pins,
  with the board resources on each, and its baud rate in the net picker):
  typing filters the menu to the values, or the labels' parts, that start
  with what's typed; ↓ and ↑ move in it, Enter or a click picks, Escape
  closes it. Any text can still be typed, so it works without a list (an
  engine without get_fpga_pins) and with values the list doesn't have.
-->
<script lang="ts" module>
  /** A value to offer, and what to show next to it (such as the board
   *  resources on a pin), comma-separated, or empty. */
  export interface Choice {
    value: string;
    label: string;
  }
</script>

<script lang="ts">
  let {
    value = $bindable(""),
    choices,
    id,
    label,
    placeholder = "",
    invalid = false,
    describedby = undefined,
    width = "56px",
  }: {
    value: string;
    /** The suggestions, in the order to show; empty for a plain field. */
    choices: Choice[];
    id: string;
    /** The field's accessible name, such as "TX pin". */
    label: string;
    placeholder?: string;
    /** Marks the field as wrong (a red border); the message is the caller's. */
    invalid?: boolean;
    /** The id of the element with the field's message, for screen readers. */
    describedby?: string;
    width?: string;
  } = $props();

  let open = $state(false);
  /** The highlighted entry in `shown`, for ↓, ↑ and Enter (-1: none). */
  let active = $state(-1);
  let list: HTMLUListElement | null = $state(null);

  /** The choices whose value, or a part of their label, starts with the text. */
  const shown = $derived.by(() => {
    const q = value.trim().toLowerCase();
    if (!q) return choices;
    return choices.filter(
      (c) =>
        c.value.toLowerCase().startsWith(q) ||
        c.label
          .toLowerCase()
          .split(/,\s*/)
          .some((l) => l.startsWith(q)),
    );
  });

  // A menu that opens near the bottom of what scrolls around it (the net
  // picker's body) scrolls into view whole, so none of it is cut off (the
  // user's report, 2026-12-08).
  $effect(() => {
    list?.scrollIntoView({ block: "nearest" });
  });

  function pick(c: Choice) {
    value = c.value;
    open = false;
  }

  function show() {
    if (!choices.length) return;
    open = true;
    active = shown.findIndex((c) => c.value === value.trim());
  }

  function move(by: number) {
    if (!open) return show();
    if (!shown.length) return;
    active = (active + by + shown.length) % shown.length;
    list?.children[active]?.scrollIntoView({ block: "nearest" });
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      // The menu's keys: a list around the field (the net picker's rows)
      // must not move the focus too.
      e.preventDefault();
      e.stopPropagation();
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
    role="combobox"
    style:width
    class:invalid
    aria-label={label}
    aria-invalid={invalid}
    aria-describedby={describedby}
    aria-expanded={open}
    aria-controls="{id}-list"
    aria-autocomplete="list"
    autocomplete="off"
    spellcheck="false"
    {placeholder}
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
    <ul
      id="{id}-list"
      role="listbox"
      aria-label="{label}s"
      bind:this={list}
    >
      {#each shown as c, i (c.value)}
        <li
          role="option"
          aria-selected={i === active}
          class:active={i === active}
          onmousedown={(e) => {
            // Keeps the focus in the field until the pick.
            e.preventDefault();
            pick(c);
          }}
        >
          <span class="name">{c.value}</span>
          {#if c.label}<span class="label">{c.label}</span>{/if}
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
    padding: 3px 6px;
    font: inherit;
    border: 1px solid var(--border);
    border-radius: 4px;
    background: var(--bg);
    color: var(--fg);
  }
  input.invalid {
    border-color: var(--error, #c0392b);
  }
  ul {
    position: absolute;
    top: calc(100% + 2px);
    left: 0;
    z-index: 5;
    min-width: 100%;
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
