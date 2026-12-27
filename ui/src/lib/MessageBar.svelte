<!--
  The Serial Monitor's message bar (Line buffer): one line to type and send
  with Enter. A control character is a character like any other (the user's
  decision, 2026-12-21): a Ctrl key puts it in the line, where it shows as
  it does in the output, a small box, and goes to the board with the line.
  A plain text field can't show one, so this is a one-line CodeMirror
  editor, which also moves over, selects and deletes a box as one character.
-->
<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { Compartment, EditorSelection, EditorState, Prec } from "@codemirror/state";
  import {
    Decoration,
    drawSelection,
    dropCursor,
    EditorView,
    keymap,
    MatchDecorator,
    placeholder,
    ViewPlugin,
    WidgetType,
    type DecorationSet,
    type ViewUpdate,
  } from "@codemirror/view";
  import { history, historyKeymap, standardKeymap } from "@codemirror/commands";
  import { controlByte, controlPart, splitPaste } from "./serial";

  interface Props {
    /** The line, control characters included. */
    value: string;
    disabled: boolean;
    /** Enter. */
    onSend: () => void;
    /** Up and Down: the line to show instead, or null for none. */
    onHistory: (up: boolean) => string | null;
    /** Pasted text with line breaks: its complete lines. What follows the
     * last break stays in the bar. */
    onLines: (lines: string[]) => void;
    /** For the Hex view's bytes, typed as hex digits: Ctrl keys aren't
     * characters of the line, and pasted line breaks are spaces. */
    hex?: boolean;
    /** The line can't be sent as it is. */
    invalid?: boolean;
  }
  let { value = $bindable(), disabled, onSend, onHistory, onLines, hex = false, invalid = false }: Props = $props();

  let host: HTMLDivElement;
  let view: EditorView | undefined;
  const editable = new Compartment();

  class ControlBox extends WidgetType {
    c: string;
    constructor(c: string) {
      super();
      this.c = c;
    }
    eq(other: ControlBox) {
      return other.c === this.c;
    }
    toDOM() {
      const part = controlPart(this.c);
      const box = document.createElement("span");
      box.className = "control";
      box.textContent = part.text;
      box.title = part.title ?? "";
      box.setAttribute("aria-label", part.title ?? part.text);
      return box;
    }
    ignoreEvent() {
      return false;
    }
  }
  // Every one, the tab and line feed included, which the output acts on.
  const boxes = new MatchDecorator({
    regexp: /[\x00-\x1f\x7f-\x9f]/g,
    decoration: (m) => Decoration.replace({ widget: new ControlBox(m[0]) }),
  });
  const showBoxes = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = boxes.createDeco(view);
      }
      update(update: ViewUpdate) {
        this.decorations = boxes.updateDeco(update, this.decorations);
      }
    },
    { decorations: (p) => p.decorations },
  );

  /** Shows `line` with the cursor at `at`. */
  function set(line: string, at = line.length) {
    view?.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: line },
      selection: EditorSelection.cursor(at),
      scrollIntoView: true,
    });
  }
  function insert(text: string) {
    view?.dispatch(view.state.replaceSelection(text), { scrollIntoView: true, userEvent: "input.type" });
  }

  function onKey(e: KeyboardEvent, view: EditorView): boolean {
    if (e.isComposing) return false;
    const c = hex ? null : controlByte(e, !view.state.selection.main.empty, navigator.platform);
    if (c) {
      insert(c);
    } else if (e.key === "Enter") {
      onSend();
    } else if ((e.key === "ArrowUp" || e.key === "ArrowDown") && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey) {
      const line = onHistory(e.key === "ArrowUp");
      if (line !== null) set(line);
    } else {
      return false;
    }
    e.preventDefault();
    return true;
  }
  function onPaste(e: ClipboardEvent, view: EditorView): boolean {
    const text = e.clipboardData?.getData("text/plain") ?? "";
    if (view.state.readOnly || !/[\r\n]/.test(text)) return false;
    e.preventDefault();
    if (hex) {
      insert(text.replace(/\s+/g, " "));
      return true;
    }
    const { from, to } = view.state.selection.main;
    // Only the pasted breaks end a line: a line feed typed in the bar is
    // part of its line.
    const { lines, rest } = splitPaste(text);
    lines[0] = value.slice(0, from) + lines[0];
    set(rest + value.slice(to), rest.length);
    onLines(lines);
    return true;
  }

  onMount(() => {
    view = new EditorView({
      parent: host,
      state: EditorState.create({
        doc: untrack(() => value),
        extensions: [
          // Line feeds and carriage returns are characters of the one line:
          // the separator is a noncharacter, which no text has.
          EditorState.lineSeparator.of("\uffff"),
          EditorState.transactionFilter.of((tr) => (tr.newDoc.lines > 1 ? [] : tr)),
          Prec.highest(EditorView.domEventHandlers({ keydown: onKey, paste: onPaste })),
          history(),
          keymap.of([...historyKeymap, ...standardKeymap]),
          drawSelection(),
          dropCursor(),
          showBoxes,
          placeholder(
            untrack(() => hex)
              ? "Type bytes in hex, such as 41 0D FF, then Enter to send them to the board"
              : "Type a message, then Enter to send it to the board",
          ),
          EditorView.contentAttributes.of({
            "aria-label": untrack(() => hex) ? "Bytes to send, in hex" : "Message to send",
            "aria-multiline": "false",
            autocapitalize: "off",
          }),
          // Windows' clipboard text ends at byte 0: copied as it's shown.
          EditorView.clipboardOutputFilter.of((text) => text.replace(/\0/g, "^@")),
          editable.of([]),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) value = u.state.doc.toString();
          }),
          EditorView.theme({
            "&.cm-focused": { outline: "none" },
            ".cm-scroller": { fontFamily: "ui-monospace, Menlo, Consolas, monospace", scrollbarWidth: "none" },
            ".cm-scroller::-webkit-scrollbar": { display: "none" },
            ".cm-content": { padding: "3px 0" },
            ".cm-line": { padding: "0 6px" },
            ".cm-placeholder": { color: "var(--muted)" },
            "&.cm-editor .cm-cursor": { borderLeftColor: "var(--fg)" },
            "&.cm-editor.cm-editor > .cm-scroller > .cm-selectionLayer .cm-selectionBackground": {
              backgroundColor: "var(--selection-bg)",
            },
          }),
        ],
      }),
    });
    return () => view?.destroy();
  });
  // The line sent, or changed by the Serial Monitor.
  $effect(() => {
    if (view && value !== view.state.doc.toString()) set(value);
  });
  $effect(() => {
    view?.dispatch({
      effects: editable.reconfigure(disabled ? [EditorView.editable.of(false), EditorState.readOnly.of(true)] : []),
    });
  });

  export function focus() {
    view?.contentDOM.focus({ preventScroll: true });
  }
</script>

<div class="message" class:disabled class:invalid bind:this={host}></div>

<style>
  .message {
    flex: 1;
    min-width: 160px;
    border: 1px solid var(--border);
    border-radius: 4px;
    background: var(--bg);
    color: var(--fg);
  }
  .message:focus-within {
    outline: 2px solid var(--accent, Highlight);
    outline-offset: -1px;
  }
  .message.invalid,
  .message.invalid:focus-within {
    border-color: var(--error-mark);
    outline-color: var(--error-mark);
  }
  .message.disabled {
    opacity: 0.6;
  }
</style>
