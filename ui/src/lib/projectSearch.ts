// Find in Project: finds a text in the project's files, line by line, for the
// bottom pane's Find in Project tab (ProjectSearch.svelte). A match is kept as
// its line and column, not as an offset in the file, so a file's line endings
// don't matter: the editor's text has its own.

/** What to look for. */
export interface Query {
  text: string;
  /** Capital and small letters differ. */
  matchCase: boolean;
  /** Only whole names: `clk` isn't found in `clk_out`. */
  wholeWord: boolean;
}

/** A place where the text was found. */
export interface Match {
  file: string;
  /** The line, from 1. */
  line: number;
  /** The first character's place in the line, from 0. */
  column: number;
  length: number;
  /** The whole line. */
  text: string;
}

/** A file's matches. */
export interface FileMatches {
  file: string;
  matches: Match[];
}

/** A character of a Verilog name. */
const NAME = /[A-Za-z0-9_$]/;

/**
 * Whether the text at `from` to `to` isn't part of a longer name. An end of
 * the text that is no name character, such as the `[` of `led[`, is always
 * whole.
 */
function isWhole(line: string, from: number, to: number): boolean {
  const joined = (left: number) =>
    left >= 0 && left + 1 < line.length && NAME.test(line[left]) && NAME.test(line[left + 1]);
  return !joined(from - 1) && !joined(to - 1);
}

/** The matches in each file that has any, in the files' order. */
export function findInFiles(
  files: { name: string; text: string }[],
  query: Query,
): FileMatches[] {
  if (!query.text) return [];
  const pattern = new RegExp(
    query.text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
    query.matchCase ? "g" : "gi",
  );
  const found: FileMatches[] = [];
  for (const file of files) {
    const matches: Match[] = [];
    file.text.split(/\r\n?|\n/).forEach((text, i) => {
      pattern.lastIndex = 0;
      for (let m = pattern.exec(text); m; m = pattern.exec(text)) {
        const { index } = m;
        const { length } = m[0];
        if (!query.wholeWord || isWhole(text, index, index + length)) {
          matches.push({ file: file.name, line: i + 1, column: index, length, text });
        } else {
          // A whole one may start inside this one.
          pattern.lastIndex = index + 1;
        }
      }
    });
    if (matches.length) found.push({ file: file.name, matches });
  }
  return found;
}

/** How much of a long line shows before its match. */
const BEFORE = 60;

/** A match's line for the list: before, the match, and after, without its indentation. */
export function lineParts(m: Match): { before: string; found: string; after: string } {
  const indent = m.text.length - m.text.trimStart().length;
  let start = Math.min(indent, m.column);
  // A match far to the right would be out of the pane.
  const cut = m.column - start > BEFORE;
  if (cut) start = m.column - BEFORE;
  return {
    before: (cut ? "…" : "") + m.text.slice(start, m.column),
    found: m.text.slice(m.column, m.column + m.length),
    after: m.text.slice(m.column + m.length, m.column + m.length + 300),
  };
}

/** "3 found in 2 files". */
export function countText(found: FileMatches[]): string {
  const n = found.reduce((sum, f) => sum + f.matches.length, 0);
  if (n === 0) return "Not found";
  return `${n} found in ${found.length} file${found.length === 1 ? "" : "s"}`;
}
