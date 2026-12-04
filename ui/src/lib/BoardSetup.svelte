<!--
  Project > Board Setup… (and the Board Explorer's link): the project's
  changes to its board's resources, saved as `boards/<id>.json` (the
  user's design, 2026-12-02, Milestone 7: custom boards without editing a
  file). A board built on a supported board lists that board's resources,
  each marked as the supported board's, changed, added or hidden; Save
  writes only the differences (a JSON Merge Patch), so the rest follows
  Logix Catalog's updates. A board of the project's own lists its own.
  Save as New Board… saves them as another board of the project. The
  logic and the words for the file are in `boardSetup.ts`.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { focusOnMount } from "./focus";
  import Icon from "./Icon.svelte";
  import ConfirmDialog from "./ConfirmDialog.svelte";
  import { backend, type FpgaPin } from "./backend";
  import {
    BOARD_ID,
    FILE_ONLY_TYPES,
    FORM_TYPES,
    PMOD_DRAWING,
    PMOD_POSITIONS,
    pmodPinsFrom,
    pmodRepeated,
    POSITION_KINDS,
    connectors,
    formOf,
    formProblem,
    pmodPinProblems,
    gridKept,
    hasActive,
    hasPinList,
    listed,
    hide,
    jsonEqual,
    kindHasValue,
    newForm,
    nextPositionId,
    originOf,
    pinFields,
    pinUsers,
    pinsOf,
    put,
    remove,
    resourceOf,
    show,
    undo,
    whereText,
    type FileProblem,
    type Origin,
    type Res,
    type ResourceForm,
    type SetupState,
  } from "./boardSetup";

  let {
    initial,
    boardName,
    baseName,
    takenIds,
    fpgaId,
    partNumber,
    ioStandards,
    fileProblems = [],
    onSave,
    onSaveAsNew,
    onClose,
  }: {
    /** The board's resources when the dialog opened. */
    initial: SetupState;
    /** The board's name, for the title. */
    boardName: string;
    /** The supported board's name (null for a board of the project's own). */
    baseName: string | null;
    /** Board IDs in use (supported and project boards), for Save as New Board. */
    takenIds: string[];
    /** The board's FPGA, whose package pins the pin fields suggest and check (null: none). */
    fpgaId: string | null;
    /** The FPGA's part number, for the "Not a pin of" hint. */
    partNumber: string | null;
    /**
     * The I/O standards the FPGA's family takes (Logix Engine's
     * `io_standards`), the only ones offered. None (iCE40) means no I/O
     * standard field, unless the resource already has one, to clear.
     */
    ioStandards: string[];
    /**
     * The problems Logix Engine found in the board's file as it is on disk,
     * which keep the project from using its boards (empty: none), each with
     * the resource it's in, whose row shows it.
     */
    fileProblems?: FileProblem[];
    /** Saves the board's file; rejects with a message for people. */
    onSave: (s: SetupState) => Promise<void>;
    /** Saves as a new board of the project; rejects with a message for people. */
    onSaveAsNew: (s: SetupState, id: string, name: string) => Promise<void>;
    onClose: () => void;
  } = $props();

  const copy = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

  let s = $state<SetupState>(untrack(() => copy(initial)));
  /** The resource being edited: its name before (null for a new one) and the form. */
  let editing = $state<{ oldName: string | null; form: ResourceForm; before: Res | null } | null>(null);
  /** Save as New Board's ID and name, while it's asked. */
  let saveAs = $state<{ id: string; name: string } | null>(null);
  /** The resource whose Delete waits for the user's yes (null: none). */
  let deleting = $state<string | null>(null);
  let busy = $state(false);
  let error = $state<string | null>(null);

  const fileName = $derived(`boards/${s.boardId}.json`);
  /**
   * The panel's title, true to what it does (the user's rule, 2026-12-04:
   * no generic "Board Setup" title): saving a copy, or changing the board,
   * which for a board built on a supported one means customizing it.
   */
  const title = $derived(
    saveAs ? `Save ${boardName} as a New Board` : baseName ? `Customize ${boardName}` : `Edit ${boardName}`,
  );
  const names = $derived(Object.keys(s.working));
  /** Connectors to copy a pin from: the board's others, not the one being edited. */
  const conns = $derived(connectors(s.working).filter((c) => c.name !== editing?.oldName));
  const users = $derived(pinUsers(s.working));
  const changed = $derived(JSON.stringify(s.working) !== JSON.stringify(initial.working));
  /** The file's problems still there: a resource's go once it's changed, hidden or removed. */
  const openProblems = $derived(
    fileProblems.filter(
      (p) =>
        p.resource === null ||
        !(p.resource in initial.working) ||
        (p.resource in s.working && jsonEqual(s.working[p.resource], initial.working[p.resource])),
    ),
  );
  const unique = (xs: string[]) => [...new Set(xs)];
  /** A resource's problems, for its row. */
  const problemsOf = (name: string) => unique(openProblems.filter((p) => p.resource === name).map((p) => p.message));
  /** The problems no row shows: in the board's own fields, or a resource the form can't list. */
  const boardProblems = $derived(
    unique(
      openProblems
        .filter((p) => p.resource === null || !names.includes(p.resource))
        .map((p) => (p.resource === null ? p.message : `${p.resource}: ${p.message}`)),
    ),
  );
  const differsFromBase = $derived(
    s.base !== null && names.some((n) => originOf(s, n) !== "base"),
  );

  /** The resource whose row was clicked, highlighted to keep its data in view. */
  let selected = $state<string | null>(null);

  /**
   * A resource's status on a board built on a supported board. "Removed"
   * (not "hidden"): designs on this board can't use it at all, and Restore
   * brings it back as the supported board has it.
   */
  const ORIGIN_LABEL: Record<Origin, string> = {
    base: "Inherited",
    changed: "Changed",
    added: "Added",
    hidden: "Removed",
    own: "",
  };
  const ORIGIN_TITLE: Record<Origin, string> = $derived({
    base: `As ${baseName} has it: it follows that board's updates`,
    changed: `Changed in this project: ${baseName}'s updates don't change it`,
    added: `Added in this project: ${baseName} has no such resource`,
    hidden: `Removed in this project: designs on this board can't use it. Restore brings it back.`,
    own: "",
  });

  const typeLabel = (t: unknown) =>
    FORM_TYPES.find((x) => x.type === t)?.label ?? (t === "led_matrix" ? "LED matrix" : String(t));

  /** The resource shown in row `name`: a hidden one as the supported board has it. */
  const rowRes = (name: string): Res => s.working[name] ?? s.baseResources[name] ?? {};

  function pinsText(r: Res): string {
    if (r.type === "pmod" && Array.isArray(r.pins)) return r.pins.join(", ");
    if (r.type === "header") {
      const n = Object.keys((r.positions as object) ?? {}).length;
      const pins = connectors({ h: r })[0]?.pins.map((p) => p.pin) ?? [];
      return `${n} ${n === 1 ? "position" : "positions"}${pins.length ? `: ${pins.join(", ")}` : ""}`;
    }
    return pinsOf(r).join(", ");
  }

  /** Pins this resource shares with others, for a quiet warning. */
  function shared(name: string): string[] {
    const r = s.working[name];
    if (!r) return [];
    return [...new Set(pinsOf(r))].filter((p) => (users.get(p) ?? []).length > 1);
  }

  function startEdit(name: string) {
    const r = s.working[name];
    if (!r) return;
    error = null;
    editing = { oldName: name, form: formOf(name, r), before: copy(r) };
  }

  let addType = $state("");
  function startAdd(type: string) {
    if (!type) return;
    error = null;
    editing = { oldName: null, form: newForm(type, names), before: null };
    addType = "";
  }

  const taken = $derived(editing ? names.filter((n) => n !== editing!.oldName) : names);
  const problem = $derived(editing ? formProblem(editing.form, taken) : null);
  /** A PMOD's pin problems, shown under its drawing, not again at the bottom. */
  const pmodProblems = $derived(editing?.form.type === "pmod" ? pmodPinProblems(editing.form.pins) : []);

  /** The supported board's own resource of the one being edited (null: none, or a new one). */
  const editBase = $derived(
    editing?.oldName != null ? (s.baseResources[editing.oldName] ?? null) : null,
  );
  /** Whether the form differs from the supported board's resource, which Restore brings back. */
  const editDiffers = $derived(
    !!editing &&
      editBase !== null &&
      JSON.stringify(editing.form) !== JSON.stringify(formOf(editing.oldName!, editBase)),
  );

  /** The editor's Restore: the form as the supported board has the resource. */
  function restoreForm() {
    if (!editing || editing.oldName === null || !editBase) return;
    editing.form = formOf(editing.oldName, editBase);
  }

  function applyEdit() {
    if (!editing || problem) return;
    const { oldName, form } = editing;
    if (oldName !== null && editBase && !editDiffers) {
      // Back as the supported board has it: inherited again, not a copy.
      undo(s, oldName);
    } else {
      put(s, oldName, form.name, resourceOf(form, editing.before));
    }
    editing = null;
  }

  /** The FPGA's package pins (Logix Engine's get_fpga_pins); null until loaded, or when they can't be. */
  let fpgaPins = $state<FpgaPin[] | null>(null);
  const pinNames = $derived(new Set((fpgaPins ?? []).map((p) => p.pin)));
  $effect(() => {
    const id = fpgaId;
    fpgaPins = null;
    if (!id) return;
    let live = true;
    // Without the list, the fields just have no suggestions or checks.
    backend
      .fpgaPins(id)
      .then((pins) => {
        if (live) fpgaPins = pins;
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  });

  /** True when the FPGA's pins are known and `pin` isn't one of them. */
  function notAPin(pin: string): boolean {
    const p = pin.trim();
    return !!p && fpgaPins !== null && !pinNames.has(p);
  }

  /** Other resources using `pin`, for the hint under a pin field. */
  function alsoUsedBy(pin: string): string[] {
    const p = pin.trim();
    if (!p) return [];
    return (users.get(p) ?? []).filter((n) => n !== editing?.oldName);
  }

  function undoAll() {
    s.working = copy(s.baseResources);
  }

  async function save() {
    busy = true;
    error = null;
    try {
      await onSave($state.snapshot(s));
    } catch (e) {
      error = String((e as { message?: string }).message ?? e);
    } finally {
      busy = false;
    }
  }

  const saveAsProblem = $derived.by(() => {
    if (!saveAs) return null;
    const id = saveAs.id.trim();
    if (!id) return "Give the new board an ID.";
    if (!BOARD_ID.test(id)) return "The ID may have only lowercase letters, digits and -.";
    if (takenIds.includes(id)) return `There's already a board with the ID ${id}.`;
    if (!saveAs.name.trim()) return "Give the new board a name.";
    return null;
  });

  async function saveAsNew() {
    if (!saveAs || saveAsProblem) return;
    busy = true;
    error = null;
    try {
      await onSaveAsNew($state.snapshot(s), saveAs.id.trim(), saveAs.name.trim());
    } catch (e) {
      error = String((e as { message?: string }).message ?? e);
    } finally {
      busy = false;
    }
  }

  function onKey(e: KeyboardEvent) {
    // A delete question open: its own Escape answers it.
    if (e.key !== "Escape" || deleting) return;
    e.preventDefault();
    e.stopPropagation();
    if (editing) editing = null;
    else if (saveAs) saveAs = null;
    else onClose();
  }
</script>

<svelte:window onkeydowncapture={onKey} />

<div class="overlay">
  <div class="dialog" role="dialog" aria-modal="true" aria-label={title}>
    {#if fpgaPins}
      <datalist id="fpga-pins">
        {#each fpgaPins as p (p.pin)}<option value={p.pin}>{p.function ?? ""}</option>{/each}
      </datalist>
    {/if}
    <header>
      {#if editing}
        <!-- A resource's own panel: says it's about one resource, of which board. -->
        <h2>
          {editing.oldName === null
            ? `New Resource: ${typeLabel(editing.form.type)}`
            : `Edit Resource: ${editing.oldName}`}
        </h2>
        <p class="lead">
          A resource of the board <strong>{boardName}</strong>{#if partNumber}, whose FPGA is
            <strong>{partNumber}</strong>{/if}.
        </p>
      {:else if saveAs}
        <!-- Save as New Board: a copy that stands alone, so no inheritance. -->
        <h2>{title}</h2>
        <p class="lead">
          A copy of <strong>{boardName}</strong> with its resources as they are now, saved in this project as a board of
          its own. It stands alone{baseName
            ? `: it doesn't follow ${baseName} or Logix Catalog's updates`
            : ""}. The project switches to it.
        </p>
      {:else}
        <h2>{title}</h2>
        <dl class="facts">
          <dt>FPGA</dt>
          <dd>{partNumber ?? "Not known"}</dd>
          <dt>Defined</dt>
          {#if baseName}
            <dd>
              <span class="kind">Built on <strong>{baseName}</strong></span>, a supported board: only this project's
              changes are saved, in <code>{fileName}</code>. Everything else is inherited, so it follows that board's
              updates in Logix Catalog.
            </dd>
          {:else}
            <dd>
              <span class="kind">In full, in this project</span>: every resource is saved in
              <code>{fileName}</code>. It isn't built on a supported board, so Logix Catalog's updates don't change it.
            </dd>
          {/if}
        </dl>
      {/if}
    </header>

    {#if editing}
      {@const f = editing.form}
      <div class="body form">
        <div class="row"><span>Type</span><span>{typeLabel(f.type)}</span></div>
        <label class="row"
          ><span>Name</span><input
            bind:value={editing.form.name}
            spellcheck="false"
            autocomplete="off"
            use:focusOnMount
            title="The name designs use for it, a Verilog identifier"
          /></label
        >

        {#snippet pinInput(get: () => string, set: (v: string) => void, label: string)}
          <div class="row pin-row">
            <span>{label}</span>
            <span class="pin">
              <input
                value={get()}
                oninput={(e) => set(e.currentTarget.value)}
                list="fpga-pins"
                spellcheck="false"
                autocomplete="off"
              />
            </span>
            {#if notAPin(get())}
              <span class="hint bad">Not a pin of {partNumber ?? "the FPGA"}</span>
            {:else if alsoUsedBy(get()).length}
              <span class="hint">Also used by {alsoUsedBy(get()).join(", ")}</span>
            {/if}
          </div>
        {/snippet}

        {#each pinFields(f.type) as pf (pf.key)}
          {@render pinInput(
            () => f.pin[pf.key] ?? "",
            (v) => (f.pin[pf.key] = v),
            pf.required ? pf.label : `${pf.label} (optional)`,
          )}
        {/each}
        {#if f.type === "pmod"}
          {@const notPins = PMOD_POSITIONS.filter((_, i) => notAPin(f.pins[i] ?? ""))}
          <p class="note">
            Give the FPGA pin wired to each of the PMOD's 8 signal positions. It's drawn as you see it facing the
            connector, as in Digilent's PMOD specification: pin 1 at the top right (often a square pad), 7 below it;
            5 and 11 are GND, 6 and 12 are 3.3V.
          </p>
          {@const repeated = pmodRepeated(f.pins)}
          <div class="pmod" role="group" aria-label="PMOD positions">
            {#each PMOD_DRAWING as row, r (r)}
              {#each row as pos (pos.position)}
                <label class="pmod-cell" class:power={!!pos.power} class:first={pos.position === "1"}>
                  <span class="pos">{pos.position}</span>
                  {#if pos.power}
                    <span class="fixed">{pos.power}</span>
                  {:else}
                    <input
                      aria-label={`Position ${pos.position}`}
                      class:bad={notAPin(f.pins[pos.index] ?? "") || repeated.includes(pos.position)}
                      title={repeated.includes(pos.position)
                        ? `Pin ${(f.pins[pos.index] ?? "").trim()} is at another position too`
                        : notAPin(f.pins[pos.index] ?? "")
                          ? `Not a pin of ${partNumber ?? "the FPGA"}`
                        : alsoUsedBy(f.pins[pos.index] ?? "").length
                          ? `Also used by ${alsoUsedBy(f.pins[pos.index] ?? "").join(", ")}`
                          : `The FPGA pin wired to position ${pos.position}`}
                      value={f.pins[pos.index] ?? ""}
                      oninput={(e) => (f.pins[pos.index] = e.currentTarget.value)}
                      list="fpga-pins"
                      spellcheck="false"
                      autocomplete="off"
                    />
                  {/if}
                </label>
              {/each}
            {/each}
          </div>
          {#if notPins.length || pmodProblems.length}
            <div class="pin-problems" role="status">
              {#if notPins.length}
                <p>
                  Not {notPins.length === 1 ? "a pin" : "pins"} of {partNumber ?? "the FPGA"}: position{notPins.length ===
                  1
                    ? ""
                    : "s"}
                  {listed(notPins)}.
                </p>
              {/if}
              {#each pmodProblems as text (text)}<p>{text}</p>{/each}
            </div>
          {/if}
          {#if conns.length}
            <div class="row">
              <span></span>
              <span>
                <select
                  aria-label="Same pins as a connector"
                  title="Fills in the 8 pins from positions 1 to 4 and 7 to 10 of one of the board's connectors"
                  value=""
                  onchange={(e) => {
                    const c = conns.find((c) => c.name === e.currentTarget.value);
                    if (c) f.pins = pmodPinsFrom(c);
                    e.currentTarget.value = "";
                  }}
                >
                  <option value="">Same pins as a connector…</option>
                  {#each conns as c (c.name)}
                    <option value={c.name}>{c.name}</option>
                  {/each}
                </select>
              </span>
            </div>
          {/if}
        {:else if hasPinList(f.type)}
          {#each f.pins as _, i (i)}
            {@render pinInput(
              () => f.pins[i],
              (v) => (f.pins[i] = v),
              `Pin ${i + 1}`,
            )}
          {/each}
          <div class="row">
            <span></span>
            <span>
              <button class="small" onclick={() => f.pins.push("")}>Add a Pin</button>
              {#if f.pins.length > 1}
                <button class="small" onclick={() => f.pins.pop()}>Remove the Last Pin</button>
              {/if}
            </span>
          </div>
        {/if}
        {#if f.type === "header"}
          <div class="row">
            <span>Positions</span>
            <span class="muted">Each position's ID, as printed on the board or its schematic, and what it's wired to.</span>
          </div>
          {#each f.positions as row, i (i)}
            <div class="row">
              <span></span>
              <span class="position">
                <input
                  class="pos-id"
                  aria-label={`Position ${i + 1}: ID`}
                  bind:value={row.id}
                  spellcheck="false"
                  autocomplete="off"
                />
                <select aria-label={`Position ${row.id}: wired to`} bind:value={row.kind}>
                  {#each POSITION_KINDS as k (k.kind)}<option value={k.kind}>{k.label}</option>{/each}
                </select>
                {#if kindHasValue(row.kind)}
                  <input
                    aria-label={`Position ${row.id}: ${row.kind}`}
                    bind:value={row.value}
                    placeholder={row.kind === "pin" ? "FPGA pin" : row.kind === "power" ? "GND, VIN, 3.3V" : "Net name"}
                    list={row.kind === "pin" ? "fpga-pins" : undefined}
                    spellcheck="false"
                    autocomplete="off"
                  />
                {/if}
                <button
                  class="small"
                  title="Remove this position"
                  aria-label={`Remove position ${row.id}`}
                  disabled={f.positions.length === 1}
                  onclick={() => f.positions.splice(i, 1)}>Remove</button
                >
              </span>
              {#if row.kind === "pin" && notAPin(row.value)}
                <span class="hint bad">Not a pin of {partNumber ?? "the FPGA"}</span>
              {:else if row.kind === "pin" && alsoUsedBy(row.value).length}
                <span class="hint">Also used by {alsoUsedBy(row.value).join(", ")}</span>
              {/if}
            </div>
          {/each}
          <div class="row">
            <span></span>
            <span>
              <button class="small" onclick={() => f.positions.push({ id: nextPositionId(f.positions), kind: "pin", value: "" })}
                >Add a Position</button
              >
            </span>
          </div>
          {#if editing.before?.grid && !gridKept(editing.before, f.positions)}
            <p class="muted">
              The header's layout (its <code>grid</code>) is dropped, since its positions changed. Add it again in the file if
              you need it.
            </p>
          {/if}
        {/if}
        {#if f.type === "clock"}
          <label class="row"><span>Frequency (MHz)</span><input bind:value={editing.form.mhz} inputmode="decimal" /></label>
        {/if}
        {#if hasActive(f.type)}
          <label class="row"
            ><span>Active</span><select bind:value={editing.form.active}>
              <option value="">Not given</option>
              <option value="high">High (1 turns it on)</option>
              <option value="low">Low (0 turns it on)</option>
            </select></label
          >
        {/if}
        {#if ioStandards.length || f.ioStandard}
          {@const foreign = f.ioStandard && !ioStandards.includes(f.ioStandard) ? f.ioStandard : ""}
          <label class="row"
            ><span>I/O standard</span><select bind:value={editing.form.ioStandard}>
              <option value="">Not given</option>
              {#each ioStandards as io (io)}<option value={io}>{io}</option>{/each}
              {#if foreign}<option value={foreign}>{foreign}</option>{/if}
            </select></label
          >
          {#if foreign}
            <p class="note bad">
              {ioStandards.length
                ? `${foreign} isn't an I/O standard of ${partNumber ?? "the board's FPGA"}: choose another, or Not given.`
                : `${partNumber ?? "The board's FPGA"} has no I/O standards: choose Not given.`}
            </p>
          {/if}
        {/if}
        <label class="row"><span>Notes</span><input bind:value={editing.form.userNotes} /></label>
        {#if problem && !pmodProblems.includes(problem)}<p class="problem" role="status">{problem}</p>{/if}
      </div>
      <footer>
        {#if editBase}
          <button
            disabled={!editDiffers}
            title={`Back to the values ${baseName} has, inherited again (OK applies it)`}
            onclick={restoreForm}>Restore {baseName}'s Values</button
          >
        {/if}
        <span class="spacer"></span>
        <button onclick={() => (editing = null)}>Cancel</button>
        <button class="primary" disabled={!!problem} onclick={applyEdit}>OK</button>
      </footer>
    {:else if saveAs}
      <div class="body form">
        <p class="muted">
          Give it an ID and a name of its own. Its file is <code>boards/{saveAs.id.trim() || "<id>"}.json</code>,
          with every resource in it.
        </p>
        <label class="row"
          ><span>Board ID</span><input
            bind:value={saveAs.id}
            spellcheck="false"
            autocomplete="off"
            use:focusOnMount
            title="Lowercase letters, digits and -"
          /></label
        >
        <label class="row"><span>Name</span><input bind:value={saveAs.name} /></label>
        {#if saveAsProblem}<p class="problem" role="status">{saveAsProblem}</p>{/if}
        {#if error}<p class="problem" role="alert">{error}</p>{/if}
      </div>
      <footer>
        <span class="spacer"></span>
        <button onclick={() => (saveAs = null)} disabled={busy}>Cancel</button>
        <button class="primary" disabled={!!saveAsProblem || busy} onclick={saveAsNew}>Save</button>
      </footer>
    {:else}
      <div class="body">
        {#if boardProblems.length}
          <!-- Only what no row can show: a resource's problems are on its row. -->
          <div class="file-problems" role="alert">
            <p>
              Logix Engine found problems in <code>{fileName}</code> outside its resources, so the project can't use
              its boards until they're fixed:
            </p>
            <ul>
              {#each boardProblems as p, i (i)}<li>{p}</li>{/each}
            </ul>
          </div>
        {/if}
        <table class="resources">
          <thead
            ><tr
              ><th>Resource</th><th>Type</th><th>Pins</th>{#if s.base !== null}<th>Status</th>{/if}<th
                class="actions"
              ></th></tr
            ></thead
          >
          <tbody>
            {#each names as name (name)}
              {@const origin = originOf(s, name)}
              {@const r = rowRes(name)}
              {@const fileOnly = FILE_ONLY_TYPES.includes(String(r.type))}
              {@const rowProblems = problemsOf(name)}
              {@const where = whereText(r, conns)}
              {@const editable = origin !== "hidden" && !fileOnly}
              <!-- Click selects the row; double-click edits it, as Edit does (the buttons are the keyboard's way). -->
              <!-- svelte-ignore a11y_click_events_have_key_events -->
              <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
              <tr
                class:hidden={origin === "hidden"}
                class:has-problem={rowProblems.length > 0}
                class:selected={selected === name}
                aria-selected={selected === name}
                onclick={() => (selected = name)}
                ondblclick={(e) => {
                  if (editable && !(e.target as HTMLElement).closest("button")) startEdit(name);
                }}
              >
                <td><code>{name}</code></td>
                <td>{typeLabel(r.type)}</td>
                <td>
                  {pinsText(r)}
                  {#if where}<span class="hint" title="The board connector its pins are wired to">· on {where}</span>{/if}
                  {#if shared(name).length}
                    <span class="hint" title="Two resources on one pin can't both be used in a design"
                      >· {shared(name).join(", ")} also used elsewhere</span
                    >
                  {/if}
                </td>
                {#if s.base !== null}
                  <td>
                    {#if ORIGIN_LABEL[origin]}<span class="origin {origin}" title={ORIGIN_TITLE[origin]}
                        >{ORIGIN_LABEL[origin]}</span
                      >{/if}
                  </td>
                {/if}
                <td class="actions">
                  <!-- Two icon slots of one width, so the buttons line up from row to row. -->
                  <div class="slots">
                    {#if origin === "hidden"}
                      <span></span>
                      <button
                        class="icon"
                        aria-label={`Restore ${name}`}
                        title={`Restore ${name} as ${baseName} has it, for designs to use`}
                        onclick={() => show(s, name)}><Icon name="restore" size={16} /></button
                      >
                    {:else}
                      <button
                        class="icon"
                        disabled={fileOnly}
                        aria-label={`Edit ${name}`}
                        title={fileOnly ? `${typeLabel(r.type)} resources are edited in ${fileName}` : `Edit ${name}`}
                        onclick={() => startEdit(name)}><Icon name="edit" size={16} /></button
                      >
                      {#if origin === "base" || origin === "changed"}
                        <!-- The supported board's: hidden, so Restore brings it back. -->
                        <button
                          class="icon"
                          aria-label={`Remove ${name}`}
                          title={`Remove ${name} from this board: designs can't use it (Restore brings it back)`}
                          onclick={() => hide(s, name)}><Icon name="remove" size={16} /></button
                        >
                      {:else}
                        <!-- The project's own: gone with its settings, so it asks first (the user's request, 2026-12-04). -->
                        <button
                          class="icon"
                          aria-label={`Delete ${name}`}
                          title={`Delete ${name} and its settings`}
                          onclick={() => (deleting = name)}><Icon name="delete" size={16} /></button
                        >
                      {/if}
                    {/if}
                  </div>
                </td>
              </tr>
              {#if rowProblems.length}
                <tr class="row-problems">
                  <td colspan={s.base !== null ? 5 : 4}>
                    <ul>
                      {#each rowProblems as p, i (i)}<li>{p}</li>{/each}
                    </ul>
                  </td>
                </tr>
              {/if}
            {/each}
          </tbody>
        </table>
        {#if names.length === 0}<p class="muted">No resources yet.</p>{/if}
        <div class="add">
          <select aria-label="Add a resource" bind:value={addType} onchange={() => startAdd(addType)}>
            <option value="">Add a Resource…</option>
            {#each FORM_TYPES as t (t.type)}<option value={t.type}>{t.label}</option>{/each}
          </select>
        </div>
        {#if error}<p class="problem" role="alert">{error}</p>{/if}
      </div>
      <footer>
        {#if s.base !== null}
          <button
            disabled={!differsFromBase || busy}
            title={`Every resource as ${baseName} has it, without this project's changes`}
            onclick={undoAll}>Restore All</button
          >
        {/if}
        <button disabled={busy} onclick={() => (saveAs = { id: "", name: "" })}>Save as New Board…</button>
        <span class="spacer"></span>
        <button onclick={onClose} disabled={busy}>Cancel</button>
        <button class="primary" disabled={!changed || busy} onclick={save}>Save</button>
      </footer>
    {/if}
  </div>
</div>

{#if deleting}
  <ConfirmDialog
    content={{
      title: `Delete ${deleting}?`,
      lead: `${deleting} and its settings are deleted from this board. To have it back, add it again.`,
      steps: [],
      note: "Nothing is saved until you choose Save.",
      okLabel: "Delete",
    }}
    onAnswer={(yes) => {
      if (yes && deleting) remove(s, deleting);
      deleting = null;
    }}
  />
{/if}

<style>
  .overlay {
    position: fixed;
    inset: 0;
    z-index: 25;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
    background: rgba(0, 0, 0, 0.35);
  }
  .dialog {
    display: flex;
    flex-direction: column;
    width: min(860px, 100%);
    max-height: min(680px, 100%);
    background: var(--bg);
    color: var(--fg);
    border: 1px solid var(--border);
    border-radius: 10px;
    box-shadow: 0 16px 48px rgba(0, 0, 0, 0.3);
    font-size: 13px;
  }
  header {
    padding: 16px 20px 6px;
  }
  h2 {
    margin: 0 0 6px;
    font-size: 16px;
    font-weight: 600;
  }
  .lead {
    margin: 0;
    color: var(--muted);
  }
  .body {
    flex: 1;
    overflow: auto;
    padding: 8px 20px;
  }
  .resources {
    width: 100%;
    border-collapse: collapse;
  }
  .resources th {
    text-align: left;
    font-weight: 600;
    color: var(--muted);
    border-bottom: 1px solid var(--border);
    padding: 4px 6px;
  }
  .resources td {
    padding: 4px 6px;
    border-bottom: 1px solid var(--border);
    vertical-align: top;
  }
  /* A row with problems in the file: marked red, its problems on a row under it. */
  tr.has-problem td {
    border-bottom: none;
  }
  tr.has-problem td:first-child,
  .row-problems td {
    box-shadow: inset 3px 0 #c62828;
  }
  .row-problems td {
    color: #c62828;
  }
  .row-problems td {
    padding-top: 0;
  }
  .row-problems ul {
    margin: 0;
    padding-left: 18px;
  }
  tr.hidden td:not(.actions) {
    opacity: 0.5;
    text-decoration: line-through;
  }
  .actions {
    white-space: nowrap;
    width: 1%;
  }
  .slots {
    display: grid;
    grid-template-columns: repeat(2, 28px);
    gap: 4px;
  }
  button.icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 24px;
    padding: 0;
    color: var(--fg);
  }
  /* What the board is: its FPGA and whether it's built on a supported board. */
  .facts {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 4px 12px;
    margin: 6px 0 0;
    font-size: 13px;
  }
  .facts dt {
    color: var(--muted);
  }
  .facts dd {
    margin: 0;
  }
  .facts .kind {
    font-weight: 600;
  }
  /* The clicked row, to keep its data in view. */
  .resources tbody tr:not(.row-problems) {
    cursor: default;
  }
  .resources tr.selected td,
  .resources tr.selected + .row-problems td {
    background: color-mix(in srgb, var(--accent, #2f6feb) 14%, transparent);
  }
  .position {
    display: flex;
    gap: 6px;
    align-items: center;
  }
  .position .pos-id {
    width: 56px;
    flex: none;
  }
  .position input:not(.pos-id) {
    flex: 1;
    min-width: 0;
  }
  /* Plain text, so it lines up with its column's title. */
  .origin {
    white-space: nowrap;
  }
  .origin.base {
    color: var(--muted);
  }
  .origin.changed,
  .origin.added {
    color: var(--accent);
    font-weight: 600;
  }
  .origin.hidden {
    color: var(--muted);
    font-style: italic;
  }
  .hint {
    color: var(--muted);
    font-size: 12px;
  }
  /* Every problem in the dialog is red, the same red, with no other mark. */
  .hint.bad,
  .note.bad {
    color: #c62828;
  }
  .muted {
    color: var(--muted);
  }
  .problem {
    color: #c62828;
    margin: 8px 0 0;
    /* Logix Engine's problems, one a line. */
    white-space: pre-line;
  }
  .file-problems {
    color: #c62828;
    border: 1px solid currentColor;
    border-radius: 6px;
    padding: 8px 12px;
    margin: 0 0 10px;
  }
  .file-problems p,
  .file-problems ul {
    margin: 0;
  }
  .file-problems ul {
    padding-left: 18px;
    margin-top: 4px;
  }
  .add {
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 10px 0 4px;
  }
  .form .row {
    display: grid;
    grid-template-columns: 150px 1fr;
    align-items: center;
    gap: 2px 10px;
    margin: 6px 0;
  }
  /* A pin field, its connector menu, then its warning on the same row. */
  .form .row.pin-row {
    grid-template-columns: 150px auto 1fr;
  }
  /* A PMOD drawn as its connector: two rows of six positions. */
  .pmod {
    display: grid;
    grid-template-columns: repeat(6, auto);
    justify-content: start;
    gap: 6px;
    margin: 8px 0 4px 160px;
    padding: 8px;
    border: 1px solid var(--border);
    border-radius: 6px;
  }
  .pmod-cell {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    font-size: 12px;
  }
  .pmod-cell .pos {
    color: var(--muted);
  }
  .pmod-cell input,
  .pmod-cell .fixed {
    width: 5em;
    box-sizing: border-box;
    text-align: center;
  }
  .pmod-cell .fixed {
    padding: 3px 0;
    border: 1px dashed var(--border);
    border-radius: 5px;
  }
  .pmod-cell.first input {
    border-radius: 0;
  }
  .pmod-cell input.bad {
    border-color: #c62828;
    box-shadow: 0 0 0 1px #c62828;
  }
  /* A bad cell stays red while it has the focus. */
  .pmod-cell input.bad:focus-visible {
    outline-color: #c62828;
  }
  /* A PMOD's pin problems, right under its drawing. */
  .pin-problems {
    color: #c62828;
    font-size: 12px;
    margin: 4px 0 4px 160px;
  }
  .pin-problems p {
    margin: 2px 0;
  }
  .note {
    color: var(--muted);
    font-size: 12px;
    margin: 8px 0 4px;
  }
  .note.bad {
    margin-left: 160px;
  }
  /* A PMOD's GND and 3.3V positions: fixed, nothing to give. */
  .fixed {
    color: var(--muted);
  }
  .pin {
    display: flex;
    gap: 6px;
  }
  /* FPGA pins are short, such as 12 or A3. */
  .pin input {
    width: 5em;
  }
  input,
  select {
    font: inherit;
    padding: 3px 6px;
    border: 1px solid var(--border);
    border-radius: 5px;
    background: var(--bg);
    color: var(--fg);
  }
  footer {
    display: flex;
    gap: 8px;
    padding: 10px 20px 16px;
    border-top: 1px solid var(--border);
  }
  .spacer {
    flex: 1;
  }
  button {
    padding: 5px 14px;
    font: inherit;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--bg);
    color: var(--fg);
    cursor: pointer;
  }
  button.small {
    padding: 1px 8px;
    font-size: 12px;
  }
  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .primary {
    background: var(--accent);
    border-color: var(--accent);
    color: #fff;
  }
  code {
    font-size: 12px;
  }
</style>
