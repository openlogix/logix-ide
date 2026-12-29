// Go Back and Go Forward (Edit menu, the arrows at the tab bar's right end):
// the places in the code worked at, as in a web browser. Plain functions,
// tested; App.svelte records the places and goes to them.

/** A cursor's place: its file, line (from 1) and column (from 0). */
export interface Place {
  file: string;
  line: number;
  column: number;
  /** One of the Find tab's matches: the next match takes its place, so
   *  Go Back leaves a search in one step. */
  match?: boolean;
}

/** The places, oldest first, and the one shown now (-1 for none). */
export interface Places {
  list: Place[];
  at: number;
}

export const NO_PLACES: Places = { list: [], at: -1 };

/** A move by fewer lines than this in a file stays at the same place. */
const NEAR = 10;
/** How many places are kept. */
const MOST = 50;

/**
 * The places once the cursor is at `place`. A small move, such as typing or
 * a click nearby, updates the place shown now; a far one, another file or a
 * `jump` (such as Go to Definition, however near) adds a place, and those
 * ahead are forgotten.
 */
export function moved(places: Places, place: Place, jump = false): Places {
  const now = places.list[places.at];
  const same =
    !!now && now.file === place.file && now.line === place.line && now.column === place.column;
  if (same) return places;
  const near = !!now && now.file === place.file && Math.abs(now.line - place.line) < NEAR;
  if ((near && !jump) || (now?.match && place.match)) {
    return { ...places, list: places.list.map((p, i) => (i === places.at ? place : p)) };
  }
  const list = [...places.list.slice(0, places.at + 1), place].slice(-MOST);
  return { list, at: list.length - 1 };
}

/** Whether there's a place `by` steps from the one shown now. */
export function canStep(places: Places, by: -1 | 1): boolean {
  return places.list[places.at + by] !== undefined;
}

/** The places after going back (-1) or forward (1). */
export function step(places: Places, by: -1 | 1): Places {
  return canStep(places, by) ? { ...places, at: places.at + by } : places;
}

/** Changes the places in one file: null forgets one. */
function changed(places: Places, change: (place: Place) => Place | null): Places {
  const list: Place[] = [];
  let at = -1;
  places.list.forEach((old, i) => {
    const place = change(old);
    const last = list[list.length - 1];
    // The same place twice in a row counts once.
    const again =
      last?.file === place?.file && last?.line === place?.line && last?.column === place?.column;
    if (place && !again) list.push(place);
    if (i <= places.at) at = list.length - 1;
  });
  return { list, at: Math.max(at, list.length ? 0 : -1) };
}

/** The places after a file's rename (`to`) or deletion (`to` null). */
export function fileRenamed(places: Places, from: string, to: string | null): Places {
  if (!places.list.some((p) => p.file === from)) return places;
  return changed(places, (p) =>
    p.file !== from ? p : to === null ? null : { ...p, file: to },
  );
}

/** The places after an edit of `file`: `lineOf` gives a line's new number. */
export function edited(places: Places, file: string, lineOf: (line: number) => number): Places {
  let shifted = false;
  const list = places.list.map((p) => {
    const line = p.file === file ? lineOf(p.line) : p.line;
    if (line === p.line) return p;
    shifted = true;
    return { ...p, line };
  });
  return shifted ? { ...places, list } : places;
}
