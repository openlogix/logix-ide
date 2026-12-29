<!--
  The Wizards page: what the tab of the project's Wizards file, wizards.sv,
  shows in place of its text. The file holds every Wizard module of the
  project as a marked block, and it's valid SystemVerilog that builds as it
  is; this page lists its modules (Logix Engine's edit_wizards_file, which
  also makes every change: this page never edits the text itself), in one
  list by name, each with a switch to turn it on or off (an off module stays in
  the file and isn't built: only one module of a name is on) and its values in plain words (View shows its code). The page never
  shows the file's text: an external viewer does. Each listing also asks Logix Engine
  (update_wizard_code) which modules their Wizards now make differently,
  such as after a newer Logix Catalog fixed a Wizard: those get Update
  available and Update, and Update all does them all. Code changes only
  when the user asks.
-->
<script lang="ts">
  import CloseButton from "./CloseButton.svelte";
  import HelpButton from "./HelpButton.svelte";
  import { onClosePopups } from "./popups";
  import { tick } from "svelte";
  import {
    backend,
    toUserError,
    WIZARDS_FILE,
    type BlockUpdate,
    type Definition,
    type WizardInfo,
    type WizardList,
    type WizardModule,
  } from "./backend";
  import { arrowNav } from "./arrowNav";
  import { groupPrefix, sortedModules, splitAt } from "./wizardNames";
  import { codeHover } from "./codeHover";
  import type { HoverIn, NameInCode } from "./hover";
  import WizardMenu from "./WizardMenu.svelte";
  import { textMenu } from "./textMenu";
  import { wordHighlight } from "./wordHighlight";
  import CodeSearch from "./CodeSearch.svelte";

  let {
    text,
    wizards,
    boardName,
    onEdit,
    onOpen,
    onAdd,
    instantiationOf,
    onDiagram,
    onHover,
    busy,
    checkUpdates,
    onUpdate,
    changed = null,
    onLineShown,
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
    /** Shows the module's diagram, of the module alone. */
    onDiagram: (module: WizardModule) => void;
    /** The declaration of a name in the code View shows, for its hover box. */
    onHover: HoverIn;
    /** A task is running, or the FPGA tools aren't ready: no diagram now. */
    busy: boolean;
    /** Every module's block made again with its Wizard now (update_wizard_code), without changing the text. */
    checkUpdates: (text: string) => Promise<BlockUpdate[]>;
    /** Makes the blocks (their indexes, update_wizard_code's) again and puts the text in the editor. */
    onUpdate: (blocks: number[], names: string[]) => Promise<void>;
    /**
     * The module just added or updated (Add to wizards.sv, a Wizard's
     * Update, Update and Update all), by its place in the file, with a
     * count that goes up each time: its row is highlighted and scrolled
     * into view, to point to the change (the user's request, 2026-12-18).
     * With a line of the file (Go to source, a link in the output), its
     * code opens too, as View code does, at that line.
     */
    changed?: { index: number; seq: number; line?: number | null } | null;
    /** `changed`'s line was used: it's not for the next time the page shows. */
    onLineShown?: () => void;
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
  $effect(() => onClosePopups(() => (rowMenu = null)));

  /** A right-click on a row highlights it and opens its menu: Edit, View code,
   * Diagram, Duplicate and Delete, as its buttons. */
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
  /** So that Escape reaches View code's window as soon as it opens. */
  function focusOnOpen(node: HTMLElement) {
    node.focus({ preventScroll: true });
  }

  /** The module whose code View shows. */
  let viewing = $state<WizardModule | null>(null);
  type Part = "instantiation" | "module";
  /** The line marked in one of its parts, from 0: View opened for it, or a
   * name's hover box led to it. */
  let viewLine = $state<{ part: Part; line: number } | null>(null);
  let lineEl = $state<HTMLElement | null>(null);

  /** Its hover boxes: the instantiation is looked up in a module around it. */
  const USE_FILE = "use.sv";
  function hoverIn(m: WizardModule, part: Part) {
    const file = part === "module" ? WIZARDS_FILE : USE_FILE;
    const added = part === "module" ? 0 : 1;
    return {
      lookup: (at: NameInCode) => {
        const files = [{ name: WIZARDS_FILE, text: codeOf(m) }];
        if (instantiation && "text" in instantiation) {
          files.push({ name: USE_FILE, text: `module use_of_it;\n${instantiation.text}\nendmodule\n` });
        }
        return onHover(files, file, { ...at, line: at.line + added });
      },
      go: async (to: Definition) => {
        const inModule = to.file === WIZARDS_FILE;
        viewLine = { part: inModule ? "module" : "instantiation", line: to.line - (inModule ? 1 : 2) };
        await tick();
        lineEl?.scrollIntoView({ block: "center" });
      },
      isHere: (at: NameInCode, to: Definition) => to.file === file && to.line === at.line + added,
    };
  }

  /** A line of the file as a line of the module's code, from 0; null on its
   * marks. The code ends right before its end line. */
  function lineInCode(m: WizardModule, line: number): number | null {
    const count = codeOf(m).split("\n").length;
    const at = line - (m.code.last_line - count);
    return at >= 0 && at < count ? at : null;
  }

  // Scrolls to the line, again once the instantiation above it has come.
  $effect(() => {
    void instantiation;
    lineEl?.scrollIntoView({ block: "center" });
  });
  /** View's instantiation: null while it's asked for, or the reason there's none. */
  let instantiation = $state<{ text: string } | { error: string } | null>(null);

  /** View code's Copy that was just pressed, and what it says next to it
   * ("Copied.", or why it failed), for 2 seconds. */
  let copyNote = $state<{ part: Part; text: string; failed?: boolean } | null>(null);
  let copyTimer: ReturnType<typeof setTimeout> | undefined;
  async function copyPart(part: Part, text: string) {
    clearTimeout(copyTimer);
    try {
      await backend.copyText(text);
      copyNote = { part, text: "Copied." };
    } catch (e) {
      copyNote = { part, text: toUserError(e).message, failed: true };
    }
    copyTimer = setTimeout(() => (copyNote = null), 2000);
  }

  async function view(m: WizardModule, line: number | null = null) {
    copyNote = null;
    viewing = m;
    viewLine = line === null ? null : { part: "module", line };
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
    if (c.line) {
      // Not over another dialog, such as a Wizard's; in place of another View.
      const other = !viewing && document.querySelector('[role="dialog"][aria-modal="true"]');
      if (!other) void view(m, lineInCode(m, c.line));
      onLineShown?.();
    }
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

  /** The page's order: by module name, so the modules of one name are next to each other. */
  const sorted = $derived(sortedModules(modules));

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
    /** The Status line of the module's details: very short. */
    status: string;
  } {
    if (m.code.problem) {
      return { text: "Problem", kind: "error", title: m.code.problem, status: `Problem: ${m.code.problem}` };
    }
    const w = wizardOf(m);
    if (!w) {
      return {
        text: "Unknown Wizard",
        kind: "warning",
        title: "This Wizard wasn't found. Try Help > Check for Updates.",
        status: "Unknown Wizard, try Help > Check for Updates",
      };
    }
    if (!w.available) {
      return {
        text: "Not available",
        kind: "warning",
        title: `This board can't use the ${w.name}${w.reason ? `: ${w.reason}` : "."}`,
        status: w.reason ? `Not available on this board: ${w.reason}` : "Not available on this board",
      };
    }
    const u = updateOf(m);
    if (outdated(m)) {
      return {
        text: "Update available",
        kind: "update",
        title: `The ${w.name} has changed: click Update to regenerate this code.${
          m.code.edited ? " Your changes by hand will be lost." : ""
        }`,
        status: m.code.edited
          ? "Update available, but it replaces your changes by hand"
          : "Update available, click Update to regenerate",
      };
    }
    if (m.code.edited) {
      return {
        text: "Edited by hand",
        kind: "warning",
        title: "This code was changed by hand. Regenerating it with Edit will lose those changes.",
        status: "Edited by hand, regenerating loses the changes",
      };
    }
    // Whether it's up to date isn't known until update_wizard_code answers.
    const known = !!u && !u.problem;
    return {
      text: "OK",
      kind: "ok",
      // The user's words (2026-12-29).
      title: known ? "Up to date: no need to regenerate this code." : undefined,
      status: known ? "Up to date, no need to regenerate" : "OK, updates not checked",
    };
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

<div class="page" aria-label="Code Wizards" bind:this={page}>
  <header>
    <div class="title">
      <h2>Code Wizards</h2>
      <span class="muted"
        >wizards.sv · {modules.length} {modules.length === 1 ? "module" : "modules"}, {onCount} on · {boardName}</span
      >
      <HelpButton screen="code-wizards" />
    </div>
    <!-- Below the title, on the left, so a group's Wizards open to the
         right, where its arrow points (the user's requests, 2026-12-18). -->
    <div class="actions">
      <div class="add-wrap">
        <button
          class="primary"
          aria-expanded={adding}
          title="Make a module with a Code Wizard, and add it to wizards.sv"
          onclick={() => (adding = !adding)}>Add Wizard Module</button
        >
        {#if adding}
          <WizardMenu {wizards} {onAdd} onClose={() => (adding = false)} />
        {/if}
      </div>
      {#if outdatedModules.length}
        <button
          class="secondary"
          title="Make every module whose Wizard now makes other code again"
          onclick={() => update(outdatedModules)}>Update all ({outdatedModules.length})</button
        >
      {/if}
    </div>
  </header>

  {#if error}
    <p class="error-text" role="alert">{error}</p>
  {:else if modules.length === 0}
    <p class="empty muted">
      No modules yet. Add one with Add Wizard Module, here or in the Project menu.
    </p>
  {/if}

  {#each sorted as m (key(m))}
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
          title={open ? "Hide this module's values" : "Show this module's values"}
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
          <button
            disabled={!editable(m)}
            title="Change this module's values and regenerate its code"
            onclick={() => onOpen(m)}>Edit</button
          >
          <button title="Show this module's code, and how to use it in your design" onclick={() => view(m)}>View code</button>
          <button title="Show this module's diagram" disabled={busy} onclick={() => onDiagram(m)}>Diagram</button>
          <button title="Add a copy of this module, turned off, to wizards.sv" onclick={() => onEdit("duplicate", m)}>Duplicate</button>
          <button title="Remove this module from wizards.sv" onclick={() => remove(m)}>Delete</button>
        </span>
      </div>
      {#if open}
        <div class="details">
          <dl>
            <dt>Wizard</dt>
            <!-- With its group, as the menu has it (the user's request, 2026-12-28). -->
            <dd>{groupPrefix(wizards.groups, m.group)}{m.code.name}</dd>
            <!-- What the row's mark means, in words (the user's request, 2026-12-29). -->
            <dt>Status</dt>
            <dd class="status">{p.status}</dd>
            {#each m.values as v (v.id)}
              <dt>{v.label}</dt>
              <dd>{v.text}</dd>
            {/each}
          </dl>
        </div>
      {/if}
    </div>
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
    <button role="menuitem" onclick={() => fromRowMenu((m) => view(m))}>View code</button>
    <button role="menuitem" disabled={busy} onclick={() => fromRowMenu(onDiagram)}>Diagram</button>
    <button role="menuitem" onclick={() => fromRowMenu((m) => onEdit("duplicate", m))}>Duplicate</button>
    <button role="menuitem" onclick={() => fromRowMenu(remove)}>Delete</button>
  </div>
{/if}

{#if viewing}
  {@const v = viewing}
  {#snippet code(part: Part, label: string, text: string)}
    {@const [before, line, after] = viewLine?.part === part ? splitAt(text, viewLine.line) : [text, null, ""]}
    <pre
      class="code"
      aria-label={label}
      use:textMenu
      use:codeHover={hoverIn(v, part)}>{before}{#if line !== null}<span class="at-line" bind:this={lineEl}>{line}</span>{/if}{after}</pre
    >
  {/snippet}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="overlay" onclick={() => (viewing = null)}>
    <div
      class="dialog"
      use:wordHighlight={"pre"}
      use:focusOnOpen
      role="dialog"
      aria-modal="true"
      aria-label={`${v.module_name}'s code`}
      tabindex="-1"
      onclick={(e) => e.stopPropagation()}
      onkeydown={(e) => e.key === "Escape" && (viewing = null)}
    >
      <header>
        <h2>{v.module_name}</h2>
        <!-- Where the code is, for those Go to source brings here (the
             user's request, 2026-12-27). -->
        <span class="file muted">wizards.sv</span>
        <CodeSearch />
        <HelpButton screen="code-wizards" />
        <CloseButton onclick={() => (viewing = null)} />
      </header>
      <!-- Both parts scroll as one (the user's request, 2026-12-23). -->
      <div class="parts">
        <div class="part">
          <h3>Instantiation</h3>
          {#if instantiation && "text" in instantiation}
            {@const t = instantiation.text}
            {#if copyNote?.part === "instantiation"}<span class="copied" class:failed={copyNote.failed} role="status">{copyNote.text}</span>{/if}
            <button class="secondary" title="Copy the instantiation, to paste into your design" onclick={() => copyPart("instantiation", t)}>Copy</button>
          {/if}
        </div>
        {#if instantiation === null}
          <p class="muted">Asking the {v.code.name}…</p>
        {:else if "error" in instantiation}
          <p class="muted">{instantiation.error}</p>
        {:else}
          {@render code("instantiation", "Instantiation", instantiation.text)}
        {/if}
        <div class="part">
          <h3>Module</h3>
          {#if copyNote?.part === "module"}<span class="copied" class:failed={copyNote.failed} role="status">{copyNote.text}</span>{/if}
          <button class="secondary" title="Copy the module's code" onclick={() => copyPart("module", codeOf(v))}>Copy</button>
        </div>
        {@render code("module", "Module", codeOf(v))}
      </div>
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
    flex-direction: column;
    align-items: flex-start;
    /* The buttons have the same space above and below, 24px (the user's
       request, 2026-12-28): the title's line has 5px of it, under its letters. */
    gap: 19px;
    margin-bottom: 24px;
  }
  .title {
    align-self: stretch;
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
  .title :global(.help) {
    margin-left: auto;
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
  /* The name, with the × at the right, not the page's stacked header. */
  .dialog header {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 14px;
  }
  /* The module's name in the accent color, as in the Wizard's Edit (the
     user's request, 2026-12-23). */
  .dialog h2 {
    color: var(--accent);
  }
  .dialog .file {
    margin-left: 10px;
    white-space: nowrap;
  }
  /* The one scroll bar, for both parts. 80 columns wide, the width
     Wizards' code is written for (no line is longer), at the editor's font
     size (its own font, since ch is by it), with room for the code's
     padding, the scroll bar (always shown on some systems, so its place is
     kept) and a few pixels, since 80 columns' width is fractional: no
     horizontal scroll bar. */
  .parts {
    box-sizing: border-box;
    width: calc(80ch + 60px);
    /* Space between the code and the scroll bar (the user's request,
       2026-12-23). */
    padding-right: 12px;
    max-width: 100%;
    flex: 1;
    min-height: 0;
    overflow: auto;
    scrollbar-gutter: stable;
    margin-bottom: 12px;
    font-family: ui-monospace, Menlo, Consolas, monospace;
    font-size: var(--editor-font-size, 13px);
  }
  /* A longer line, from an edit by hand, widens its box. */
  .code {
    box-sizing: border-box;
    width: max-content;
    min-width: 100%;
    margin: 0 0 12px;
    padding: 8px;
    background: var(--tabs-bg);
    border-radius: 4px;
    font: inherit;
  }
  .code:last-child {
    margin-bottom: 0;
  }
  .code:focus {
    outline: none;
  }
  /* Its title and Copy stay in view while its code scrolls; the next
     part's then takes their place. */
  .part {
    display: flex;
    align-items: center;
    justify-content: space-between;
    position: sticky;
    top: 0;
    left: 0;
    padding: 4px 0 6px;
    background: var(--bg);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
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
