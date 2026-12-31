<!--
  The code editor (CodeMirror 6). Holds one document per project file, so
  each tab keeps its own undo history and cursor position.
-->
<script lang="ts">
  import { onMount } from "svelte";
  import { Compartment, EditorState, MapMode, Prec, StateEffect, StateField } from "@codemirror/state";
  import {
    crosshairCursor,
    Decoration,
    drawSelection,
    dropCursor,
    EditorView,
    highlightActiveLine,
    highlightActiveLineGutter,
    highlightSpecialChars,
    keymap,
    lineNumbers,
    rectangularSelection,
    WidgetType,
    type ViewUpdate,
  } from "@codemirror/view";
  import {
    defaultKeymap,
    history,
    historyKeymap,
    indentWithTab,
    isolateHistory,
  } from "@codemirror/commands";
  import {
    bracketMatching,
    defaultHighlightStyle,
    indentOnInput,
    indentUnit,
    syntaxHighlighting,
    syntaxTree,
  } from "@codemirror/language";
  import {
    autocompletion,
    closeBrackets,
    closeBracketsKeymap,
    completionKeymap,
  } from "@codemirror/autocomplete";
  import {
    gotoLine,
    highlightSelectionMatches,
    selectNextOccurrence,
    selectSelectionMatches,
  } from "@codemirror/search";
  import { oneDark } from "@codemirror/theme-one-dark";
  import {
    lintGutter,
    lintKeymap,
    setDiagnostics as setLintDiagnostics,
    type Diagnostic as LintDiagnostic,
  } from "@codemirror/lint";
  import { verilogLanguage } from "./verilogMode";
  import type { Diagnostic } from "./backend";
  import type { FileMatches, Match } from "./find";
  import { WIZARDS_FILE, type Definition } from "./backend";
  import { pinLanguage } from "./pinFiles";
  import {
    redo as cmRedo,
    selectAll as cmSelectAll,
    toggleComment as cmToggleComment,
    undo as cmUndo,
  } from "@codemirror/commands";
  import type { LSPClient } from "@codemirror/lsp-client";
  import { fileUri, ProjectWorkspace } from "./lsp";
  import { declarationHover, nameAt, type NameInCode } from "./hover";

  let {
    onChange,
    onMove,
    onContextMenu,
    onHover,
    onGoTo,
    dark = false,
    lsp = null,
    projectDir = null,
    indentation = 2,
    lineLength = 80,
  }: {
    onChange: (file: string, text: string) => void;
    /** The cursor moved in the shown file, or its text changed: `lineOf`
     *  then gives a line's new number. For Go Back and Go Forward. */
    onMove?: (file: string, lineOf: ((line: number) => number) | null) => void;
    /** Right-click in the text, after the cursor moved there. */
    onContextMenu?: () => void;
    /** The mouse rests on a name: its declaration, to show, or null. */
    onHover?: (file: string, at: NameInCode) => Promise<Definition | null>;
    /** The name in that box was clicked. */
    onGoTo?: (to: Definition) => void;
    /** Dark colors (from the theme in Settings). */
    dark?: boolean;
    /** The language server client (live errors), once it's running. */
    lsp?: LSPClient | null;
    /** The project folder, for the files' addresses in the language server. */
    projectDir?: string | null;
    /** Spaces per level, for Tab, Enter and Shift+Tab (Project Settings). */
    indentation?: number;
    /** Where the vertical line is, in characters (Project Settings). */
    lineLength?: number;
  } = $props();

  let host: HTMLElement;
  let view: EditorView | null = null;
  const docs = new Map<string, EditorState>();
  let shown: string | null = null;

  const themeSlot = new Compartment();
  const indentSlot = new Compartment();
  const readOnlySlot = new Compartment();
  /** The language server connection of each Verilog document. */
  const lspSlot = new Compartment();

  function languageId(file: string): string {
    return /\.svh?$/i.test(file) ? "systemverilog" : "verilog";
  }

  function lspExtension(file: string) {
    if (!lsp || !isVerilog(file)) return [];
    return lsp.plugin(fileUri(projectDir, file), languageId(file));
  }

  /**
   * Gives the language server every Verilog file's current text, so each
   * one is checked while typing, shown or not.
   */
  function syncLsp() {
    const workspace = lsp?.workspace;
    if (!(workspace instanceof ProjectWorkspace)) return;
    stashShown();
    workspace.setFiles(
      [...docs]
        .filter(([name]) => isVerilog(name))
        .map(([name, state]) => ({
          uri: fileUri(projectDir, name),
          languageId: languageId(name),
          doc: state.doc,
        })),
    );
  }

  /** The project file at a language server address, if any. */
  export function fileForUri(uri: string): string | null {
    for (const name of docs.keys()) if (fileUri(projectDir, name) === uri) return name;
    return null;
  }

  function currentTheme() {
    return dark ? oneDark : [];
  }

  function currentIndent() {
    return indentUnit.of(" ".repeat(indentation));
  }

  function isVerilog(file: string): boolean {
    return /\.(s?v|s?vh)$/i.test(file);
  }

  // ---- The Find tab's matches, marked in the code ----

  let found: FileMatches[] = [];
  const markMatches = StateEffect.define<{ from: number; to: number }[]>();
  const matchMark = Decoration.mark({ class: "cm-found" });
  const selectedMark = Decoration.mark({ class: "cm-found cm-found-selected" });
  const matchMarks = StateField.define<{ from: number; to: number }[]>({
    create: () => [],
    update(ranges, tr) {
      for (const e of tr.effects) if (e.is(markMatches)) return e.value;
      if (!tr.docChanged) return ranges;
      // Until the search has run again on the changed text.
      return ranges
        .map((r) => ({ from: tr.changes.mapPos(r.from, 1), to: tr.changes.mapPos(r.to, -1) }))
        .filter((r) => r.from < r.to);
    },
    provide: (field) =>
      // The selected match is the one Replace Next replaces.
      EditorView.decorations.compute([field, "selection"], (state) => {
        const { from, to } = state.selection.main;
        return Decoration.set(
          state
            .field(field)
            .map((r) =>
              (r.from === from && r.to === to ? selectedMark : matchMark).range(r.from, r.to),
            ),
        );
      }),
  });

  function marksFor(file: string, state: EditorState) {
    const matches = found.find((f) => f.file === file)?.matches ?? [];
    return markMatches.of(matches.map((m) => matchRange(state, m)).filter((r) => r.from < r.to));
  }

  /** A search is on: only its matches are marked, not the selected text's
   *  other places, which needn't match it. */
  let searching = $state(false);

  /** Marks the Find tab's matches in the code; none for an empty list. */
  export function setMatches(matches: FileMatches[], on: boolean) {
    searching = on;
    if (!matches.length && !found.length) return;
    found = matches;
    if (view && shown !== null) view.dispatch({ effects: marksFor(shown, view.state) });
  }

  // ---- Rename: the name's uses in the shown file, with the new name ----

  interface RenameMarks {
    ranges: { from: number; to: number }[];
    /** The one the box is at. */
    at: number;
    text: string;
  }
  class NewName extends WidgetType {
    readonly text: string;
    readonly current: boolean;
    constructor(text: string, current: boolean) {
      super();
      this.text = text;
      this.current = current;
    }
    eq(other: NewName) {
      return other.text === this.text && other.current === this.current;
    }
    toDOM() {
      const span = document.createElement("span");
      span.className = this.current ? "cm-rename cm-rename-current" : "cm-rename";
      span.textContent = this.text;
      return span;
    }
  }
  const markRename = StateEffect.define<RenameMarks | null>();
  const renameMarks = StateField.define<RenameMarks | null>({
    create: () => null,
    update(marks, tr) {
      for (const e of tr.effects) if (e.is(markRename)) return e.value;
      return tr.docChanged ? null : marks;
    },
    provide: (field) =>
      EditorView.decorations.from(field, (marks) =>
        Decoration.set(
          (marks?.ranges ?? []).map((r) =>
            Decoration.replace({
              widget: new NewName(marks!.text, r.from <= marks!.at && marks!.at <= r.to),
            }).range(r.from, r.to),
          ),
        ),
      ),
  });

  /** Shows a rename's new name at its places in the shown file; null when done. */
  export function setRename(places: Match[] | null, text = "") {
    if (!view) return;
    const { state } = view;
    if (!places && !state.field(renameMarks, false)) return;
    const ranges = (places ?? []).map((m) => matchRange(state, m));
    const marks = places ? { ranges, at: state.selection.main.head, text } : null;
    view.dispatch({ effects: markRename.of(marks) });
  }

  /** The name at the cursor of the shown file and where it starts (the line
   *  from 1, the column from 0), or null: not on a name, but on a keyword,
   *  in a comment or a text. */
  export function nameAtCursor(): NameInCode | null {
    return view && nameAt(view.state, view.state.selection.main.head);
  }

  /** The cursor's line (from 1) and column (from 0). */
  export function cursorPlace(): { line: number; column: number } | null {
    if (!view) return null;
    const { state } = view;
    const { head } = state.selection.main;
    const line = state.doc.lineAt(head);
    return { line: line.number, column: head - line.from };
  }

  /** Scrolls to the cursor, if it's out of view. */
  export function showCursor() {
    view?.dispatch({ scrollIntoView: true });
  }

  /** The place in the window of a line and column of the shown file, or null
   *  when it's scrolled out of view. */
  export function placeInWindow(
    line: number,
    column: number,
  ): { left: number; top: number; bottom: number } | null {
    if (!view || line > view.state.doc.lines) return null;
    const { from, to } = view.state.doc.line(line);
    const at = view.coordsAtPos(Math.min(from + column, to), 1);
    const area = view.scrollDOM.getBoundingClientRect();
    if (!at || at.bottom < area.top || at.top > area.bottom) return null;
    return { left: Math.max(at.left, area.left), top: at.top, bottom: at.bottom };
  }

  // CodeMirror's basicSetup without its fold gutter: the Verilog mode has
  // no folding, so that column was always empty, space right of the line
  // numbers (the user's report, 2026-11-20).
  const setup = [
    lineNumbers(),
    highlightActiveLineGutter(),
    highlightSpecialChars(),
    // WebKit undoes a text field's typing, such as Find's, and then asks the
    // editor to undo too, which changed the code unseen.
    Prec.highest(
      EditorView.domEventHandlers({
        beforeinput(e, view) {
          if (!/^history(Undo|Redo)$/.test(e.inputType) || view.hasFocus) return false;
          e.preventDefault();
          return true;
        },
      }),
    ),
    history(),
    drawSelection(),
    dropCursor(),
    EditorState.allowMultipleSelections.of(true),
    indentOnInput(),
    syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
    bracketMatching(),
    closeBrackets(),
    autocompletion(),
    rectangularSelection(),
    crosshairCursor(),
    highlightActiveLine(),
    highlightSelectionMatches(),
    matchMarks,
    renameMarks,
    declarationHover(
      async (at) => (shown && onHover && isVerilog(shown) ? onHover(shown, at) : null),
      (to) => onGoTo?.(to),
      (at, to) => to.file === shown && to.line === at.line,
    ),
    keymap.of([
      ...closeBracketsKeymap,
      // Alt with the arrows is Go Back and Go Forward on Windows and Linux.
      ...defaultKeymap.map((b) =>
        /^Alt-Arrow(Left|Right)$/.test(b.key ?? "") ? { ...b, key: undefined } : b,
      ),
      // CodeMirror's search keys without its search bar: the Find tab has
      // ⌘F, F3 and ⌘G (App.svelte), so there's one search (the user's
      // decision, 2026-12-25).
      { key: "Mod-Shift-l", run: selectSelectionMatches },
      { key: "Mod-Alt-g", run: gotoLine },
      { key: "Mod-d", run: selectNextOccurrence, preventDefault: true },
      ...historyKeymap,
      ...completionKeymap,
      ...lintKeymap,
    ]),
  ];

  function makeState(file: string, text: string): EditorState {
    return EditorState.create({
      doc: text,
      extensions: [
        setup,
        lintGutter(),
        isVerilog(file) ? verilogLanguage : (pinLanguage(file) ?? []),
        indentSlot.of(currentIndent()),
        // The Wizards file is changed on its Wizards page, through Logix
        // Engine, and its tab never shows its text: read only.
        readOnlySlot.of(EditorState.readOnly.of(file === WIZARDS_FILE)),
        // Tab indents the line (or the selected lines) and Shift+Tab
        // un-indents, as in most code editors (the user's choice,
        // 2026-11-18). Escape, then Tab, still leaves the editor.
        keymap.of([indentWithTab]),
        themeSlot.of(currentTheme()),
        lspSlot.of(lspExtension(file)),
        EditorView.theme({
          "&": { height: "100%" },
          // No focus outline around the editor: CodeMirror's dotted one
          // showed as a line under the file tabs, and the caret already
          // shows where the keys go (the user's request, 2026-11-17).
          "&.cm-focused": { outline: "none" },
          // The line length of Auto Format, in Verilog files (the user's
          // request, 2026-12-24): after the text's left padding and that
          // many characters, behind the text. A `ch` is one character of
          // the fixed-width font.
          ...(isVerilog(file)
            ? {
                ".cm-content": {
                  backgroundImage: "linear-gradient(var(--ruler), var(--ruler))",
                  backgroundSize: "1px 100%",
                  backgroundRepeat: "no-repeat",
                  backgroundPosition: "calc(var(--line-length) * 1ch + 6px) 0",
                },
              }
            : {}),
          ".cm-scroller": {
            fontFamily: "ui-monospace, Menlo, Consolas, monospace",
            // Settings > Editor font size (see app.css).
            fontSize: "var(--editor-font-size, 13px)",
          },
          // Selected text as elsewhere (app.css), over the themes' own.
          "&.cm-editor.cm-editor > .cm-scroller > .cm-selectionLayer .cm-selectionBackground": {
            backgroundColor: "var(--selection-bg)",
          },
          // The problem markers' column, narrower than CodeMirror's 1.4em.
          ".cm-gutter-lint": { width: "1em" },
          ".cm-gutter-lint .cm-gutterElement": { padding: "0 1px" },
          ".cm-lint-marker": { width: "0.85em", height: "0.85em" },
        }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) onChange(file, update.state.doc.toString());
          if (update.docChanged || update.selectionSet)
            onMove?.(file, update.docChanged ? lineAfter(update) : null);
        }),
      ],
    });
  }

  /** Where an edit moved each line. A line in replaced text keeps its
   *  number, such as when Auto Format replaces the whole text. */
  function lineAfter({ startState, state, changes }: ViewUpdate) {
    return (line: number) => {
      const { from } = startState.doc.line(Math.min(line, startState.doc.lines));
      const pos = changes.mapPos(from, 1, MapMode.TrackDel);
      return pos === null ? line : state.doc.lineAt(pos).number;
    };
  }

  /** Keeps the shown document's latest state (edits, cursor, history). */
  function stashShown() {
    if (view && shown !== null && docs.has(shown)) docs.set(shown, view.state);
  }

  /** Replaces all documents (e.g. when opening a project) and shows one. */
  export function reset(
    files: { name: string; text: string }[],
    showFile: string,
  ) {
    docs.clear();
    shown = null;
    for (const f of files) docs.set(f.name, makeState(f.name, f.text));
    show(showFile);
    syncLsp();
  }

  /** Shows a file's document. */
  export function show(file: string) {
    if (!view) return;
    setRename(null);
    stashShown();
    const state = docs.get(file);
    if (!state) return;
    view.setState(state);
    // The document may have been created under the other color scheme, or
    // another indentation.
    view.dispatch({
      effects: [
        themeSlot.reconfigure(currentTheme()),
        indentSlot.reconfigure(currentIndent()),
        marksFor(file, view.state),
      ],
    });
    shown = file;
    // The file shown before may have edits the server hasn't seen yet.
    syncLsp();
  }

  export function add(file: string, text: string) {
    docs.set(file, makeState(file, text));
    syncLsp();
  }

  /** Renames a document. Its undo history is reset (the language may change). */
  export function rename(oldName: string, newName: string) {
    stashShown();
    const state = docs.get(oldName);
    if (!state) return;
    docs.delete(oldName);
    docs.set(newName, makeState(newName, state.doc.toString()));
    if (shown === oldName) {
      shown = null;
      show(newName);
    }
    syncLsp();
  }

  export function remove(file: string) {
    docs.delete(file);
    if (shown === file) shown = null;
    syncLsp();
  }

  /** Converts build diagnostics (1-based lines) to editor positions. */
  function toLint(state: EditorState, diags: Diagnostic[]): LintDiagnostic[] {
    const doc = state.doc;
    return diags
      .filter((d) => d.line !== null)
      .map((d) => {
        const line = doc.line(Math.min(Math.max(d.line!, 1), doc.lines));
        const from = d.column
          ? Math.min(line.from + d.column - 1, line.to)
          : line.from;
        return {
          from,
          to: Math.max(from, line.to),
          severity: d.severity,
          message: d.message,
        };
      });
  }

  /**
   * Shows build errors and warnings. `byFile` maps file names to their
   * diagnostics; files not in it are cleared.
   */
  export function setDiagnostics(byFile: Map<string, Diagnostic[]>) {
    stashShown();
    for (const [name, state] of docs) {
      const diags = toLint(state, byFile.get(name) ?? []);
      if (view && name === shown) {
        // In place: this also runs while typing (live checks), and
        // replacing the view's state would reset the editor.
        view.dispatch(setLintDiagnostics(view.state, diags));
        docs.set(name, view.state);
      } else {
        docs.set(name, state.update(setLintDiagnostics(state, diags)).state);
      }
    }
  }

  /**
   * Replaces a file's whole text as one edit (so Undo restores the old
   * text), keeping the cursor on the same line number where possible.
   */
  export function replaceText(file: string, text: string) {
    stashShown();
    const state = docs.get(file);
    if (!state || state.doc.toString() === text) return;
    const cursorLine = state.doc.lineAt(state.selection.main.head).number;
    const spec = (s: EditorState) => {
      const newLines = text.split("\n").length;
      const line = Math.min(cursorLine, newLines);
      // Position of the start of `line` in the new text.
      let pos = 0;
      for (let i = 1; i < line; i++) pos = text.indexOf("\n", pos) + 1;
      return {
        changes: { from: 0, to: s.doc.length, insert: text },
        selection: { anchor: pos },
        // Its own step for Undo, however soon another follows.
        annotations: isolateHistory.of("full"),
      };
    };
    if (view && shown === file) {
      view.dispatch({ ...spec(view.state), scrollIntoView: true });
    } else {
      docs.set(file, state.update(spec(state)).state);
      syncLsp();
    }
  }

  /** Shows a file and puts the cursor in a 1-based line, at its start or at
   *  a column (from 0). */
  export function reveal(file: string, line: number, column = 0) {
    show(file);
    if (!view) return;
    const doc = view.state.doc;
    const { from, to } = doc.line(Math.min(Math.max(line, 1), doc.lines));
    const pos = Math.min(from + column, to);
    view.dispatch({
      selection: { anchor: pos },
      effects: EditorView.scrollIntoView(pos, { y: "center" }),
    });
    view.focus();
  }

  /** A Find match's place in a document, kept inside it. */
  function matchRange(state: EditorState, m: Match): { from: number; to: number } {
    const line = state.doc.line(Math.min(m.line, state.doc.lines));
    const from = Math.min(line.from + m.column, line.to);
    return { from, to: Math.min(from + m.length, line.to) };
  }

  /** Shows a Find match, selected, and moves there with `focus`. */
  export function revealMatch(m: Match, focus: boolean) {
    if (shown !== m.file) show(m.file);
    if (!view) return;
    const { from, to } = matchRange(view.state, m);
    view.dispatch({
      selection: { anchor: from, head: to },
      effects: EditorView.scrollIntoView(from, { y: "center" }),
    });
    if (focus) view.focus();
  }

  /**
   * Replaces a file's Find matches, each with its own text, as one edit that
   * Undo takes back by itself. Gives the file's text before and after, or
   * null if it has no such file.
   */
  export function replaceMatches(
    file: string,
    matches: Match[],
    insert: (m: Match) => string,
  ): { before: string; after: string } | null {
    stashShown();
    const state = docs.get(file);
    if (!state) return null;
    const spec = {
      changes: matches.map((m) => ({ ...matchRange(state, m), insert: insert(m) })),
      annotations: isolateHistory.of("full"),
    };
    if (view && shown === file) {
      view.dispatch(spec);
      stashShown();
    } else {
      docs.set(file, state.update(spec).state);
      syncLsp();
    }
    return { before: state.doc.toString(), after: docs.get(file)!.doc.toString() };
  }

  /** The text selected in the shown file, if it's within one line. */
  export function selectedText(): string | null {
    if (!view) return null;
    const { from, to } = view.state.selection.main;
    const text = view.state.sliceDoc(from, to);
    return text.trim() && !text.includes("\n") ? text : null;
  }

  /** Where the shown file's selection (or its cursor) starts and its length. */
  export function selectionPlace(): { line: number; column: number; length: number } | null {
    if (!view) return null;
    const { from, to } = view.state.selection.main;
    const line = view.state.doc.lineAt(from);
    return { line: line.number, column: from - line.from, length: to - from };
  }

  export function focus() {
    view?.focus();
  }

  /** The cursor's offset in the shown file, or null with none shown. */
  export function cursorOffset(): number | null {
    return view ? view.state.selection.main.head : null;
  }

  /** Whether the editor has the keyboard focus. */
  export function hasFocus(): boolean {
    return view?.hasFocus ?? false;
  }

  /** Undoes or redoes an edit of the shown file, for a page shown in the
   *  editor's place (the pin form, the Code Wizards page). False when there's
   *  none. */
  export function undoEdit(back: boolean): boolean {
    if (!view) return false;
    // CodeMirror undoes nothing in a read-only file, as the Wizards file is.
    const readOnly = view.state.readOnly;
    const setReadOnly = (on: boolean) =>
      view?.dispatch({ effects: readOnlySlot.reconfigure(EditorState.readOnly.of(on)) });
    if (readOnly) setReadOnly(false);
    const done = (back ? cmUndo : cmRedo)(view);
    if (readOnly) setReadOnly(true);
    return done;
  }

  /** Selects the whole open file. */
  export function selectAll() {
    if (!view) return;
    view.focus();
    cmSelectAll(view);
  }

  /** Comments or uncomments the selected lines (`//`). */
  export function toggleComment() {
    if (!view) return;
    view.focus();
    cmToggleComment(view);
  }

  function contextMenu(e: MouseEvent) {
    if (!view || !onContextMenu) return;
    e.preventDefault();
    // As in other editors: the menu acts where you clicked, unless that's
    // inside the selection (e.g. to cut or comment it).
    const pos = view.posAtCoords({ x: e.clientX, y: e.clientY });
    const inSelection = view.state.selection.ranges.some(
      (r) => !r.empty && pos !== null && pos >= r.from && pos <= r.to,
    );
    if (pos !== null && !inSelection) view.dispatch({ selection: { anchor: pos } });
    view.focus();
    onContextMenu();
  }

  // Connect the documents to the language server when it starts, or when
  // the project folder (part of the files' addresses) changes.
  $effect(() => {
    void lsp;
    void projectDir;
    stashShown();
    for (const [name, state] of docs) {
      const effects = lspSlot.reconfigure(lspExtension(name));
      // The shown one in place: a new state for the view (setState) moved
      // the text when it was scrolled down.
      if (view && name === shown) {
        view.dispatch({ effects });
        docs.set(name, view.state);
      } else docs.set(name, state.update({ effects }).state);
    }
    syncLsp();
  });

  // Follow theme changes (other documents get it when shown).
  $effect(() => {
    const theme = currentTheme();
    view?.dispatch({ effects: themeSlot.reconfigure(theme) });
  });

  // And the project's indentation, the same way.
  $effect(() => {
    const indent = currentIndent();
    view?.dispatch({ effects: indentSlot.reconfigure(indent) });
  });

  onMount(() => {
    view = new EditorView({ parent: host });
    // WebKit scrolls to the old cursor when the editor gets the focus, also
    // with preventScroll, so a click after scrolling landed elsewhere (the
    // user's report, 2026-12-31).
    const { contentDOM, scrollDOM } = view;
    const focus = contentDOM.focus.bind(contentDOM);
    contentDOM.focus = (options) => {
      const { scrollTop, scrollLeft } = scrollDOM;
      focus(options);
      if (options?.preventScroll) {
        scrollDOM.scrollTop = scrollTop;
        scrollDOM.scrollLeft = scrollLeft;
      }
    };
    return () => {
      view?.destroy();
      view = null;
    };
  });
</script>

<!-- The editor inside has its own roles; this only catches right-clicks. -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="host"
  class:searching
  bind:this={host}
  oncontextmenu={contextMenu}
  style:--line-length={lineLength}
  style:--ruler={dark ? "#ffffff1f" : "#0000001f"}
></div>

<style>
  .host {
    height: 100%;
  }
</style>
