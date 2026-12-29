// The box over a name in the editor: its declaration, as the code has it,
// and its comment (Settings > Show info when hovering). They come from Logix
// Engine's find_definition, for every name the project declares, in
// unfinished code too. (It was Verible's language server, which has nothing
// for parameters, ports and modules: the user's report, 2026-12-29.)
import { highlightingFor, syntaxTree } from "@codemirror/language";
import type { EditorState, Extension } from "@codemirror/state";
import { closeHoverTooltips, hoverTooltip } from "@codemirror/view";
import { highlightTree } from "@lezer/highlight";
import type { Definition } from "./backend";
import { verilogLanguage } from "./verilogMode";

/** A name in the code: its line from 1, its column from 0. */
export interface NameInCode {
  name: string;
  line: number;
  column: number;
  lineText: string;
}

/** Finds the declaration of a name in one of the files given; null shows no box. */
export type HoverIn = (
  files: { name: string; text: string }[],
  file: string,
  at: NameInCode,
) => Promise<Definition | null>;

/** The name at a position, or right before it: none in a comment or a text,
 *  or for a word of the language. */
export function nameAt(state: EditorState, pos: number, tree = syntaxTree(state)): NameInCode | null {
  const line = state.doc.lineAt(pos);
  const at = pos - line.from;
  for (const m of line.text.matchAll(/[A-Za-z_][\w$]*/g)) {
    if (m.index > at || at > m.index + m[0].length) continue;
    const kind = tree.resolveInner(line.from + m.index, 1).name;
    if (/keyword|comment|string|number|meta/.test(kind)) return null;
    return { name: m[0], line: line.number, column: m.index, lineText: line.text };
  }
  return null;
}

/** `lookup` gives a name's declaration; null shows nothing. The name in the
 *  box is a link: `go` shows its declaration in the code (the user's request,
 *  2026-12-29), unless the mouse is on that line already. */
export function declarationHover(
  lookup: (at: NameInCode) => Promise<Definition | null>,
  go: (to: Definition) => void,
  isHere: (at: NameInCode, to: Definition) => boolean,
): Extension {
  return hoverTooltip(
    async (view, pos) => {
      const at = nameAt(view.state, pos);
      const found = at && (await lookup(at).catch(() => null));
      if (!found?.declaration) return null;
      const from = view.state.doc.line(at!.line).from + at!.column;
      return {
        pos: from,
        end: from + at!.name.length,
        above: true,
        create: (view) => {
          const follow = () => {
            // The cursor goes to the hovered name first, so Go Back returns
            // there, not to where the cursor was left.
            view.dispatch({ selection: { anchor: from }, effects: closeHoverTooltips });
            go(found);
          };
          const style: Style = (tags) => highlightingFor(view.state, tags);
          return { dom: declarationBox(style, found, at!.name, isHere(at!, found) ? null : follow) };
        },
      };
    },
    { hideOn: (tr) => tr.docChanged },
  );
}

/** A comment's first sentence, on one line: the box is kept short (the
 *  user's request, 2026-12-29), and the code has the rest. */
export function firstSentence(comment: string): string {
  // Up to an empty line or a list.
  const start = comment.trim().split(/\n\s*(?=\n|[-*] )/)[0].replace(/\s+/g, " ");
  // Not at "e.g. its": another sentence starts after it.
  return /^.*?[.!?](?= [^a-z]|$)/.exec(start)?.[0] ?? start;
}

/** The class of a piece of code by its kind, as the code's colors have it. */
type Style = (tags: Parameters<typeof highlightingFor>[1]) => string | null;

/** What the box holds (codeHover.ts shows it over read-only code too). */
export function declarationBox(
  style: Style,
  found: Definition,
  name: string,
  follow: (() => void) | null,
): HTMLElement {
  const dom = document.createElement("div");
  dom.className = "declaration-hover";
  const pre = code(style, found.declaration!);
  if (follow) linkName(pre, name, follow);
  dom.append(pre);
  if (found.comment) {
    const p = document.createElement("p");
    p.textContent = firstSentence(found.comment);
    dom.append(p);
  }
  return dom;
}

/** Makes the name in the declaration a link. */
function linkName(pre: HTMLElement, name: string, follow: () => void) {
  const walk = document.createTreeWalker(pre, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const text = walk.currentNode as Text;
    const m = [...text.data.matchAll(/[A-Za-z_][\w$]*/g)].find((m) => m[0] === name);
    if (!m) continue;
    const link = document.createElement("button");
    link.textContent = name;
    link.title = "Go to Definition";
    link.onclick = follow;
    const rest = text.splitText(m.index);
    rest.data = rest.data.slice(name.length);
    rest.before(link);
    return;
  }
}

/** Verilog in the editor's colors. */
function code(style: Style, text: string): HTMLElement {
  const pre = document.createElement("pre");
  let done = 0;
  highlightTree(verilogLanguage.parser.parse(text), { style }, (from, to, classes) => {
    pre.append(text.slice(done, from));
    const span = document.createElement("span");
    span.className = classes;
    span.textContent = text.slice(from, to);
    pre.append(span);
    done = to;
  });
  pre.append(text.slice(done));
  return pre;
}
