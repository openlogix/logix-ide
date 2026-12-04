<!--
  Project > Board Setup… (and the Board Explorer's link): a customized
  board, the project's own board file `boards/<id>.json` (the user's
  design, 2026-12-02, Milestone 7: custom boards without editing a file;
  simplified 2026-12-04: no inheritance). The dialog holds the whole
  board: its details (name, FPGA, how to program it) and its resources.
  A project on a supported board starts with New Board: an ID, a name and
  a board to start from (any board, or empty), copied once; nothing links
  the new board to it afterwards. Save as New Board… saves a copy under
  another ID and name. The logic and the words for the file are in
  `boardSetup.ts`.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { focusOnMount } from "./focus";
  import Icon from "./Icon.svelte";
  import ConfirmDialog from "./ConfirmDialog.svelte";
  import { backend, type FpgaFamily, type FpgaPin } from "./backend";
  import {
    ARGS_PLACEHOLDERS,
    BOARD_ID,
    CONNECTIONS,
    FILE_ONLY_TYPES,
    FORM_TYPES,
    MEMORIES,
    PMOD_DRAWING,
    PMOD_POSITIONS,
    PROGRAMMERS,
    applyBoardForm,
    boardFormOf,
    boardFormProblem,
    emptyState,
    hasChanges,
    newVariantForm,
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
    jsonEqual,
    kindHasValue,
    newForm,
    nextPositionId,
    pinFields,
    pinUsers,
    pinsOf,
    put,
    remove,
    resourceOf,
    variantText,
    whereText,
    type BoardForm,
    type FileProblem,
    type Res,
    type ResourceForm,
    type SetupState,
  } from "./boardSetup";

  let {
    initial,
    startFrom,
    defaultFrom,
    families,
    takenIds,
    ioStandardsOf,
    fileProblems = [],
    onLoad,
    onSave,
    onClose,
  }: {
    /** The project's own board, read from its file; null starts with New Board. */
    initial: SetupState | null;
    /** The boards a new board can start from, supported and the project's own. */
    startFrom: { id: string; label: string }[];
    /** The board New Board starts from unless the user picks another (the project's board). */
    defaultFrom: string | null;
    /** Logix Engine's FPGA families and their FPGAs, for the FPGA menu. */
    families: FpgaFamily[];
    /** Board IDs in use (supported and project boards), for a new board's ID. */
    takenIds: string[];
    /**
     * The I/O standards FPGA `fpgaId`'s family takes (Logix Engine's
     * `io_standards`), the only ones offered. None (iCE40) means no I/O
     * standard field, unless the resource already has one, to clear.
     */
    ioStandardsOf: (fpgaId: string) => string[];
    /**
     * The problems Logix Engine found in the board's file as it is on disk,
     * which keep the project from using its boards (empty: none), each with
     * the resource it's in, whose row shows it.
     */
    fileProblems?: FileProblem[];
    /** A new board's state: board `from`'s file copied (null: empty), with `id` and `name`; rejects with a message for people. */
    onLoad: (from: string | null, id: string, name: string) => Promise<SetupState>;
    /** Saves the board's file (`newBoard`: a new file, which the project switches to); rejects with a message for people. */
    onSave: (s: SetupState, newBoard: boolean) => Promise<void>;
    onClose: () => void;
  } = $props();

  const copy = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

  let s = $state<SetupState>(untrack(() => copy(initial ?? emptyState("", ""))));
  /** The board as last saved, or as it started, for "changed". */
  let before = $state<SetupState>(untrack(() => copy(initial ?? emptyState("", ""))));
  /** Whether the board has no file yet: Save writes a new one. */
  let isNew = $state(untrack(() => initial === null));
  /**
   * A new board's ID and name, while they're asked: for New Board (with the
   * board it starts from) or Save as New Board.
   */
  let naming = $state<{ mode: "new" | "saveAs"; id: string; name: string; from: string } | null>(
    untrack(() => (initial === null ? { mode: "new", id: "", name: "", from: defaultFrom ?? "" } : null)),
  );
  /** The board's details being edited (name, FPGA, programming). */
  let boardForm = $state<BoardForm | null>(null);
  /** The resource being edited: its name before (null for a new one) and the form. */
  let editing = $state<{ oldName: string | null; form: ResourceForm; before: Res | null } | null>(null);
  /** The resource whose Delete waits for the user's yes (null: none). */
  let deleting = $state<string | null>(null);
  let busy = $state(false);
  let error = $state<string | null>(null);

  const fileName = $derived(`boards/${s.boardId}.json`);
  /** The board's FPGA, from Logix Engine's families (null: none chosen, or unknown). */
  const fpga = $derived(families.flatMap((f) => f.fpgas).find((x) => x.id === s.fpgaId) ?? null);
  const partNumber = $derived(fpga?.partNumber ?? null);
  const ioStandards = $derived(s.fpgaId ? ioStandardsOf(s.fpgaId) : []);
  /**
   * The panel's title, true to what it does (the user's rule, 2026-12-04:
   * no generic "Board Setup" title).
   */
  const title = $derived(
    naming?.mode === "new"
      ? "New Board"
      : naming
        ? `Save ${s.name} as a New Board`
        : boardForm
          ? `Board Details: ${s.name}`
          : isNew
            ? `New Board: ${s.name}`
            : `Edit ${s.name}`,
  );
  const names = $derived(Object.keys(s.working));
  /** Connectors to copy a pin from: the board's others, not the one being edited. */
  const conns = $derived(connectors(s.working).filter((c) => c.name !== editing?.oldName));
  const users = $derived(pinUsers(s.working));
  const changed = $derived(isNew || hasChanges(s, before));
  /** What keeps the board from being saved, in its details (name, FPGA, programming). */
  const detailsProblem = $derived(boardFormProblem(boardFormOf(s)));
  /** The file's problems still there: a resource's go once it's changed or deleted. */
  const openProblems = $derived(
    fileProblems.filter(
      (p) =>
        p.resource === null ||
        !(p.resource in before.working) ||
        (p.resource in s.working && jsonEqual(s.working[p.resource], before.working[p.resource])),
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

  /** The resource whose row was clicked, highlighted to keep its data in view. */
  let selected = $state<string | null>(null);

  const typeLabel = (t: unknown) =>
    FORM_TYPES.find((x) => x.type === t)?.label ?? (t === "led_matrix" ? "LED matrix" : String(t));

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

  function applyEdit() {
    if (!editing || problem) return;
    put(s, editing.oldName, editing.form.name, resourceOf(editing.form, editing.before));
    editing = null;
  }

  const boardProblem = $derived(boardForm ? boardFormProblem(boardForm) : null);
  function startBoardForm() {
    error = null;
    boardForm = boardFormOf($state.snapshot(s) as SetupState);
    if (boardForm.variants.length === 0) boardForm.variants.push(newVariantForm());
  }
  function applyBoardDetails() {
    if (!boardForm || boardProblem) return;
    applyBoardForm(s, $state.snapshot(boardForm) as BoardForm);
    boardForm = null;
  }

  /** The FPGA's package pins (Logix Engine's get_fpga_pins); null until loaded, or when they can't be. */
  let fpgaPins = $state<FpgaPin[] | null>(null);
  const pinNames = $derived(new Set((fpgaPins ?? []).map((p) => p.pin)));
  $effect(() => {
    const id = s.fpgaId;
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

  async function save() {
    busy = true;
    error = null;
    try {
      await onSave($state.snapshot(s) as SetupState, isNew);
    } catch (e) {
      error = String((e as { message?: string }).message ?? e);
    } finally {
      busy = false;
    }
  }

  const namingProblem = $derived.by(() => {
    if (!naming) return null;
    const id = naming.id.trim();
    if (!id) return "Give the new board an ID.";
    if (!BOARD_ID.test(id)) return "The ID may have only lowercase letters, digits and -.";
    if (takenIds.includes(id)) return `There's already a board with the ID ${id}.`;
    if (!naming.name.trim()) return "Give the new board a name.";
    return null;
  });

  /** New Board's Next, or Save as New Board's Save. */
  async function finishNaming() {
    if (!naming || namingProblem) return;
    const id = naming.id.trim();
    const name = naming.name.trim();
    busy = true;
    error = null;
    try {
      if (naming.mode === "new") {
        const loaded = await onLoad(naming.from || null, id, name);
        s = copy(loaded);
        before = copy(loaded);
        isNew = true;
        naming = null;
        // An empty board needs its FPGA and programming first.
        if (detailsProblem) startBoardForm();
      } else {
        await onSave({ ...($state.snapshot(s) as SetupState), boardId: id, name }, true);
      }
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
    else if (boardForm) boardForm = null;
    else if (naming && naming.mode === "saveAs") naming = null;
    else onClose();
  }
</script>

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
          A resource of the board <strong>{s.name}</strong>{#if partNumber}, whose FPGA is
            <strong>{partNumber}</strong>{/if}.
        </p>
      {:else if naming?.mode === "new"}
        <h2>{title}</h2>
        <p class="lead">
          A customized board, saved in this project as a file of its own. It can start as a copy of another board,
          which you then change; updates to that board don't change it.
        </p>
      {:else if naming}
        <h2>{title}</h2>
        <p class="lead">
          A copy of <strong>{s.name}</strong> as it is now, saved in this project as a board of its own. The project
          switches to it.
        </p>
      {:else if boardForm}
        <h2>{title}</h2>
        <p class="lead">The board's name, its FPGA and how Logix IDE programs it.</p>
      {:else}
        <h2>{title}</h2>
        <dl class="facts">
          <dt>FPGA</dt>
          <dd>{partNumber ?? (s.fpgaId || "Not chosen")}</dd>
          <dt>Programming</dt>
          <dd>{s.variants.length ? s.variants.map(variantText).join("; ") : "Not given"}</dd>
          <dt>Defined</dt>
          <dd>
            A customized board, stored in this project at <code>{fileName}</code>. Updates to the supported boards
            don't change it.
          </dd>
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
        <span class="spacer"></span>
        <button onclick={() => (editing = null)}>Cancel</button>
        <button class="primary" disabled={!!problem} onclick={applyEdit}>OK</button>
      </footer>
    {:else if naming}
      <div class="body form">
        <p class="muted">
          Give {naming.mode === "new" ? "the new board" : "the copy"} an ID and a name of its own. Its file is
          <code>boards/{naming.id.trim() || "<id>"}.json</code>.
        </p>
        <label class="row"
          ><span>Board ID</span><input
            bind:value={naming.id}
            spellcheck="false"
            autocomplete="off"
            use:focusOnMount
            title="Lowercase letters, digits and -"
          /></label
        >
        <label class="row"><span>Name</span><input bind:value={naming.name} /></label>
        {#if naming.mode === "new"}
          <label class="row"
            ><span>Start from</span><select bind:value={naming.from}>
              <option value="">An empty board</option>
              {#each startFrom as b (b.id)}<option value={b.id}>{b.label}</option>{/each}
            </select></label
          >
          <p class="note">
            {naming.from
              ? "Its FPGA, programming and resources are copied once into the new board's file, for you to change."
              : "You give its FPGA, how to program it and its resources."}
          </p>
        {/if}
        {#if namingProblem}<p class="problem" role="status">{namingProblem}</p>{/if}
        {#if error}<p class="problem" role="alert">{error}</p>{/if}
      </div>
      <footer>
        <span class="spacer"></span>
        <button onclick={() => (naming?.mode === "new" ? onClose() : (naming = null))} disabled={busy}>Cancel</button>
        <button class="primary" disabled={!!namingProblem || busy} onclick={finishNaming}
          >{naming.mode === "new" ? "Next" : "Save"}</button
        >
      </footer>
    {:else if boardForm}
      <div class="body form">
        <label class="row"><span>Name</span><input bind:value={boardForm.name} use:focusOnMount /></label>
        <label class="row"
          ><span>FPGA</span><select bind:value={boardForm.fpgaId}>
            <option value="">Choose an FPGA…</option>
            {#each families as fam (fam.id)}
              <optgroup label={fam.label}>
                {#each fam.fpgas as x (x.id)}<option value={x.id}>{x.label}</option>{/each}
              </optgroup>
            {/each}
            {#if boardForm.fpgaId && !families.some((fam) => fam.fpgas.some((x) => x.id === boardForm?.fpgaId))}
              <option value={boardForm.fpgaId}>{boardForm.fpgaId}</option>
            {/if}
          </select></label
        >
        <p class="note">
          How to program the board: one entry for each connection and memory it can be programmed by, which Upload
          offers.
        </p>
        {#each boardForm.variants as v, i (i)}
          <div class="variant" role="group" aria-label={`Programming ${i + 1}`}>
            <div class="variant-head">
              <span>Programming {i + 1}</span>
              <span class="spacer"></span>
              <button
                class="small"
                disabled={boardForm.variants.length === 1}
                onclick={() => boardForm?.variants.splice(i, 1)}>Remove</button
              >
            </div>
            <label class="row"
              ><span>Connection</span><select bind:value={v.connection}>
                {#each CONNECTIONS as c (c.value)}<option value={c.value}>{c.label}</option>{/each}
              </select></label
            >
            <label class="row"
              ><span>Memory</span><select bind:value={v.memory}>
                {#each MEMORIES as m (m.value)}<option value={m.value}>{m.label}</option>{/each}
              </select></label
            >
            <label class="row"
              ><span>Programmer</span><select bind:value={v.programmer}>
                {#each PROGRAMMERS as pr (pr)}<option value={pr}>{pr}</option>{/each}
              </select></label
            >
            <label class="row"
              ><span>Arguments</span><input
                bind:value={v.args}
                spellcheck="false"
                autocomplete="off"
                placeholder={"--vid ${VID} --pid ${PID} ${BITSTREAM}"}
                title={`The programmer's arguments; they may use ${ARGS_PLACEHOLDERS.join(", ")}`}
              /></label
            >
            <label class="row"
              ><span>USB vendor ID</span><input
                bind:value={v.vid}
                spellcheck="false"
                autocomplete="off"
                placeholder="0403"
                title="4 hex digits"
              /></label
            >
            <label class="row"
              ><span>USB product ID</span><input
                bind:value={v.pid}
                spellcheck="false"
                autocomplete="off"
                placeholder="6010"
                title="4 hex digits"
              /></label
            >
            <label class="row"
              ><span>Product name (optional)</span><input
                bind:value={v.productRegex}
                spellcheck="false"
                autocomplete="off"
                title="A regular expression the USB device's product name must match"
              /></label
            >
            <label class="row"
              ><span>Serial number (optional)</span><input
                bind:value={v.serialRegex}
                spellcheck="false"
                autocomplete="off"
                title="A regular expression the USB device's serial number must match"
              /></label
            >
            <label class="row check"
              ><span>Tested</span><input type="checkbox" bind:checked={v.tested} title="Tried on a real board" /></label
            >
            <label class="row"><span>Notes</span><input bind:value={v.userNotes} /></label>
          </div>
        {/each}
        <div class="row">
          <span></span>
          <span>
            <button class="small" onclick={() => boardForm?.variants.push(newVariantForm())}
              >Add a Way to Program It</button
            >
          </span>
        </div>
        {#if boardProblem}<p class="problem" role="status">{boardProblem}</p>{/if}
      </div>
      <footer>
        <span class="spacer"></span>
        <button onclick={() => (boardForm = null)}>Cancel</button>
        <button class="primary" disabled={!!boardProblem} onclick={applyBoardDetails}>OK</button>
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
              ><th>Resource</th><th>Type</th><th>Pins</th><th class="actions"></th></tr
            ></thead
          >
          <tbody>
            {#each names as name (name)}
              {@const r = s.working[name]}
              {@const fileOnly = FILE_ONLY_TYPES.includes(String(r.type))}
              {@const rowProblems = problemsOf(name)}
              {@const where = whereText(r, conns)}
              {@const editable = !fileOnly}
              <!-- Click selects the row; double-click edits it, as Edit does (the buttons are the keyboard's way). -->
              <!-- svelte-ignore a11y_click_events_have_key_events -->
              <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
              <tr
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
                <td class="actions">
                  <!-- Two icon slots of one width, so the buttons line up from row to row. -->
                  <div class="slots">
                    <button
                      class="icon"
                      disabled={fileOnly}
                      aria-label={`Edit ${name}`}
                      title={fileOnly ? `${typeLabel(r.type)} resources are edited in ${fileName}` : `Edit ${name}`}
                      onclick={() => startEdit(name)}><Icon name="edit" size={16} /></button
                    >
                    <!-- Gone with its settings, so it asks first (the user's request, 2026-12-04). -->
                    <button
                      class="icon"
                      aria-label={`Delete ${name}`}
                      title={`Delete ${name} and its settings`}
                      onclick={() => (deleting = name)}><Icon name="delete" size={16} /></button
                    >
                  </div>
                </td>
              </tr>
              {#if rowProblems.length}
                <tr class="row-problems">
                  <td colspan="4">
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
        <button disabled={busy} onclick={startBoardForm}>Board Details…</button>
        <button
          disabled={busy || !!detailsProblem}
          title={detailsProblem ?? "A copy of this board, saved under another ID and name"}
          onclick={() => {
            error = null;
            naming = { mode: "saveAs", id: "", name: "", from: "" };
          }}>Save as New Board…</button
        >
        <span class="spacer"></span>
        <button onclick={onClose} disabled={busy}>Cancel</button>
        <button
          class="primary"
          disabled={!changed || busy || !!detailsProblem}
          title={detailsProblem ?? undefined}
          onclick={save}>Save</button
        >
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
  /* What the board is: its FPGA, how it's programmed and where it's stored. */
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
  /* One way to program the board, in Board Details. */
  .variant {
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 4px 10px;
    margin: 8px 0;
  }
  .variant-head {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 4px 0;
    font-weight: 600;
  }
  .variant-head .spacer {
    flex: 1;
  }
  .form .row.check {
    grid-template-columns: 150px auto;
    justify-content: start;
  }
</style>
