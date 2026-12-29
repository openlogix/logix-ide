<!--
  Find: the bottom pane's third tab, there while a search is open, and the
  app's one search of the project's code (Edit > Find, Replace,
  Find in Files and Replace in Files).
  It looks in this file (the one shown in the editor; ⌘F / Ctrl+F) or in the
  project (⇧⌘F / Ctrl+Shift+F), as a switch says. Finds a
  text or a regular expression in the files as they are now, saved or not, and
  replaces it, with the arrow at the left open: one place, a file's, or all of
  them. The matches follow the
  files as they change (find.ts), and the editor marks them.

  In this file, typing goes to the first match from the cursor on. A click on
  a match shows it in its file. Enter and Shift+Enter in the Find field go to
  the next and the previous one and stay in the field.

  The Wizards file is searched but never changed: its code is changed on the
  Code Wizards page, by Logix Engine.
-->
<script lang="ts" module>
  /** A file's text before and after a replacement, for Undo. */
  export interface Replaced {
    file: string;
    before: string;
    after: string;
  }
  /** Where to find: the file shown in the editor, or all the project's. */
  export type Scope = "file" | "project";
</script>

<script lang="ts">
  import { tick, untrack } from "svelte";
  import Icon from "./Icon.svelte";
  import {
    countText,
    escapeRegex,
    findInFiles,
    lineParts,
    patternOf,
    replacementFor,
    type FileMatches,
    type Match,
    type Query,
  } from "./find";

  let {
    files,
    shownFile,
    scope = $bindable(),
    fixedFile,
    active,
    selection,
    onFound,
    onShow,
    onReplace,
    onUndo,
    onStatus,
    onClose,
  }: {
    files: { name: string; text: string }[];
    /** The file shown in the editor. */
    shownFile: string;
    scope: Scope;
    /** The file that is searched but never changed (the Wizards file). */
    fixedFile: string;
    /** Whether the tab is in view: it searches only then. */
    active: boolean;
    /** Where the shown file's selection starts, and its length. */
    selection: () => { line: number; column: number; length: number } | null;
    /** The matches as they change, to mark them in the editor. */
    onFound: (found: FileMatches[], searching: boolean) => void;
    /** Shows a match in its file, and moves to the editor with `focus`. */
    onShow: (match: Match, focus: boolean) => void;
    /** Replaces each match with its text, and gives the files' texts for Undo. */
    onReplace: (found: FileMatches[], text: (match: Match) => string) => Replaced[];
    onUndo: (replaced: Replaced[]) => void;
    /** What was done, for the status bar. */
    onStatus: (text: string) => void;
    onClose: () => void;
  } = $props();

  /** The most matches listed: a letter in a large project has thousands. */
  const LISTED = 1000;

  let root = $state<HTMLElement>();
  let field = $state<HTMLInputElement>();
  let list = $state<HTMLElement>();
  let text = $state("");
  let replacement = $state("");
  let matchCase = $state(false);
  let wholeWord = $state(false);
  let regex = $state(false);
  /** Finds and replaces, with the arrow open; else it only finds, and shows
   *  nothing about replacing (the user's request, 2026-12-25). */
  let replacing = $state(false);
  let replaceField = $state<HTMLInputElement>();
  let current = $state<Match | null>(null);
  /** The replacements Undo can take back, the newest last, each with the files
   *  it changed. Only ever replaced whole, and their texts can be long. */
  let done = $state.raw<Replaced[][]>([]);

  const query = $derived<Query>({ text, matchCase, wholeWord, regex });
  const searched = $derived(
    scope === "file" ? files.filter((f) => f.name === shownFile) : files,
  );
  const found = $derived(active ? findInFiles(searched, query) : []);
  const all = $derived(found.flatMap((f) => f.matches));
  const changeable = $derived(found.filter((f) => f.file !== fixedFile));
  /** The files as listed: the first matches of a very long list. */
  const listed = $derived.by(() => {
    let left = LISTED;
    return found
      .map((f) => {
        const matches = f.matches.slice(0, left);
        left -= matches.length;
        return { file: f.file, count: f.matches.length, matches, all: f };
      })
      .filter((f) => f.matches.length);
  });
  const count = $derived.by(() => {
    if (!text || !active) return "";
    if (!patternOf(query)) return "Not a valid regular expression";
    if (scope === "project" || !all.length) return countText(found);
    const at = all.findIndex((m) => same(current, m));
    return at < 0 ? `${all.length} found` : `${at + 1} of ${all.length}`;
  });
  $effect(() => onFound(found, active && text !== ""));

  /** Which of `done` Undo takes back next, or -1: the newest one, as long as
   *  its files are as it left them. Those the editor's own undo has already
   *  taken back are passed over. */
  const toUndo = $derived.by(() => {
    const now = new Map(files.map((f) => [f.name, f.text]));
    for (let i = done.length - 1; i >= 0; i--) {
      if (done[i].every((r) => now.get(r.file) === r.after)) return i;
      if (!done[i].every((r) => now.get(r.file) === r.before)) return -1;
    }
    return -1;
  });

  const same = (a: Match | null, b: Match) =>
    a !== null && a.file === b.file && a.line === b.line && a.column === b.column;

  /** Opens the search, for a text selected in the editor if there is one, and
   *  its Replace row open or closed (null: as it is). */
  export async function open(selected: string | null, replace: boolean | null) {
    // Not for the match it has just shown, nor from its own fields.
    const own = root?.contains(document.activeElement) || (current && isSelected(current));
    if (selected && !own) {
      text = regex ? escapeRegex(selected) : selected;
      searchChanged();
    }
    if (replace !== null) replacing = replace;
    await tick();
    // With something to find already, what replaces it comes next.
    const next = replace && text ? replaceField : field;
    next?.focus();
    next?.select();
  }

  /** Closed: the text to find stays for the next time, but not what would
   *  replace it. */
  export function closed() {
    replacement = "";
    replacing = false;
    current = null;
  }

  /** Empties the fields (Clear). */
  export function clear() {
    text = "";
    replacement = "";
    searchChanged();
    field?.focus();
  }

  function searchChanged() {
    current = null;
    if (list) list.scrollTop = 0;
    // As in any editor's search. In the project it would jump from file to
    // file with each letter, and the Wizards file has no text to show.
    if (scope !== "file" || shownFile === fixedFile || !text) return;
    const next = all[fromCursor()] ?? all[0];
    if (next) show(next, false);
  }

  /** Whether a match is what's selected in the editor. */
  function isSelected(m: Match): boolean {
    const at = selection();
    return (
      m.file === shownFile &&
      at !== null &&
      at.line === m.line &&
      at.column === m.column &&
      at.length === m.length
    );
  }

  /** The first match from the selection's start on, in this file; past the
   *  last one, how many there are. */
  function fromCursor(): number {
    const at = selection();
    if (!at) return 0;
    const i = all.findIndex((m) => m.line > at.line || (m.line === at.line && m.column >= at.column));
    return i < 0 ? all.length : i;
  }

  // Another project, or a file that's gone: nothing to undo there.
  $effect(() => {
    const names = new Set(files.map((f) => f.name));
    untrack(() => {
      const left = done.filter((d) => d.every((r) => names.has(r.file)));
      if (left.length < done.length) done = left;
    });
  });

  function show(match: Match, focus: boolean) {
    current = match;
    onShow(match, focus);
    if (!focus)
      tick().then(() => list?.querySelector(".row.current")?.scrollIntoView({ block: "nearest" }));
  }

  /** Goes to the next match, or the previous one, around at the ends. */
  export function step(by: 1 | -1) {
    if (!all.length) return;
    let at = all.findIndex((m) => same(current, m));
    let next = at < 0 ? (by > 0 ? 0 : -1) : at + by;
    // In this file, from the cursor if it has moved since.
    if (scope === "file" && shownFile !== fixedFile && (at < 0 || !isSelected(all[at]))) {
      at = fromCursor();
      next = by < 0 ? at - 1 : all[at] && isSelected(all[at]) ? at + 1 : at;
    }
    show(all[(next + all.length) % all.length], false);
  }

  function replace(what: FileMatches[]) {
    const n = what.reduce((sum, f) => sum + f.matches.length, 0);
    if (!n) return;
    // The query as it is now: the matches were found with it.
    const [q, text] = [query, replacement];
    // What was undone before this can't come back. Taken before the files
    // change, which toUndo follows.
    const earlier = done.slice(0, toUndo + 1);
    done = [...earlier, onReplace(what, (m) => replacementFor(m, q, text))];
    current = null;
    const where = what.length === 1 ? what[0].file : `${what.length} files`;
    const message = `Replaced ${n} match${n === 1 ? "" : "es"} in ${where}.`;
    onStatus(message);
    return message;
  }

  /**
   * Replaces the match selected in the editor and goes to the one after it.
   * With none selected it only goes to the next one, so what is replaced has
   * always been seen. It stops at the last one: going around would find a
   * text again in what replaced it, such as clk in my_clk.
   */
  function replaceNext() {
    const m = current;
    if (!m || m.file === fixedFile || !isSelected(m) || !all.some((a) => same(m, a))) {
      const at = scope === "file" ? fromCursor() : Math.max(0, all.findIndex((a) => same(m, a)));
      const next = [...all.slice(at), ...all.slice(0, at)].find((a) => a.file !== fixedFile);
      if (next) show(next, false);
      return;
    }
    const end = m.column + replacementFor(m, query, replacement).length;
    const message = replace([{ file: m.file, matches: [m] }]);
    const order = (file: string) => files.findIndex((f) => f.name === file);
    const next = all.find(
      (a) =>
        a.file !== fixedFile &&
        (a.file === m.file
          ? a.line > m.line || (a.line === m.line && a.column >= end)
          : order(a.file) > order(m.file)),
    );
    if (next) show(next, false);
    else onStatus(`${message} That was the last one.`);
  }

  /** A double-click replaces, while replacing: with nothing, it deletes. */
  function replaceOnDoubleClick(e: MouseEvent, what: FileMatches) {
    // Not two quick clicks on Replace buttons.
    if ((e.target as Element).closest(".one")) return;
    if (replacing && what.file !== fixedFile) replace([what]);
  }

  async function toggleReplace() {
    replacing = !replacing;
    await tick();
    (replacing ? replaceField : field)?.focus();
  }

  function setScope(to: Scope) {
    scope = to;
    if (list) list.scrollTop = 0;
    field?.focus();
  }

  /** Takes back one replacement, in all its files; the one before it is next. */
  function undo() {
    const undone = done[toUndo];
    done = done.slice(0, toUndo);
    onUndo(undone);
    const where = undone.length === 1 ? undone[0].file : `${undone.length} files`;
    onStatus(`Undid the replacement in ${where}.`);
  }

  function onKey(e: KeyboardEvent) {
    // Not the Enter that ends a word typed with an input method.
    if (e.isComposing) return;
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    }
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="search" bind:this={root} onkeydown={onKey}>
  <div class="form">
    <button
      class="toggle"
      aria-label="Toggle Replace"
      aria-expanded={replacing}
      title={replacing ? "Only find" : "Find and replace"}
      onclick={toggleReplace}
      ><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"
        ><path d="M4 2.5 8 6 4 9.5" fill="none" stroke="currentColor" stroke-width="1.5" /></svg
      ></button
    >
    <div class="field">
      <input
        bind:this={field}
        bind:value={text}
        oninput={searchChanged}
        onkeydown={(e) => {
          if (e.key === "Enter" && !e.isComposing) {
            e.preventDefault();
            step(e.shiftKey ? -1 : 1);
          }
        }}
        placeholder="Find"
        aria-label="Text to find"
        spellcheck="false"
        autocomplete="off"
        autocapitalize="off"
        {...{ autocorrect: "off" }}
      />
      <button
        aria-pressed={matchCase}
        aria-label="Match case"
        title="Match case"
        onclick={() => {
          matchCase = !matchCase;
          searchChanged();
        }}>Aa</button
      >
      <button
        aria-pressed={wholeWord}
        aria-label="Whole word"
        title="Whole word: clk isn't found in clk_out"
        onclick={() => {
          wholeWord = !wholeWord;
          searchChanged();
        }}><u>ab</u></button
      >
      <button
        aria-pressed={regex}
        aria-label="Regular expression"
        title="Regular expression: c.k finds clk; in Replace with, $1 is the first group"
        onclick={() => {
          regex = !regex;
          searchChanged();
        }}>.*</button
      >
    </div>
    <div class="steps">
      <button
        aria-label="Find Previous"
        title="Find the previous match"
        disabled={!all.length}
        onclick={() => step(-1)}><Icon name="up" size={16} /></button
      >
      <button
        aria-label="Find Next"
        title="Find the next match"
        disabled={!all.length}
        onclick={() => step(1)}><Icon name="down" size={16} /></button
      >
    </div>
    <div class="scope" role="group" aria-label="Where to find">
      <button
        aria-pressed={scope === "file"}
        title="Find in the file shown in the editor"
        onclick={() => setScope("file")}>This file</button
      >
      <button
        aria-pressed={scope === "project"}
        title="Find in all the project's files"
        onclick={() => setScope("project")}>Project</button
      >
    </div>
    <span class="count" role="status">{count}</span>
    {#if replacing}
      <div class="replace">
        <div class="field">
          <input
            bind:this={replaceField}
            bind:value={replacement}
            placeholder="Replace with"
            aria-label="Replace with"
            spellcheck="false"
            autocomplete="off"
            autocapitalize="off"
            {...{ autocorrect: "off" }}
          />
        </div>
        <button
          class="action"
          disabled={!changeable.length}
          title="Replace the match selected in the editor and go to the next one"
          onclick={replaceNext}>Replace Next</button
        >
        <button
          class="action"
          disabled={!changeable.length}
          title={scope === "file"
            ? "Replace every match in this file"
            : "Replace every match in the project"}
          onclick={() => replace(changeable)}>Replace All</button
        >
        <button
          class="action"
          disabled={toUndo < 0}
          title="Undo the last replacement, in every file; again for the one before it"
          onclick={undo}>Undo</button
        >
      </div>
    {/if}
  </div>
  <div class="results" bind:this={list} role="region" aria-label="Matches">
    {#each listed as f (f.file)}
      <!-- Its button does the same, for the keyboard. -->
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div
        class="file"
        title={replacing && f.file !== fixedFile ? "Double-click to replace every match in it" : undefined}
        ondblclick={(e) => replaceOnDoubleClick(e, f.all)}
      >
        <span>{f.file}</span>
        <small
          >{f.count}{f.file === fixedFile
            ? " · made by Code Wizards, so never replaced here"
            : ""}</small
        >
        {#if replacing && f.file !== fixedFile && scope === "project"}
          <button class="one" title="Replace every match in {f.file}" onclick={() => replace([f.all])}>Replace in file</button>
        {/if}
      </div>
      {#each f.matches as m (`${m.line}:${m.column}`)}
        {@const parts = lineParts(m)}
        <div class="row" class:current={same(current, m)}>
          <button
            class="match"
            title="Go to {m.file} line {m.line}{replacing && m.file !== fixedFile
              ? '; double-click to replace'
              : ''}"
            onclick={() => show(m, true)}
            ondblclick={(e) => replaceOnDoubleClick(e, { file: m.file, matches: [m] })}
            ><span class="line">{m.line}</span><span class="text"
              >{parts.before}{#if replacing && replacement && m.file !== fixedFile}<del>{parts.found}</del><ins
                  >{replacementFor(m, query, replacement)}</ins
                >{:else}<mark>{parts.found}</mark>{/if}{parts.after}</span
            ></button
          >
          {#if replacing && m.file !== fixedFile}
            <button
              class="one"
              title="Replace this match only"
              onclick={() => replace([{ file: m.file, matches: [m] }])}
              >Replace</button
            >
          {/if}
        </div>
      {/each}
    {/each}
    {#if all.length > LISTED}
      <p>The first {LISTED} matches{replacing ? `. Replace All replaces all ${all.length}.` : ` of ${all.length}.`}</p>
    {/if}
  </div>
</div>

<style>
  .search {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    background: var(--console-bg);
    color: var(--console-fg);
    font-size: 12px;
  }
  .form {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 8px;
    padding: 6px 12px;
    border-bottom: 1px solid var(--border);
  }
  .toggle {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 26px;
    margin: 0 -4px 0 -6px;
    padding: 0;
    border: none;
    border-radius: 4px;
    background: none;
    color: var(--muted);
    cursor: pointer;
  }
  .toggle:hover {
    background: var(--tabs-bg);
    color: var(--fg);
  }
  .toggle[aria-expanded="true"] svg {
    transform: rotate(90deg);
  }
  /* A row of its own, its field as wide as the Find field above it. */
  .replace {
    flex-basis: 100%;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 8px;
    margin-left: 18px;
  }
  .field {
    box-sizing: border-box;
    display: flex;
    align-items: center;
    height: 26px;
    padding-right: 2px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--bg);
  }
  .replace .field input {
    width: 256px;
  }
  .field:focus-within {
    border-color: var(--accent);
    box-shadow: 0 0 0 1px var(--accent);
  }
  .field input {
    box-sizing: border-box;
    width: 190px;
    height: 22px;
    margin: 0;
    padding: 0 4px 0 8px;
    border: none;
    outline: none;
    background: none;
    color: var(--fg);
    font: inherit;
  }
  .field button {
    height: 20px;
    padding: 0 5px;
    border: none;
    border-radius: 4px;
    background: none;
    color: var(--muted);
    font: inherit;
    cursor: pointer;
  }
  .field button:hover {
    background: var(--tabs-bg);
  }
  .field button[aria-pressed="true"] {
    background: var(--accent);
    color: #ffffff;
  }
  .steps {
    display: flex;
    margin: 0 -2px;
  }
  .steps button {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 26px;
    padding: 0;
    border: none;
    border-radius: 4px;
    background: none;
    color: var(--fg);
    cursor: pointer;
  }
  .steps button:hover:enabled {
    background: var(--tabs-bg);
  }
  .steps button:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .scope {
    display: flex;
    box-sizing: border-box;
    height: 26px;
    border: 1px solid var(--border);
    border-radius: 6px;
    overflow: hidden;
    background: var(--bg);
  }
  .scope button {
    padding: 0 9px;
    border: none;
    background: none;
    color: var(--fg);
    font: inherit;
    cursor: pointer;
  }
  .scope button:hover {
    background: var(--tabs-bg);
  }
  .scope button[aria-pressed="true"] {
    background: var(--accent);
    color: #ffffff;
  }
  .action {
    height: 26px;
    padding: 0 10px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--bg);
    color: var(--fg);
    font: inherit;
    cursor: pointer;
  }
  .action:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .count {
    margin-left: auto;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .results {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 4px 0 8px;
  }
  .file {
    user-select: none;
    -webkit-user-select: none;
    display: flex;
    align-items: baseline;
    gap: 8px;
    padding: 3px 12px;
    font-weight: 600;
  }
  .file small {
    font-size: inherit;
    font-weight: 400;
    color: var(--muted);
  }
  .row {
    position: relative;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 12px 0 20px;
  }
  .row:hover,
  .row.current {
    background: color-mix(in srgb, var(--accent) 16%, transparent);
  }
  /* As wide as its text, so Replace is right after it (the user's request,
     2026-12-25)… */
  .match {
    flex: 0 1 auto;
    min-width: 0;
    display: flex;
    gap: 12px;
    padding: 1px 0;
    border: none;
    background: none;
    color: inherit;
    font-family: ui-monospace, Menlo, Consolas, monospace;
    font-size: 12px;
    text-align: left;
    white-space: pre;
    cursor: pointer;
  }
  /* …but a click anywhere in the row goes to the match. */
  .match::after {
    content: "";
    position: absolute;
    inset: 0;
  }
  .line {
    flex: none;
    min-width: 32px;
    text-align: right;
    color: var(--muted);
  }
  .text {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  mark {
    border-radius: 2px;
    background: #ffe08a;
    color: #1f2328;
  }
  del {
    color: var(--ansi-1);
  }
  ins {
    color: var(--ansi-2);
    text-decoration: none;
  }
  /* Replace, beside the match or the file the mouse or the keyboard is on. */
  .one {
    position: relative;
    z-index: 1;
    flex: none;
    padding: 0 6px;
    border: none;
    border-radius: 4px;
    background: none;
    color: var(--accent);
    font: inherit;
    font-weight: 400;
    cursor: pointer;
    opacity: 0;
  }
  .one:hover {
    text-decoration: underline;
  }
  .row:hover .one,
  .row:focus-within .one,
  .file:hover .one,
  .file:focus-within .one {
    opacity: 1;
  }
  p {
    margin: 6px 12px;
    color: var(--muted);
  }
</style>
