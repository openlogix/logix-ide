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
    floating = false,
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
    /** Shows the menu over everything, placed by the window, for a field
     *  inside something that scrolls or clips (a test point's popover);
     *  it follows its field when anything scrolls. */
    floating?: boolean;
  } = $props();

  let open = $state(false);
  /** The highlighted entry in `shown`, for ↓, ↑ and Enter (-1: none). */
  let active = $state(-1);
  let list: HTMLUListElement | null = $state(null);
  let input: HTMLInputElement | null = $state(null);
  /** Where a floating menu goes: under the field, in the window. */
  let place = $state({ top: 0, left: 0, width: 0, fieldTop: 0 });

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

  // A floating menu follows its field: a scroll anywhere (any element, so
  // in the capture phase) or a resize moves it with the field, as the TX
  // and RX pins' menus move with theirs (the user's request, 2026-12-08).
  // It closes only when its field leaves the window.
  $effect(() => {
    if (!floating || !open) return;
    const follow = (e: Event) => {
      if (e.target === list) return;
      place = under();
      if (place.top < 2 || place.fieldTop > window.innerHeight) open = false;
    };
    window.addEventListener("scroll", follow, true);
    window.addEventListener("resize", follow);
    return () => {
      window.removeEventListener("scroll", follow, true);
      window.removeEventListener("resize", follow);
    };
  });

  /** Where a floating menu goes: under the field, in the window. */
  function under() {
    const r = input?.getBoundingClientRect();
    return r ? { top: r.bottom + 2, left: r.left, width: r.width, fieldTop: r.top } : place;
  }

  function pick(c: Choice) {
    value = c.value;
    open = false;
  }

  function show() {
    if (!choices.length) return;
    if (floating) place = under();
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
    bind:this={input}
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
      class:floating
      style:top={floating ? `${place.top}px` : undefined}
      style:left={floating ? `${place.left}px` : undefined}
      style:min-width={floating ? `${place.width}px` : undefined}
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
  ul.floating {
    position: fixed;
    z-index: 20;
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
