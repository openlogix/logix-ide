<!--
  Find in Project: the bottom pane's third tab, there while a search is open
  (Edit > Find in Project…, ⇧⌘F / Ctrl+Shift+F, or the toolbar's magnifier).
  Finds a text in all the project's files as they are now, saved or not, and
  replaces it: one place, a file's, or all of them. The matches follow the
  files as they change (projectSearch.ts).

  A click on a match shows it in its file. Enter and Shift+Enter in the Find
  field go to the next and the previous one and stay in the field.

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
</script>

<script lang="ts">
  import { tick, untrack } from "svelte";
  import { countText, findInFiles, lineParts, type FileMatches, type Match } from "./projectSearch";

  let {
    files,
    fixedFile,
    active,
    onShow,
    onReplace,
    onUndo,
    onClose,
  }: {
    files: { name: string; text: string }[];
    /** The file that is searched but never changed (the Wizards file). */
    fixedFile: string;
    /** Whether the tab is in view: it searches only then. */
    active: boolean;
    /** Shows a match in its file, and moves to the editor with `focus`. */
    onShow: (match: Match, focus: boolean) => void;
    /** Replaces the matches with a text, and gives the files' texts for Undo. */
    onReplace: (found: FileMatches[], text: string) => Replaced[];
    onUndo: (replaced: Replaced[]) => void;
    onClose: () => void;
  } = $props();

  /** The most matches listed: a letter in a large project has thousands. */
  const LISTED = 1000;

  let field = $state<HTMLInputElement>();
  let list = $state<HTMLElement>();
  let text = $state("");
  let replacement = $state("");
  let matchCase = $state(false);
  let wholeWord = $state(false);
  let current = $state<Match | null>(null);
  let last = $state<Replaced[]>([]);
  let note = $state("");

  const found = $derived(active ? findInFiles(files, { text, matchCase, wholeWord }) : []);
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
  /** Undo works until one of the files changes. */
  const canUndo = $derived(
    last.length > 0 && last.every((r) => files.find((f) => f.name === r.file)?.text === r.after),
  );

  const same = (a: Match | null, b: Match) =>
    a !== null && a.file === b.file && a.line === b.line && a.column === b.column;

  /** Opens the search, for a text selected in the editor if there is one. */
  export async function open(selected: string | null) {
    if (selected) {
      text = selected;
      searchChanged();
    }
    await tick();
    field?.focus();
    field?.select();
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
    note = "";
    if (list) list.scrollTop = 0;
  }

  // Another project, or none of these files any more: nothing to undo.
  $effect(() => {
    const names = new Set(files.map((f) => f.name));
    untrack(() => {
      if (last.some((r) => !names.has(r.file))) last = [];
    });
  });

  function show(match: Match, focus: boolean) {
    current = match;
    onShow(match, focus);
    if (!focus)
      tick().then(() => list?.querySelector(".row.current")?.scrollIntoView({ block: "nearest" }));
  }

  function step(by: number) {
    if (!all.length) return;
    const at = all.findIndex((m) => same(current, m));
    const next = at < 0 ? (by > 0 ? 0 : all.length - 1) : (at + by + all.length) % all.length;
    show(all[next], false);
  }

  function replace(what: FileMatches[]) {
    const n = what.reduce((sum, f) => sum + f.matches.length, 0);
    if (!n || !replacement) return;
    last = onReplace(what, replacement);
    current = null;
    note = `Replaced ${n} in ${what.length} file${what.length === 1 ? "" : "s"}.`;
  }

  function undo() {
    onUndo(last);
    last = [];
    note = "Undone.";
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
<div class="search" onkeydown={onKey}>
  <div class="form">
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
        aria-label="Find in the project"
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
    </div>
    <div class="field">
      <input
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
      disabled={!replacement || !changeable.length}
      title="Replace every match in the project"
      onclick={() => replace(changeable)}>Replace All</button
    >
    <button
      class="action"
      disabled={!canUndo}
      title="Undo the last replacement, in every file"
      onclick={undo}>Undo</button
    >
    <span class="count" role="status"
      >{[note, text && active ? countText(found) : ""].filter(Boolean).join(" ")}</span
    >
  </div>
  <div class="results" bind:this={list} role="region" aria-label="Matches">
    {#each listed as f (f.file)}
      <div class="file">
        <span>{f.file}</span>
        <small
          >{f.count}{f.file === fixedFile
            ? " · made by Code Wizards, so never replaced here"
            : ""}</small
        >
        {#if replacement && f.file !== fixedFile}
          <button class="one" onclick={() => replace([f.all])}>Replace in file</button>
        {/if}
      </div>
      {#each f.matches as m (`${m.line}:${m.column}`)}
        {@const parts = lineParts(m)}
        <div class="row" class:current={same(current, m)}>
          <button class="match" title="Go to {m.file} line {m.line}" onclick={() => show(m, true)}
            ><span class="line">{m.line}</span><span class="text"
              >{parts.before}{#if replacement && m.file !== fixedFile}<del>{parts.found}</del><ins
                  >{replacement}</ins
                >{:else}<mark>{parts.found}</mark>{/if}{parts.after}</span
            ></button
          >
          {#if replacement && m.file !== fixedFile}
            <button class="one" onclick={() => replace([{ file: m.file, matches: [m] }])}
              >Replace</button
            >
          {/if}
        </div>
      {/each}
    {/each}
    {#if all.length > LISTED}
      <p>The first {LISTED} matches. Replace All replaces all {all.length}.</p>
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
