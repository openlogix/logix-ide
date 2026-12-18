<!--
  The Wizards page: what the tab of the project's Wizards file, wizards.sv,
  shows in place of its text. The file holds every Wizard module of the
  project as a marked block, and it's valid SystemVerilog that builds as it
  is; this page lists its modules (Logix Engine's edit_wizards_file, which
  also makes every change: this page never edits the text itself), in
  groups as Project > Add Wizard Module has them, each with a switch to turn it on or
  off (an off module stays in the file and isn't built: only one module of
  a name is on) and its values in plain words (View shows its code). The page never
  shows the file's text: an external viewer does. Each listing also asks Logix Engine
  (update_wizard_code) which modules their Wizards now make differently,
  such as after a newer Logix Catalog fixed a Wizard: those get Update
  available and Update, and Update all does them all. Code changes only
  when the user asks.
-->
<script lang="ts">
  import { tick } from "svelte";
  import {
    backend,
    toUserError,
    type BlockUpdate,
    type WizardInfo,
    type WizardList,
    type WizardModule,
  } from "./backend";
  import { arrowNav } from "./arrowNav";
  import { wordHighlight } from "./wordHighlight";

  let {
    text,
    wizards,
    boardName,
    onEdit,
    onOpen,
    onAdd,
    instantiationOf,
    checkUpdates,
    onUpdate,
    changed = null,
  }: {
    /** The Wizards file's text, as the editor has it now. */
    text: string;
    /** The Wizards for the board (Project > Add Wizard Module), for the groups and Add Wizard Module. */
    wizards: WizardList;
    /** The board, as the toolbar names it. */
    boardName: string;
    /** Edits the file (edit_wizards_file) and puts its new text in the editor. */
    onEdit: (
      operation: "set_on" | "duplicate" | "delete",
      module: WizardModule,
      on?: boolean,
    ) => Promise<void>;
    /** Opens the module's Wizard with its values (Edit). */
    onOpen: (module: WizardModule) => void;
    /** Opens a Wizard's dialog for a new module (Add Wizard Module). */
    onAdd: (wizard: WizardInfo) => void;
    /** The module's instantiation, from its Wizard (run_wizard), for View. */
    instantiationOf: (module: WizardModule) => Promise<string>;
    /** Every module's block made again with its Wizard now (update_wizard_code), without changing the text. */
    checkUpdates: (text: string) => Promise<BlockUpdate[]>;
    /** Makes the blocks (their indexes, update_wizard_code's) again and puts the text in the editor. */
    onUpdate: (blocks: number[], names: string[]) => Promise<void>;
    /**
     * The module just added or updated (Add to wizards.sv, a Wizard's
     * Update, Update and Update all), by its place in the file, with a
     * count that goes up each time: its row is highlighted and scrolled
     * into view, to point to the change (the user's request, 2026-12-18).
     */
    changed?: { index: number; seq: number } | null;
  } = $props();

  let modules = $state<WizardModule[]>([]);
  /** The latest check for updates; empty when it failed, such as without a board. */
  let updates = $state<BlockUpdate[]>([]);
  let error = $state<string | null>(null);
  /** The rows open to show their values, by module name and place. */
  let expanded = $state<Set<string>>(new Set());
  /** The highlighted row (one click on it), by module name and place, so
   * the reader can keep their eye on it. */
  let selected = $state<string | null>(null);
  /** The row's right-click menu: its module and where it opened. */
  let rowMenu = $state<{ m: WizardModule; x: number; y: number } | null>(null);

  /** A right-click on a row highlights it and opens its menu: Edit, View,
   * Duplicate and Delete, as its buttons. */
  function openRowMenu(e: MouseEvent, m: WizardModule) {
    e.preventDefault();
    selected = key(m);
    rowMenu = { m, x: e.clientX, y: e.clientY };
  }

  function fromRowMenu(action: (m: WizardModule) => void) {
    const m = rowMenu?.m;
    rowMenu = null;
    if (m) action(m);
  }
  /** The module whose code View shows. */
  let viewing = $state<WizardModule | null>(null);
  /** View's instantiation: null while it's asked for, or the reason there's none. */
  let instantiation = $state<{ text: string } | { error: string } | null>(null);

  /** View code's Copy that was just pressed, and what it says next to it
   * ("Copied.", or why it failed), for 2 seconds. */
  let copyNote = $state<{ part: "instantiation" | "module"; text: string; failed?: boolean } | null>(null);
  let copyTimer: ReturnType<typeof setTimeout> | undefined;
  async function copyPart(part: "instantiation" | "module", text: string) {
    clearTimeout(copyTimer);
    try {
      await backend.copyText(text);
      copyNote = { part, text: "Copied." };
    } catch (e) {
      copyNote = { part, text: toUserError(e).message, failed: true };
    }
    copyTimer = setTimeout(() => (copyNote = null), 2000);
  }

  async function view(m: WizardModule) {
    copyNote = null;
    viewing = m;
    instantiation = null;
    try {
      const text = await instantiationOf(m);
      if (viewing === m) instantiation = { text };
    } catch (e) {
      if (viewing === m) instantiation = { error: toUserError(e).message };
    }
  }
  let adding = $state(false);

  // Lists the modules again whenever the text changes; an older answer
  // never replaces a newer one.
  let lists = 0;
  $effect(() => {
    const current = text;
    const run = ++lists;
    backend
      .editWizardsFile(current, "list")
      .then((file) => {
        if (run !== lists) return;
        modules = file.modules;
        error = null;
        return checkUpdates(current)
          .then((blocks) => {
            if (run === lists) updates = blocks;
          })
          .catch(() => {
            if (run === lists) updates = [];
          });
      })
      .catch((e) => {
        if (run !== lists) return;
        error = toUserError(e).message;
      });
  });

  // Points to the module just added or updated, once the list has it:
  // highlights its row and scrolls it into view, once per change.
  let page = $state<HTMLDivElement | null>(null);
  let pointed = -1;
  $effect(() => {
    const c = changed;
    if (!c || c.seq === pointed) return;
    const m = modules.find((x) => x.index === c.index);
    if (!m) return;
    pointed = c.seq;
    selected = key(m);
    tick().then(() =>
      page?.querySelector(`[data-key="${CSS.escape(key(m))}"]`)?.scrollIntoView({ block: "nearest" }),
    );
  });

  const onCount = $derived(modules.filter((m) => m.on).length);

  /** The module's block in the latest check, found by its begin line. */
  function updateOf(m: WizardModule): BlockUpdate | undefined {
    return updates.find((b) => b.code.first_line === m.code.first_line);
  }

  /** Whether its Wizard now makes other code for it, and can make it. */
  function outdated(m: WizardModule): boolean {
    const u = updateOf(m);
    return !!u && u.outdated && !u.problem && !m.code.problem;
  }

  const outdatedModules = $derived(modules.filter(outdated));

  /** Update and Update all: asks first when a module's code was changed by hand. */
  async function update(ms: WizardModule[]) {
    const edited = ms.filter((m) => m.code.edited);
    if (edited.length) {
      const names = edited.map((m) => m.module_name).join(", ");
      const ok = await backend.askConfirm(
        "Replace changes made by hand?",
        `The code of ${names} was changed since its Wizard made it. Update replaces those changes with the Wizard's code. Edit > Undo brings them back.`,
        "Update",
      );
      if (!ok) return;
    }
    const blocks = ms.map((m) => updateOf(m)?.index).filter((i): i is number => i !== undefined);
    await onUpdate(
      blocks,
      ms.map((m) => m.module_name),
    );
  }

  /** The modules by group, in Project > Add Wizard Module's order; unknown Wizards last, under Other. */
  const groups = $derived.by(() => {
    const out: { id: string; name: string; modules: WizardModule[] }[] = [];
    for (const g of wizards.groups) {
      const ms = modules.filter((m) => m.group === g.id);
      if (ms.length) out.push({ id: g.id, name: g.name, modules: ms });
    }
    const known = new Set(out.map((g) => g.id));
    const other = modules.filter((m) => !known.has(m.group));
    if (other.length) out.push({ id: "", name: "Other", modules: other });
    return out;
  });

  function key(m: WizardModule): string {
    return `${m.index}:${m.module_name}`;
  }

  function toggle(m: WizardModule) {
    const k = key(m);
    const next = new Set(expanded);
    if (next.has(k)) next.delete(k);
    else next.add(k);
    expanded = next;
  }

  /** The module's Wizard now, if Logix Engine has it. */
  function wizardOf(m: WizardModule): WizardInfo | undefined {
    return wizards.wizards.find((w) => w.id === m.code.wizard);
  }

  /** The row's pill: what's wrong, or OK. */
  function pill(m: WizardModule): {
    text: string;
    kind: "ok" | "warning" | "error" | "update";
    title?: string;
  } {
    if (m.code.problem) return { text: "Problem", kind: "error", title: m.code.problem };
    const w = wizardOf(m);
    if (!w) {
      return {
        text: "Unknown Wizard",
        kind: "warning",
        title: `Logix Engine has no ${m.code.wizard} Wizard now: Help > Check for Updates may bring it.`,
      };
    }
    if (!w.available) {
      return {
        text: "Not available",
        kind: "warning",
        title: `The ${w.name} can't be used with this board${w.reason ? `: ${w.reason}` : "."}`,
      };
    }
    const u = updateOf(m);
    if (outdated(m)) {
      return {
        text: "Update available",
        kind: "update",
        title: `The ${w.name} now makes other code for these values${
          u?.current_version && u.current_version !== m.code.version ? ` (version ${u.current_version})` : ""
        }: Update makes it again.${m.code.edited ? " Its code was also changed by hand: Update replaces those changes." : ""}`,
      };
    }
    if (m.code.edited) {
      return {
        text: "Edited by hand",
        kind: "warning",
        title: "Its code was changed since its Wizard made it: Edit replaces those changes.",
      };
    }
    return { text: "OK", kind: "ok" };
  }

  /** A double click on a row opens its Wizard, as Edit does, unless it was
   * on one of the row's controls (they have their own clicks). */
  function rowDoubleClick(e: MouseEvent, m: WizardModule) {
    if ((e.target as Element).closest("button, input, label")) return;
    window.getSelection()?.removeAllRanges();
    if (editable(m)) onOpen(m);
  }

  /** Whether Edit can open the module's Wizard. */
  function editable(m: WizardModule): boolean {
    const w = wizardOf(m);
    return !m.code.problem && !!w && w.available;
  }

  /** The module's code, without its marks and values (Logix Engine's module_text). */
  function codeOf(m: WizardModule): string {
    return m.code.module_text;
  }

  async function remove(m: WizardModule) {
    const ok = await backend.askConfirm(
      `Delete ${m.module_name}?`,
      `Delete the module ${m.module_name} from wizards.sv? Edit > Undo brings it back.`,
      "Delete",
    );
    if (ok) await onEdit("delete", m);
  }
</script>

<div class="page" aria-label="Wizards" bind:this={page}>
  <header>
    <div class="title">
      <h2>Wizards</h2>
      <span class="muted"
        >wizards.sv · {modules.length} {modules.length === 1 ? "module" : "modules"}, {onCount} on · {boardName}</span
      >
    </div>
    <div class="actions">
      {#if outdatedModules.length}
        <button
          class="secondary"
          title="Make every module whose Wizard now makes other code again"
          onclick={() => update(outdatedModules)}>Update all ({outdatedModules.length})</button
        >
      {/if}
      <div class="add-wrap">
        <button
          class="primary"
          aria-expanded={adding}
          onclick={() => (adding = !adding)}>Add Wizard Module</button
        >
        {#if adding}
          <div class="add-menu" role="menu">
            {#each wizards.groups as g (g.id)}
              {@const ws = wizards.wizards.filter((w) => w.group === g.id)}
              {#if ws.length}
                <div class="add-group">{g.name}</div>
                {#each ws as w (w.id)}
                  <button
                    role="menuitem"
                    disabled={!w.available}
                    title={w.available ? w.description : w.reason}
                    onclick={() => {
                      adding = false;
                      onAdd(w);
                    }}>{w.name.replace(/ Wizard$/, "")}</button
                  >
                {/each}
              {/if}
            {/each}
          </div>
        {/if}
      </div>
    </div>
  </header>

  {#if error}
    <p class="error-text" role="alert">{error}</p>
  {:else if modules.length === 0}
    <p class="empty muted">
      No modules yet. Add one with Add Wizard Module, here or in the Project menu.
    </p>
  {/if}

  {#each groups as g (g.id)}
    <section>
      <h3 class="group">{g.name} <span class="count">{g.modules.length}</span></h3>
      {#each g.modules as m (key(m))}
        {@const p = pill(m)}
        {@const open = expanded.has(key(m))}
        <!-- svelte-ignore a11y_click_events_have_key_events -->
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
          class="row"
          class:off={!m.on}
          class:selected={selected === key(m)}
          data-key={key(m)}
          onclick={() => (selected = key(m))}
          ondblclick={(e) => rowDoubleClick(e, m)}
          oncontextmenu={(e) => openRowMenu(e, m)}
        >
          <div class="line">
            <button
              class="chevron"
              aria-label={open ? "Hide details" : "Show details"}
              aria-expanded={open}
              onclick={() => toggle(m)}>{open ? "▾" : "▸"}</button
            >
            <label class="switch" title={m.on ? "On: built. Turn it off to keep it without building it." : "Off: not built. Turning it on turns off the other modules of its name."}>
              <input
                type="checkbox"
                role="switch"
                aria-label={`${m.module_name} on`}
                checked={m.on}
                onchange={(e) => onEdit("set_on", m, (e.currentTarget as HTMLInputElement).checked)}
              />
              <span class="slider"></span>
            </label>
            <span class="name">{m.module_name}</span>
            <span class="summary muted">{m.summary || m.code.name}</span>
            <span class="pill {p.kind}" title={p.title}>{p.text}</span>
            <span class="row-actions">
              {#if outdated(m)}
                <button
                  class="update"
                  title="Make its code again with its Wizard now, with the same values"
                  onclick={() => update([m])}>Update</button
                >
              {/if}
              <button disabled={!editable(m)} onclick={() => onOpen(m)}>Edit</button>
              <button onclick={() => view(m)}>View code</button>
              <button onclick={() => onEdit("duplicate", m)}>Duplicate</button>
              <button onclick={() => remove(m)}>Delete</button>
            </span>
          </div>
          {#if open}
            <div class="details">
              <dl>
                <dt>Wizard</dt>
                <dd>{m.code.name}</dd>
                {#each m.values as v (v.id)}
                  <dt>{v.label}</dt>
                  <dd>{v.text}</dd>
                {/each}
              </dl>
            </div>
          {/if}
        </div>
      {/each}
    </section>
  {/each}
</div>

<!-- The row menu closes on any click, and on Escape wherever the focus is. -->
<svelte:window
  onclick={() => (rowMenu = null)}
  onkeydowncapture={(e) => {
    if (rowMenu && e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      rowMenu = null;
    }
  }}
/>

{#if rowMenu}
  {@const rm = rowMenu.m}
  <div
    class="context-menu"
    role="menu"
    tabindex="-1"
    aria-label={`${rm.module_name} menu`}
    use:arrowNav={{ items: "[role=menuitem]", whileOpen: true }}
    onpointermove={(e) => {
      const item = (e.target as Element).closest<HTMLElement>("[role=menuitem]:not(:disabled)");
      if (item && document.activeElement !== item) item.focus();
    }}
    style:left="{rowMenu.x}px"
    style:top="{rowMenu.y}px"
  >
    <button role="menuitem" disabled={!editable(rm)} onclick={() => fromRowMenu(onOpen)}>Edit</button>
    <button role="menuitem" onclick={() => fromRowMenu(view)}>View code</button>
    <button role="menuitem" onclick={() => fromRowMenu((m) => onEdit("duplicate", m))}>Duplicate</button>
    <button role="menuitem" onclick={() => fromRowMenu(remove)}>Delete</button>
  </div>
{/if}

{#if viewing}
  {@const v = viewing}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="overlay" onclick={() => (viewing = null)}>
    <div
      class="dialog"
      use:wordHighlight={"pre"}
      role="dialog"
      aria-modal="true"
      aria-label={`${v.module_name}'s code`}
      tabindex="-1"
      onclick={(e) => e.stopPropagation()}
      onkeydown={(e) => e.key === "Escape" && (viewing = null)}
    >
      <header>
        <h2>{v.module_name}</h2>
        <button class="close" title="Close" onclick={() => (viewing = null)}>✕</button>
      </header>
      <div class="part">
        <h3>Instantiation</h3>
        {#if instantiation && "text" in instantiation}
          {@const t = instantiation.text}
          {#if copyNote?.part === "instantiation"}<span class="copied" class:failed={copyNote.failed} role="status">{copyNote.text}</span>{/if}
          <button class="secondary" onclick={() => copyPart("instantiation", t)}>Copy</button>
        {/if}
      </div>
      {#if instantiation === null}
        <p class="muted">Asking the {v.code.name}…</p>
      {:else if "error" in instantiation}
        <p class="muted">{instantiation.error}</p>
      {:else}
        <pre class="code short" aria-label="Instantiation">{instantiation.text}</pre>
      {/if}
      <div class="part">
        <h3>Module</h3>
        {#if copyNote?.part === "module"}<span class="copied" class:failed={copyNote.failed} role="status">{copyNote.text}</span>{/if}
        <button class="secondary" onclick={() => copyPart("module", codeOf(v))}>Copy</button>
      </div>
      <pre class="code" aria-label="Module">{codeOf(v)}</pre>
      <footer>
        <button class="primary" onclick={() => (viewing = null)}>Close</button>
      </footer>
    </div>
  </div>
{/if}

<style>
  .page {
    height: 100%;
    overflow: auto;
    padding: 16px 20px;
    box-sizing: border-box;
    background: var(--bg);
    color: var(--fg);
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 12px;
  }
  .title {
    display: flex;
    align-items: baseline;
    gap: 12px;
    flex-wrap: wrap;
  }
  h2 {
    margin: 0;
    font-size: 18px;
  }
  .actions {
    display: flex;
    gap: 8px;
  }
  .muted {
    color: var(--muted);
  }
  .empty {
    margin: 24px 0;
  }
  .error-text {
    color: var(--error-mark);
  }
  button {
    font: inherit;
    cursor: pointer;
  }
  .primary,
  .secondary {
    padding: 4px 12px;
    border-radius: 6px;
    border: 1px solid var(--border);
  }
  .primary {
    background: var(--accent);
    border-color: var(--accent);
    color: #fff;
  }
  .secondary {
    background: var(--bg);
    color: var(--fg);
  }
  .add-wrap {
    position: relative;
  }
  .add-menu {
    position: absolute;
    right: 0;
    top: calc(100% + 4px);
    z-index: 10;
    min-width: 200px;
    max-height: 60vh;
    overflow: auto;
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: 6px;
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.15);
    padding: 4px 0;
  }
  /* Each group a gray band, as the page's groups, its Wizards indented
     under it, so the hierarchy shows (the user's request, 2026-12-18). */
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
  .add-menu button {
    display: block;
    width: 100%;
    text-align: left;
    border: none;
    background: none;
    color: var(--fg);
    padding: 4px 20px 4px 22px;
  }
  .add-menu button:hover:not(:disabled) {
    background: var(--tabs-bg);
  }
  .add-menu button:disabled {
    color: var(--muted);
    cursor: default;
  }
  section {
    margin-bottom: 12px;
  }
  .group {
    margin: 0;
    padding: 4px 10px;
    font-size: 13px;
    font-weight: 600;
    background: var(--group-bg);
    color: var(--group-fg);
    border-radius: 4px;
  }
  .count {
    margin-left: 6px;
    font-weight: 400;
    color: var(--muted);
  }
  .row {
    border-bottom: 1px solid var(--border);
    border-left: 3px solid transparent;
  }
  /* As App.svelte's context menus (a tab's right-click menu). */
  .context-menu {
    position: fixed;
    z-index: 10;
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
  .row.selected {
    background: color-mix(in srgb, var(--accent) 12%, transparent);
    border-left-color: var(--accent);
  }
  .line {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px 4px;
  }
  .row.off .name,
  .row.off .summary {
    opacity: 0.55;
  }
  .chevron {
    border: none;
    background: none;
    color: var(--muted);
    width: 32px;
    height: 32px;
    padding: 0;
    font-size: 28px;
    line-height: 1;
    cursor: pointer;
  }
  .chevron:hover {
    color: var(--fg);
  }
  .name {
    font-family: ui-monospace, Menlo, Consolas, monospace;
    font-weight: 600;
  }
  .summary {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .pill {
    font-size: 11px;
    padding: 1px 8px;
    border-radius: 10px;
    white-space: nowrap;
  }
  .pill.ok {
    background: var(--status-ok-bg);
    color: var(--status-ok-fg);
  }
  .pill.warning {
    background: color-mix(in srgb, var(--warning-mark) 20%, transparent);
  }
  .pill.update {
    background: color-mix(in srgb, var(--accent) 20%, transparent);
  }
  .row-actions button.update {
    border-color: var(--accent);
    color: var(--accent);
  }
  .pill.error {
    background: var(--error-mark);
    color: #fff;
  }
  .row-actions {
    display: flex;
    gap: 4px;
  }
  .row-actions button {
    border: 1px solid var(--border);
    background: var(--bg);
    color: var(--fg);
    border-radius: 4px;
    padding: 1px 8px;
    font-size: 12px;
  }
  .row-actions button:disabled {
    color: var(--muted);
    cursor: default;
  }
  .switch {
    position: relative;
    display: inline-block;
    width: 30px;
    height: 16px;
    flex: none;
  }
  /* The invisible input covers the switch, so clicks reach it, not the slider. */
  .switch input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    opacity: 0;
    cursor: pointer;
    z-index: 1;
  }
  .slider {
    position: absolute;
    inset: 0;
    background: var(--border);
    border-radius: 8px;
    cursor: pointer;
    transition: background 0.15s;
  }
  .slider::before {
    content: "";
    position: absolute;
    left: 2px;
    top: 2px;
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: #fff;
    transition: transform 0.15s;
  }
  .switch input:checked + .slider {
    background: var(--accent);
  }
  .switch input:checked + .slider::before {
    transform: translateX(14px);
  }
  .switch input:focus-visible + .slider {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .details {
    display: flex;
    gap: 32px;
    flex-wrap: wrap;
    padding: 4px 0 10px 74px;
    font-size: 13px;
  }
  dl {
    display: grid;
    grid-template-columns: auto auto;
    gap: 2px 12px;
    margin: 0;
  }
  dt {
    color: var(--muted);
  }
  dd {
    margin: 0;
  }
  .overlay {
    position: fixed;
    inset: 0;
    z-index: 20;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
    background: rgba(0, 0, 0, 0.35);
  }
  /* As wide as its code needs (.code), and at least 720px. */
  .dialog {
    display: flex;
    flex-direction: column;
    width: fit-content;
    min-width: min(720px, 100%);
    max-width: 100%;
    max-height: 100%;
    background: var(--bg);
    color: var(--fg);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 12px 16px;
    box-sizing: border-box;
  }
  .close {
    border: none;
    background: none;
    color: var(--muted);
  }
  /* 80 columns, the width Wizards' code is written for (no line is
     longer), at the editor's font size, with room for the padding, a
     scroll bar (always shown on some systems, so its place is kept) and
     a few pixels, since 80 columns' width is fractional: no horizontal
     scroll bar. */
  .code {
    box-sizing: border-box;
    width: calc(80ch + 48px);
    scrollbar-gutter: stable;
    max-width: 100%;
    flex: 1;
    min-height: 0;
    overflow: auto;
    margin: 0 0 12px;
    padding: 8px;
    background: var(--tabs-bg);
    border-radius: 4px;
    font-family: ui-monospace, Menlo, Consolas, monospace;
    font-size: var(--editor-font-size, 13px);
  }
  .code.short {
    flex: none;
    max-height: 30%;
  }
  .part {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin: 4px 0 6px;
  }
  /* "Copied." just before the Copy pressed. */
  /* In the status bar's colors for done, so it's seen (the user's
     request, 2026-12-18); red when it failed. */
  .part .copied {
    margin-left: auto;
    margin-right: 8px;
    padding: 1px 8px;
    border-radius: 10px;
    font-size: 12px;
    font-weight: 600;
    background: var(--status-ok-bg);
    color: var(--status-ok-fg);
  }
  .part .copied.failed {
    background: none;
    color: var(--error-mark);
  }
  .part h3 {
    margin: 0;
    font-size: 13px;
    font-weight: 600;
  }
  footer {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }
</style>
