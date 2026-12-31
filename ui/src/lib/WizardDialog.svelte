<!--
  Project > Add Wizard Module > <group> > <Wizard>: a form from the Wizard's
  parameters (Logix Engine's get_wizards), its results and the text it
  makes (run_wizard), run again as the values change. Logix Engine only
  returns text: this dialog adds the module to the project's Wizards file,
  wizards.sv (App.svelte's addToWizardsFile, through Logix Engine's
  edit_wizards_file). On top, the module's symbol (its ports, from the code)
  on the left and the form on the right; the code across the bottom.
  With the Wizards page's Edit it starts from the values the code in a file was
  made with, and Update puts the new code in its place. The code pane
  shows the module alone, without the marks and values around it.
-->
<script lang="ts">
  import { tick } from "svelte";
  import CloseButton from "./CloseButton.svelte";
  import HelpButton from "./HelpButton.svelte";
  import {
    backend,
    toUserError,
    WIZARDS_FILE,
    type Definition,
    type WizardCode,
    type WizardInfo,
    type WizardList,
    type WizardOutput,
    type WizardParameter,
  } from "./backend";
  import { wordHighlight } from "./wordHighlight";
  import CodeSearch from "./CodeSearch.svelte";
  import ModuleSymbol from "./ModuleSymbol.svelte";
  import TimingTable from "./TimingTable.svelte";
  import ComboField from "./ComboField.svelte";
  import { textMenu } from "./textMenu";
  import { groupPrefix, splitAt } from "./wizardNames";
  import { codeHover } from "./codeHover";
  import type { HoverIn, NameInCode } from "./hover";

  let {
    wizard,
    groups = [],
    onRun,
    onAdd,
    editing = null,
    others = [],
    editedOn = true,
    onReplace,
    onHover,
    onClose,
  }: {
    wizard: WizardInfo;
    /** The Wizards' groups: the title starts with the Wizard's. */
    groups?: WizardList["groups"];
    /** Runs the Wizard; rejects with the engine's message for a refused value. */
    onRun: (parameters: Record<string, unknown>) => Promise<WizardOutput>;
    /**
     * Adds the module to the Wizards file, wizards.sv; resolves with the
     * status line to show, or null when it's done and the dialog closes.
     */
    onAdd: (text: string) => Promise<Status | null>;
    /** The Wizards page's Edit: the code it replaces, with the values it was made with. */
    editing?: WizardCode | null;
    /**
     * The Wizards file's other modules (all of them when adding): Add or
     * Update turns off one on of the same name, which the dialog warns of.
     */
    others?: { name: string; on: boolean }[];
    /** Whether the module being edited is on: Update keeps it on or off. */
    editedOn?: boolean;
    /**
     * Replaces that code; resolves with null when it's done and the dialog
     * closes, or with the status line to show: why it didn't (`error` for a
     * problem, shown in red).
     */
    onReplace?: (text: string) => Promise<Status | null>;
    /** The declaration of a name in the code, for its hover box. */
    onHover: HoverIn;
    onClose: () => void;
  } = $props();

  /**
   * Each parameter's value, as its field holds it: the code's values when
   * editing (those the Wizard still has), its defaults for the rest.
   */
  // svelte-ignore state_referenced_locally
  let values = $state<Record<string, unknown>>(
    Object.fromEntries(
      wizard.parameters.map((p) => [
        p.id,
        editing && p.id in editing.parameters ? editing.parameters[p.id] : p.default,
      ]),
    ),
  );
  /** The code was made by another version of the Wizard: its values may not fit. */
  // svelte-ignore state_referenced_locally
  const otherVersion = editing !== null && editing.version !== wizard.version;

  let output = $state<WizardOutput | null>(null);
  /**
   * Whether people chose the module name: until they type in its field,
   * it follows the name the Wizard suggests for the values (run_wizard's
   * module_name), such as clock_divider_1khz. Editing code keeps its name.
   */
  // svelte-ignore state_referenced_locally
  let nameTyped = $state(editing !== null);
  let error = $state<string | null>(null);
  /**
   * The last answer that worked: while a value is refused, its code keeps
   * the code pane's size (hidden), so the dialog's layout doesn't move.
   */
  let shown = $state<WizardOutput | null>(null);

  /** The line of the code a name's hover box led to, from 0, until the code changes. */
  let markedLine = $state<{ code: string; line: number } | null>(null);
  let lineEl = $state<HTMLElement | null>(null);
  const shownCode = $derived(output?.module_text ?? "");
  const codeParts = $derived(
    markedLine?.code === shownCode ? splitAt(shownCode, markedLine.line) : ([shownCode, null, ""] as const),
  );
  function hoverIn(code: string) {
    return {
      lookup: (at: NameInCode) => onHover([{ name: WIZARDS_FILE, text: code }], WIZARDS_FILE, at),
      go: async (to: Definition) => {
        markedLine = { code, line: to.line - 1 };
        await tick();
        lineEl?.scrollIntoView({ block: "center" });
      },
      isHere: (at: NameInCode, to: Definition) => to.line === at.line,
    };
  }
  /** The status line: what the last action did, red for a problem (cleared by the next change). */
  type Status = { text: string; error?: boolean };
  let status = $state<Status | null>(null);
  /**
   * Whether a field is in the form now (its shown_when). A hidden field
   * keeps its value, so it's back as it was when it shows again.
   */
  function isShown(p: WizardParameter): boolean {
    return Object.entries(p.shown_when ?? {}).every(([id, allowed]) =>
      allowed.includes(values[id] as string),
    );
  }

  /**
   * A number's mode, the choice whose mode_for names it (fixed, optional or
   * required: such as the FIFO's Width as a module parameter), drawn as a
   * menu in the number's row, before its value.
   */
  function modeOf(p: WizardParameter): WizardParameter | undefined {
    return wizard.parameters.find((m) => m.mode_for === p.id && isShown(m));
  }

  /**
   * The form's rows: a mode is in its number's row, and a number whose mode
   * hides it (a required parameter) keeps its row, with its menu alone.
   */
  const rows = $derived(
    wizard.parameters.filter((p) => !p.mode_for && (isShown(p) || modeOf(p) !== undefined)),
  );

  /**
   * A number's unit for the values chosen now: its unit_when's first entry
   * whose values all hold (a hidden or empty field holds for none), or its
   * unit; such as the FIFO's depth in bytes when its width is 8.
   */
  function unitOf(p: WizardParameter): string | undefined {
    const value = (id: string): unknown => {
      const q = wizard.parameters.find((q) => q.id === id);
      if (!q || !isShown(q)) return undefined;
      const v = values[id];
      if (v === "" || v === null || v === undefined) return undefined;
      return q.type === "number" ? Number(v) : v;
    };
    const hit = (p.unit_when ?? []).find((u) =>
      Object.entries(u.when).every(([id, allowed]) => {
        const v = value(id);
        return v !== undefined && allowed.some((a) => a === v);
      }),
    );
    return hit?.unit ?? p.unit;
  }

  /**
   * A shown number left empty: the form's problem, in the results' place,
   * and nothing runs (an empty number never stands for its default here).
   */
  function missingValue(): string | null {
    const p = wizard.parameters.find(
      (p) =>
        p.type === "number" &&
        isShown(p) &&
        (values[p.id] === "" || values[p.id] === null || values[p.id] === undefined),
    );
    return p ? `${p.label} needs a value.` : null;
  }

  /**
   * The values to send: numbers as numbers, an empty number and a hidden
   * field left out.
   */
  function parameters(): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const p of wizard.parameters) {
      if (!isShown(p)) continue;
      const v = values[p.id];
      if (p.type === "number") {
        if (v === "" || v === null || v === undefined) continue;
        out[p.id] = Number(v);
      } else {
        out[p.id] = v;
      }
    }
    return out;
  }

  /**
   * The Wizards page's Edit: the values the code in the file has now, as sent,
   * and whether replacing it changes something even with those values
   * (code changed by hand, or made by another version of the Wizard).
   * Update is off while neither holds, so it never does nothing.
   */
  // svelte-ignore state_referenced_locally
  const savedValues = editing ? JSON.stringify(parameters()) : "";
  // svelte-ignore state_referenced_locally
  const replaceAnyway = editing !== null && (editing.edited || otherVersion);
  const unchanged = $derived(!replaceAnyway && JSON.stringify(parameters()) === savedValues);

  // Runs the Wizard a moment after the last change, so typing a frequency
  // doesn't run it for every digit; an older answer never replaces a newer.
  let runs = 0;
  // A board or variant changed while open gives another onRun: run again.
  $effect(() => {
    const sent = parameters();
    const missing = missingValue();
    const runWizard = onRun;
    const run = ++runs;
    status = null;
    if (missing) {
      output = null;
      error = missing;
      return;
    }
    const timer = setTimeout(() => {
      runWizard(sent).then(
        (o) => {
          if (run !== runs) return;
          output = o;
          shown = o;
          error = null;
          // Changing the name runs the Wizard again, for code with that name.
          if (!nameTyped && o.module_name && values.module_name !== o.module_name) {
            values.module_name = o.module_name;
          }
        },
        (e) => {
          if (run !== runs) return;
          output = null;
          error = toUserError(e).message;
        },
      );
    }, 200);
    return () => clearTimeout(timer);
  });

  /**
   * The values the Wizard suggests instead (run_wizard's better_values, such
   * as exact frequencies near one the PLL can't make), for fields in the
   * form. Once some have shown, their rows keep their place, empty, so the
   * code doesn't move when a value needs none.
   */
  const betterValues = $derived(
    (output?.better_values ?? []).filter((s) => {
      const p = wizard.parameters.find((p) => p.id === s.parameter);
      return p !== undefined && isShown(p);
    }),
  );
  let lastBetterValues = $state<NonNullable<WizardOutput["better_values"]>>([]);
  $effect(() => {
    if (betterValues.length) lastBetterValues = betterValues;
  });
  let resultsTable = $state<HTMLElement>();
  /**
   * A suggested value goes in its field, as if typed. The focus goes to the
   * results, since its button may go away: in the field, its menu would open
   * over them.
   */
  function useBetterValue(parameter: string, value: unknown) {
    values[parameter] = value;
    resultsTable?.focus();
  }

  /**
   * A field's hover text, on its name and its box: the field's help and,
   * for a choice, the chosen option's ("label: help"), so every part of
   * the field says what it is.
   */
  function hoverText(p: WizardParameter): string | undefined {
    const c = p.choices?.find((c) => c.value === values[p.id]);
    const parts = [p.help, rangeOf(p), c?.help && `${c.label}: ${c.help}`].filter(Boolean);
    return parts.length ? parts.join("\n\n") : undefined;
  }

  /**
   * A refused value or the module's warnings, short, for the header: their
   * text is under the form, which may be scrolled out of view (the user's
   * request, 2026-12-30). A click goes to it.
   */
  const problem = $derived.by(() => {
    if (error) return { label: "Error", text: error, error: true };
    const warnings = output?.warnings ?? [];
    if (!warnings.length) return null;
    return {
      label: warnings.length === 1 ? "1 warning" : `${warnings.length} warnings`,
      text: warnings.join("\n\n"),
      error: false,
    };
  });
  let bodyEl = $state<HTMLElement>();
  function showProblem() {
    bodyEl?.querySelector(".problem")?.scrollIntoView({ block: "center" });
  }

  /** The code shown: the last that worked while a value is refused. */
  const code = $derived((output ?? shown)?.module_text ?? "");
  const ports = $derived((output ?? shown)?.ports ?? []);
  /**
   * The module's name as the form has it now, and when editing, the name
   * the code had: the title shows both when they differ, "UART Wizard:
   * uart_b (was uart_a)", so it always says what Add or Update writes, and
   * what it replaces (the user's request, 2026-12-17).
   */
  const formName = $derived(String(values.module_name ?? "").trim());
  // svelte-ignore state_referenced_locally
  const editedName = editing
    ? String(
        editing.parameters.module_name ??
          /\bmodule\s+([A-Za-z_][A-Za-z0-9_$]*)/.exec(editing.module_text)?.[1] ??
          "",
      )
    : "";
  const renamed = $derived(editing !== null && editedName !== "" && formName !== editedName);
  const group = $derived(groupPrefix(groups, wizard.group));
  const title = $derived(
    group + (formName ? `${wizard.name}: ${formName}${renamed ? ` (was ${editedName})` : ""}` : wizard.name),
  );
  /**
   * What Add or Update does beyond writing this module: a rename leaves the
   * code that uses the old name to change, and another module of the new
   * name, on, is turned off (only one module of a name is on). Update keeps
   * the module on or off as it was, so an off one turns nothing off.
   */
  const nameWarning = $derived.by(() => {
    if (!formName) return "";
    const turnsOn = editing ? editedOn && renamed : true;
    const clash = turnsOn && others.some((m) => m.on && m.name === formName);
    const action = editing ? "Update" : "Add";
    const parts: string[] = [];
    if (renamed) {
      parts.push(`${action} renames ${editedName} to ${formName}: code that uses ${editedName} needs the new name.`);
    }
    if (clash) {
      parts.push(`wizards.sv already has a module named ${formName}, on: ${action} turns it off.`);
    }
    return parts.join(" ");
  });
  const moduleName = $derived(/^\s*module\s+([A-Za-z_][A-Za-z0-9_$]*)/m.exec(code)?.[1] ?? "");

  /**
   * A number with suggestions and no arrows (the user's decision,
   * 2026-12-18): a field like the debugger's baud rate, its menu offering
   * the Wizard's usual values (the board's clocks, standard baud rates),
   * any value still typed. Its text is kept as typed ("25." while typing
   * 25.175) while it is the value's; a number goes to the Wizard as a
   * number, other text as it is (the Wizard says it isn't valid).
   */
  const typedText: Record<string, string> = {};
  function numberText(p: WizardParameter): string {
    const t = typedText[p.id];
    const v = values[p.id];
    if (t !== undefined && (t === v || (t.trim() !== "" && Number(t) === v))) return t;
    return v === null || v === undefined ? "" : String(v);
  }
  function setNumberText(p: WizardParameter, t: string) {
    typedText[p.id] = t;
    values[p.id] = t.trim() !== "" && Number.isFinite(Number(t)) ? Number(t) : t;
  }
  // The menu shows the numbers alone: the unit is next to the field
  // already, and get_wizards' labels (such as a board clock's name) read
  // as part of the value (the user's decisions, 2026-12-18).
  const suggestionChoices = (p: WizardParameter) =>
    (p.suggestions ?? []).map((s) => ({ value: String(s.value), label: "" }));

  /**
   * The arrows of a number (the Up and Down keys and the field's own
   * arrows) go to the next valid value up or down and stop at the highest
   * or lowest one, never past it (the user's rules, 2026-12-17 and
   * 2026-12-18): the next whole number, or
   * with power_of_2 (such as a FIFO's depth) the next power of 2, such as
   * 16 to 32 or 8, within min and max. A value below min goes up to the
   * lowest. Typed values are left as they are: the Wizard says when one
   * isn't valid.
   */
  const lastNumber: Record<string, number> = {};
  function nextValue(p: WizardParameter, v: number, up: boolean): number {
    let lowest: number, highest: number, n: number;
    if (p.power_of_2) {
      lowest = 2 ** Math.ceil(Math.log2(Math.max(p.min ?? 1, 1)));
      highest = 2 ** Math.floor(Math.log2(p.max ?? 2 ** 52));
      if (!Number.isFinite(v) || v < lowest) return lowest;
      n = up ? 2 ** (Math.floor(Math.log2(v)) + 1) : 2 ** (Math.ceil(Math.log2(v)) - 1);
    } else {
      lowest = p.min ?? -Infinity;
      highest = p.max ?? Infinity;
      if (!Number.isFinite(v)) return Number.isFinite(lowest) ? lowest : 0;
      if (v < lowest) return lowest;
      if (v > highest) return highest;
      n = up ? Math.floor(v) + 1 : Math.ceil(v) - 1;
    }
    return Math.min(Math.max(n, lowest), highest);
  }
  function setNext(input: HTMLInputElement, p: WizardParameter, up: boolean, from: number) {
    const n = nextValue(p, from, up);
    input.value = String(n);
    values[p.id] = n;
    lastNumber[p.id] = n;
  }
  function arrowKey(e: KeyboardEvent & { currentTarget: HTMLInputElement }, p: WizardParameter) {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    // A number without arrows (a frequency, a time): Up and Down do nothing.
    if (p.arrows === false) return;
    setNext(e.currentTarget, p, e.key === "ArrowUp", e.currentTarget.valueAsNumber);
  }
  // The field's own arrows step it by 1 and fire an input that isn't
  // typing (no inputType): its direction says which value comes next.
  function arrowSpin(e: Event & { currentTarget: HTMLInputElement }, p: WizardParameter) {
    const input = e.currentTarget;
    const before = lastNumber[p.id];
    lastNumber[p.id] = input.valueAsNumber;
    if ((e as unknown as InputEvent).inputType || !Number.isFinite(before)) return;
    if (!Number.isFinite(input.valueAsNumber) || input.valueAsNumber === before) return;
    setNext(input, p, input.valueAsNumber > before, before);
  }

  /**
   * A number's range, for its hover text: "From 1 to 128 bits.", "At least
   * 1 MHz." or "At most 8."; none without one.
   */
  function rangeOf(p: WizardParameter): string | null {
    if (p.type !== "number") return null;
    const unit = unitOf(p) ? ` ${unitOf(p)}` : "";
    if (p.min !== undefined && p.max !== undefined) return `From ${p.min} to ${p.max}${unit}.`;
    if (p.min !== undefined) return `At least ${p.min}${unit}.`;
    if (p.max !== undefined) return `At most ${p.max}${unit}.`;
    return null;
  }

  function formatValue(v: unknown): string {
    return typeof v === "number" ? String(Number(v.toFixed(6))) : String(v);
  }

  async function replace() {
    if (!output || !onReplace) return;
    status = await onReplace(output.text);
  }

  async function add() {
    if (!output?.file) return;
    status = await onAdd(output.text);
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    }
  }

  /** The timing's rows by part, such as Send and Receive: a table for each. */
  function timingParts(rows: NonNullable<WizardOutput["timing"]>) {
    const parts: { name: string; rows: typeof rows }[] = [];
    for (const r of rows) {
      const name = r.group ?? "";
      const last = parts[parts.length - 1];
      if (last?.name === name) last.rows.push(r);
      else parts.push({ name, rows: [r] });
    }
    return parts;
  }
</script>

<svelte:window onkeydown={onKey} />

<!-- A click outside the dialog does nothing: only Close, ✕ or Escape
     closes it, so a stray click doesn't lose its values (the user's
     request, 2026-12-18, as the net picker's). -->
<div class="overlay">
  <div
    class="dialog"
    use:wordHighlight={"pre"}
    role="dialog"
    aria-modal="true"
    aria-label={title}
    tabindex="-1"
  >
    <header>
      <!-- The module's name a bit apart from the Wizard's, in color (the user's requests, 2026-12-17),
           and the Wizard's after its group (the user's request, 2026-12-28). -->
      <h2>
        {#if group}<span class="title-group">{group}</span>{/if}{#if formName}{wizard.name}:<span class="title-name">{" "}{formName}</span
          >{#if renamed}<span class="title-was">{" "}(was {editedName})</span>{/if}{:else}{wizard.name}{/if}
      </h2>
      <CodeSearch />
      {#if problem}
        <button
          type="button"
          class="problem-badge"
          class:is-error={problem.error}
          title={problem.text}
          onclick={showProblem}><span aria-hidden="true">⚠</span> {problem.label}</button
        >
      {/if}
      <HelpButton screen="code-wizards" />
      <CloseButton onclick={onClose} />
    </header>
    <p class="about">{wizard.description}</p>
    {#if editing}
      <p class="about editing">
        Editing the code at line {editing.first_line}. Update puts the new code in its place.
      </p>
      {#if otherVersion}
        <p class="warning">
          This code was made by another version of the {wizard.name}: check the values before updating it.
        </p>
      {/if}
      {#if editing.edited}
        <p class="warning">This code was changed by hand. Update drops those changes.</p>
      {/if}
    {/if}
    {#if !wizard.available && wizard.reason}
      <p class="error" role="alert">{wizard.reason}</p>
    {/if}

    <div class="body" bind:this={bodyEl}>
      <div class="top">
      <div class="symbol-pane" class:faded={!output}>
        <div class="symbol-place">
          {#if ports.length}
            <ModuleSymbol name={moduleName} {ports} />
          {/if}
        </div>
      </div>
      <div class="rows">
        <div class="fields">
        {#each rows as p, i (p.id)}
          {@const mode = modeOf(p)}
          <!-- A group's name, above the first of its fields shown. -->
          {#if p.group && p.group !== rows[i - 1]?.group}
            <h3 class="field-group">{p.group}</h3>
          {/if}
          <!-- Every field's name on the left, a checkbox's too. -->
          <label for="wizard-{isShown(p) ? p.id : mode?.id}" title={hoverText(p)}>{p.label}:</label>
          <div class="control">
            {#if mode}
              <!-- The number's mode, before it; with Required param the
                   number is hidden and the row keeps its height. -->
              <select
                id="wizard-{mode.id}"
                class="mode"
                bind:value={values[mode.id]}
                title={mode.help}
                aria-label={mode.label}
              >
                {#each mode.choices ?? [] as c (c.value)}
                  <option value={c.value}>{c.label}</option>
                {/each}
              </select>
            {/if}
            {#if !isShown(p)}
              <!-- Hidden by its mode: an empty slot as wide as the number,
                   so its unit stays where it was. -->
              <span class="number number-gap" aria-hidden="true"></span>
            {:else if p.type === "boolean"}
              <label class="switch" title={hoverText(p)}>
                <input
                  id="wizard-{p.id}"
                  type="checkbox"
                  role="switch"
                  bind:checked={values[p.id] as boolean}
                />
                <span class="slider"></span>
              </label>
            {:else if p.type === "choice"}
              <select id="wizard-{p.id}" bind:value={values[p.id]} title={hoverText(p)}>
                {#each p.choices ?? [] as c (c.value)}
                  <option value={c.value}>{c.label}</option>
                {/each}
              </select>
            {:else if p.type === "number" && p.arrows === false && p.suggestions?.length}
              <span class="combo-number" title={hoverText(p)}>
                <ComboField
                  id="wizard-{p.id}"
                  label={p.label}
                  width="calc(9ch + 54px)"
                  choices={suggestionChoices(p)}
                  bind:value={() => numberText(p), (t) => setNumberText(p, t)}
                />
              </span>
            {:else if p.type === "number"}
              <input
                id="wizard-{p.id}"
                class="number"
                type="number"
                step="any"
                min={p.min}
                max={p.max}
                bind:value={values[p.id]}
                title={hoverText(p)}
                class:no-arrows={p.arrows === false}
                onfocus={(e) => (lastNumber[p.id] = e.currentTarget.valueAsNumber)}
                onkeydown={(e) => arrowKey(e, p)}
                oninput={(e) => arrowSpin(e, p)}
              />
              {#if p.suggestions?.length}
                <!-- Arrows and suggestions (such as a RAM's depth): the
                     usual values in a menu next to the field. -->
                <span class="suggest-box">
                <span class="suggest" aria-hidden="true">▾</span>
                <select
                  class="suggest-menu"
                  aria-label="{p.label}: usual values"
                  title="Usual values"
                  value=""
                  onchange={(e) => {
                    const v = Number(e.currentTarget.value);
                    e.currentTarget.value = "";
                    values[p.id] = v;
                    lastNumber[p.id] = v;
                  }}
                >
                  <option value="" disabled hidden></option>
                  {#each p.suggestions as sg (sg.value)}
                    <option value={String(sg.value)}>{sg.value}</option>
                  {/each}
                </select>
                </span>
              {/if}
            {:else}
              <input
                id="wizard-{p.id}"
                class:net={p.type === "net"}
                bind:value={values[p.id]}
                oninput={() => {
                  if (p.id === "module_name") nameTyped = true;
                }}
                spellcheck="false"
                autocomplete="off"
                title={hoverText(p)}
              />
            {/if}
            {#if unitOf(p) && (isShown(p) || mode)}<span class="muted">{unitOf(p)}</span>{/if}
          </div>
        {/each}
        </div>
      </div>
      </div>
      {#if error}
        <!-- A refused value: its reason in the results' place, so the
             layout stays as it was. -->
        <section class="part">
          <h3 class="field-group">Results</h3>
          <div class="results error-text problem" role="alert">{error}</div>
        </section>
      {:else if (output ?? shown)?.results.length}
        <!-- A small table under the form: a row per result, its label, then
             its value, every value starting at the same place, with its unit
             right after it. A result the Wizard emphasizes (such as a
             frequency other than the one asked for) stands out: its number
             and unit, not its label. -->
        <section class="part">
          <h3 class="field-group">Results</h3>
          <div class="results" role="table" aria-label="Results" tabindex="-1" bind:this={resultsTable}>
            {#each (output ?? shown)!.results as r (r.id)}
              <div class="result" role="row">
                <span class="name" role="cell">{r.label}</span>
                <span class="value" role="cell"
                  ><span class="whole" class:emphasize={r.emphasize}>{formatValue(r.value)}</span
                  >{#if r.unit}<span class="unit" class:emphasize={r.emphasize}>{r.unit}</span>{/if}</span
                >
              </div>
            {/each}
            <!-- Values that would do better, a click away (the user's
                 request, 2026-12-24). -->
            {#each betterValues.length ? betterValues : lastBetterValues as s (s.parameter + s.label)}
              <div class="result" class:kept={!betterValues.length} aria-hidden={!betterValues.length} role="row">
                <span class="name" role="cell">{s.label}</span>
                <span class="value" role="cell"
                  >{#each s.values as v, i (v)}{#if i}<span class="dot">·</span>{/if}<button
                      type="button"
                      class="suggested"
                      title="Use {formatValue(v)}{s.unit ? ` ${s.unit}` : ''}"
                      onclick={() => useBetterValue(s.parameter, v)}>{formatValue(v)}</button
                    >{/each}{#if s.unit}<span class="unit">{s.unit}</span>{/if}</span
                >
              </div>
            {/each}
          </div>
        </section>
      {/if}
      {#each output?.warnings ?? [] as w, i (i)}
        <p class="warning problem">{w}</p>
      {/each}
      <!-- The last one, faded, while a value is refused, so the code below
           stays in place. -->
      {#if (output ?? shown)?.timing?.length}
        <section class="part" class:faded={!output}>
          <h3 class="field-group">Timing</h3>
          {#each timingParts((output ?? shown)!.timing!) as part (part.name)}
            {#if part.name}<h4>{part.name}</h4>{/if}
            <TimingTable name={part.name} rows={part.rows} />
          {/each}
        </section>
      {/if}
      <!-- Empty while a value is refused, at the last code's size. -->
      <pre
        class="text"
        aria-label="Generated code"
        use:textMenu
        use:codeHover={hoverIn(shownCode)}>{#if output}{codeParts[0]}{#if codeParts[1] !== null}<span
              class="at-line"
              bind:this={lineEl}>{codeParts[1]}</span
            >{/if}{codeParts[2]}{:else if shown}<span
            class="hidden"
            aria-hidden="true">{shown.module_text}</span
          >{/if}</pre>
    </div>

    <footer>
      <!-- An action's status, else the name warning, next to the button it's about. -->
      <span
        class="status"
        class:status-error={status?.error}
        class:status-warning={!status && nameWarning !== ""}
        role="status">{status?.text ?? nameWarning}</span
      >
      <button class="secondary" onclick={onClose}>Close</button>
      {#if output?.file && !editing}
        <button
          class="primary"
          title="Add this module to the project's Wizards file, wizards.sv."
          onclick={add}>Add to wizards.sv</button
        >
      {/if}
      {#if editing}
        <button
          class="primary"
          disabled={!output || unchanged}
          title={unchanged ? "Change a value to update the code." : undefined}
          onclick={replace}>Update</button
        >
      {/if}
    </footer>
  </div>
</div>

<style>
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
  .dialog {
    display: flex;
    flex-direction: column;
    width: min(980px, 100%);
    max-height: 100%;
    background: var(--bg);
    color: var(--fg);
    border: 1px solid var(--border);
    border-radius: 8px;
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.3);
  }
  header {
    display: flex;
    align-items: center;
    padding: 14px 20px 6px;
  }
  h2 {
    margin: 0;
    font-size: 16px;
    font-weight: 600;
  }
  .about {
    margin: 0 20px;
    font-size: 13px;
    color: var(--muted);
  }
  .body {
    min-height: 0;
    overflow: auto;
  }
  /* The symbol on the left, the form on the right. */
  .top {
    display: grid;
    grid-template-columns: minmax(0, 42%) minmax(0, 1fr);
    align-items: start;
    gap: 0;
    /* Room between the description above and the results below. */
    padding: 36px 20px 12px;
  }
  /* As tall as the form, with its line, and the symbol midway along it (the
     user's requests, 2026-12-30). */
  .symbol-pane {
    align-self: stretch;
    display: grid;
    align-items: center;
    padding: 8px 16px 8px 0;
    border-right: 1px solid var(--border);
    min-height: 120px;
  }
  .symbol-place {
    display: flex;
    justify-content: center;
  }
  /* While a value is refused: the last symbol, faded. */
  .symbol-pane.faded .symbol-place {
    opacity: 0.4;
  }
  .switch {
    position: relative;
    display: inline-block;
    width: 30px;
    height: 16px;
    flex: none;
  }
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
  .rows {
    display: grid;
    grid-template-columns: max-content 1fr;
    align-items: center;
    gap: 10px 16px;
    padding: 8px 0 8px 20px;
  }
  /* A group of fields: its name, then a thin line to the form's edge. */
  .field-group {
    grid-column: 1 / -1;
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 22px 0 0; /* Apart from the group before (the user's request, 2026-12-30). */
    font-size: 12px;
    font-weight: 600;
    color: var(--muted);
  }
  .field-group::after {
    content: "";
    flex: 1;
    border-top: 1px solid var(--border);
  }
  /* The fields, in the form's two columns. */
  .fields {
    grid-column: 1 / -1;
    display: grid;
    grid-template-columns: max-content 1fr; /* Without subgrid. */
    grid-template-columns: subgrid;
    align-items: center;
    row-gap: 10px;
  }
  .fields > label {
    font-size: 13px;
  }
  .results {
    font-size: 13px;
  }
  /* Two columns: the label, and the value with its unit right after
     it, every value starting at the same place. */
  .results:not(.error-text) {
    display: grid;
    grid-template-columns: max-content max-content;
    column-gap: 0;
    row-gap: 3px;
    justify-content: start;
  }
  .result {
    display: contents;
  }
  .result .name {
    color: var(--muted);
    padding-right: 14px;
  }
  .result .value {
    white-space: nowrap;
  }
  .result .whole {
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .result .unit {
    padding-left: 4px;
  }
  .results:focus {
    outline: none;
  }
  .result.kept > span {
    visibility: hidden;
  }
  .suggested {
    padding: 0;
    border: none;
    border-radius: 3px;
    background: none;
    font: inherit;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--accent);
    cursor: pointer;
  }
  .suggested:hover {
    text-decoration: underline;
  }
  .result .dot {
    margin: 0 7px;
    color: var(--muted);
  }
  .whole.emphasize,
  .unit.emphasize {
    color: var(--warning-mark);
  }
  .control {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 30px;
    font-size: 13px;
  }
  /* A checkbox keeps the system's square: not a text field's look. */
  /* Every box the same height, whatever the browser gives each kind. */
  input:not([type="checkbox"]),
  select {
    box-sizing: border-box;
    height: 30px;
    /* Every box at least a number's width, so the values line up. */
    min-width: calc(9ch + 54px);
    margin: 0;
    padding: 0 6px;
    font: inherit;
    font-size: 13px;
    border: 1px solid var(--border);
    border-radius: 4px;
    background: var(--bg);
    color: var(--fg);
  }
  input:not([type="checkbox"]):focus,
  select:focus {
    outline: 2px solid var(--accent);
    outline-offset: -1px;
  }
  input[type="checkbox"] {
    margin: 0;
    accent-color: var(--accent);
  }
  .number {
    width: calc(9ch + 54px);
  }
  /* A number without arrows: the field alone. */
  input.no-arrows {
    appearance: textfield;
  }
  input.no-arrows::-webkit-inner-spin-button,
  input.no-arrows::-webkit-outer-spin-button {
    -webkit-appearance: none;
    margin: 0;
  }
  /* A number with suggestions: the menu's field looks like the others. */
  .combo-number :global(.combo input) {
    box-sizing: border-box;
    height: 30px;
    min-width: calc(9ch + 54px);
    margin: 0;
    padding: 0 6px;
    font: inherit;
    font-size: 13px;
  }
  .combo-number :global(.combo input:focus) {
    outline: 2px solid var(--accent);
    outline-offset: -1px;
  }
  /* The usual values' menu next to a number with arrows: a ▾ in a box,
     the system's menu over it, unseen, so a click opens it. */
  .suggest-box {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    width: 26px;
    height: 30px;
    border: 1px solid var(--border);
    border-radius: 4px;
    color: var(--muted);
    font-size: 15px;
  }
  .suggest-box:focus-within {
    outline: 2px solid var(--accent);
    outline-offset: -1px;
  }
  select.suggest-menu {
    position: absolute;
    inset: 0;
    width: 100%;
    min-width: 0;
    height: 100%;
    opacity: 0;
    cursor: pointer;
  }
  .number-gap {
    display: inline-block;
  }
  /* A number's mode: as wide as the number, in a smaller font. */
  select.mode {
    /* 9ch at the fields' 13px. */
    width: calc(9.75ch + 54px);
    min-width: 0;
    padding: 0 4px;
    font-size: 12px;
  }
  .net {
    width: 160px;
    font-family: ui-monospace, Menlo, Consolas, monospace;
  }
  .muted {
    color: var(--muted);
  }
  .about.editing {
    margin-top: 6px;
  }
  /* The results and the timing: each across the whole dialog, under its name
     and a line (the user's request, 2026-12-30). */
  .part {
    margin: 0 20px 28px;
  }
  .part .field-group {
    margin: 0 0 16px; /* The user's request, 2026-12-30: more below than before. */
  }
  /* A part of the module, such as Send, over its own timing table. */
  .part h4 {
    margin: 0 0 6px;
    font-size: 13px;
    font-weight: 600;
  }
  .part :global(.scroll + h4) {
    margin-top: 36px; /* The user's request, 2026-12-30: the tables well apart. */
  }
  .part.faded {
    opacity: 0.4;
  }
  .error,
  .warning {
    margin: 0 20px 8px;
    font-size: 13px;
    color: var(--error-mark);
  }
  .warning {
    color: var(--warning-mark);
  }
  .error-text {
    color: var(--error-mark);
    /* A Wizard's message may have line breaks. */
    white-space: pre-line;
  }
  /* The header's note of an error or warnings, which don't change its height. */
  .problem-badge {
    flex: none;
    margin: -3px 12px -3px 14px;
    padding: 2px 10px;
    font: inherit;
    font-size: 12px;
    font-weight: 600;
    white-space: nowrap;
    border: 1px solid currentColor;
    border-radius: 11px;
    background: none;
    color: var(--warning-mark);
    cursor: pointer;
  }
  .problem-badge.is-error {
    color: var(--error-mark);
  }
  .hidden {
    visibility: hidden;
  }
  .text:focus {
    outline: none;
  }
  .text {
    margin: 0 20px;
    min-height: 8em;
    /* Its full height: the dialog's body is the one thing that scrolls. */
    overflow-x: auto;
    padding: 20px 16px 20px 20px;
    font-family: ui-monospace, Menlo, Consolas, monospace;
    font-size: 12px;
    border: 1px solid var(--border);
    border-radius: 4px;
    user-select: text;
  }
  footer {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 10px;
    padding: 40px 20px 18px;
  }
  /* The module's name, and its old one, in the accent color (the user's
     requests, 2026-12-17). */
  .title-name {
    margin-left: 0.35em;
    color: var(--accent);
  }
  .title-group {
    white-space: pre;
    font-weight: normal;
    color: var(--muted);
  }
  .title-was {
    color: var(--accent);
    font-weight: normal;
  }
  .status-warning {
    color: var(--warning-mark);
  }
  .status {
    flex: 1;
    font-size: 13px;
    color: var(--muted);
  }
  .status-error {
    color: var(--error-mark);
  }
  /* Arduino-style buttons: outlined secondary, teal primary. */
  button.secondary,
  button.primary {
    min-width: 84px;
    padding: 6px 16px;
    font: inherit;
    font-size: 13px;
    font-weight: 600;
    letter-spacing: 0.02em;
    border-radius: 4px;
    cursor: pointer;
  }
  button.secondary {
    border: 1px solid var(--accent);
    background: transparent;
    color: var(--accent);
  }
  button.primary {
    border: 1px solid var(--accent);
    background: var(--accent);
    color: #ffffff;
  }
  button:disabled {
    opacity: 0.6;
    cursor: default;
  }
</style>
