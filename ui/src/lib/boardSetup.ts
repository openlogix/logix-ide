/**
 * Board Setup (Project > Board Setup…): the project's changes to its
 * board's resources, kept as the board file `boards/<id>.json` that Logix
 * Engine reads (Logix Catalog's `docs/model.md`, Custom boards).
 *
 * A board built on a supported board (`base`) is saved as a JSON Merge
 * Patch (RFC 7386) of it: `null` hides a resource of the base, an added
 * resource is given in full, with its `type`, and a changed one gives only
 * the fields that differ (a header's positions one by one: a changed
 * position's new field plus null for its old one, null for one removed). A board of the project's own (no `base`) is saved
 * with its resources in full. Everything here is plain data, so it's tested
 * without the dialog (`boardSetup.test.ts`).
 */
import type { Board } from "./backend";

/** One resource as a board file has it: `type` and that type's fields. */
export type Res = Record<string, unknown>;

/** Where a resource in Board Setup comes from. */
export type Origin =
  /** The supported board's, unchanged. */
  | "base"
  /** The supported board's, changed by the project. */
  | "changed"
  /** Added by the project. */
  | "added"
  /** The supported board's, hidden by the project. */
  | "hidden"
  /** A board of the project's own (no `base`): its resources are all its file's. */
  | "own";

/** What Board Setup edits: the board's resources, and what it started from. */
export interface SetupState {
  /** The board's ID, and its file's name (`boards/<id>.json`). */
  boardId: string;
  /** The supported board it's built on, or null for a board of the project's own. */
  base: string | null;
  /** The supported board's resources, as its catalog file has them ({} without a base). */
  baseResources: Record<string, Res>;
  /** The resources as they are now, in order; `null` is a base resource hidden. */
  working: Record<string, Res | null>;
}

// ---- Plain JSON helpers ----

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Deep equality of JSON values (object key order doesn't matter). */
export function jsonEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((x, i) => jsonEqual(x, b[i]));
  if (isObject(a) && isObject(b)) {
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    return (
      ka.length === kb.length &&
      ka.every((k) => k in b && jsonEqual(a[k], b[k]))
    );
  }
  return false;
}

const clone = <T>(v: T): T =>
  v === undefined ? v : JSON.parse(JSON.stringify(v));

/**
 * The JSON Merge Patch (RFC 7386) that turns `from` into `to`, or undefined
 * when they're equal. Objects are compared key by key (a key `to` lacks is
 * `null`); anything else, arrays included, is replaced whole.
 */
export function mergePatchDiff(from: unknown, to: unknown): unknown {
  if (isObject(from) && isObject(to)) {
    const patch: Record<string, unknown> = {};
    for (const k of Object.keys(from)) if (!(k in to)) patch[k] = null;
    for (const [k, v] of Object.entries(to)) {
      if (!(k in from)) patch[k] = clone(v);
      else {
        const d = mergePatchDiff(from[k], v);
        if (d !== undefined) patch[k] = d;
      }
    }
    return Object.keys(patch).length ? patch : undefined;
  }
  return jsonEqual(from, to) ? undefined : clone(to);
}

// ---- From Logix Engine's board to the file's resources ----

/** The words Logix Engine adds to each resource for people; never in a file. */
const ENGINE_WORDS = ["type_label", "pins_text", "notes_text"];

/**
 * A resource as Logix Engine gives it, back as its file has it: without
 * the engine's words for people (`type_label`, `pins_text`, `notes_text`,
 * and each `drive` requirement's `text`; a `setup`'s `text` is its own).
 */
export function stripResource(r: Res): Res {
  const out: Res = {};
  for (const [k, v] of Object.entries(r)) {
    if (ENGINE_WORDS.includes(k)) continue;
    if (k === "requires" && Array.isArray(v)) {
      out[k] = v.map((q) => {
        if (!isObject(q) || q.type !== "drive") return clone(q);
        const { text: _text, ...rest } = q;
        return clone(rest);
      });
    } else out[k] = clone(v);
  }
  return out;
}

const stripAll = (rs: Record<string, Res> | undefined): Record<string, Res> =>
  Object.fromEntries(
    Object.entries(rs ?? {}).map(([n, r]) => [n, stripResource(r)]),
  );

/**
 * Board Setup's starting point for `board` (as the board list has it):
 * a supported board, or one of the project's built on one, starts from
 * that supported board (`catalog`, Logix Engine's catalog boards); a board
 * of the project's own starts from its resources alone. Null when the
 * supported board can't be found.
 */
export function initialState(
  board: Board,
  catalog: Board[],
): SetupState | null {
  if (board.custom && !board.base) {
    return {
      boardId: board.id,
      base: null,
      baseResources: {},
      working: stripAll(board.resources),
    };
  }
  const baseId = board.custom ? board.base! : board.id;
  const base = catalog.find((b) => b.id === baseId && !b.custom);
  if (!base) return null;
  const working: Record<string, Res | null> = stripAll(board.resources);
  for (const name of Object.keys(board.hiddenResources ?? {}))
    working[name] = null;
  return {
    boardId: board.id,
    base: baseId,
    baseResources: stripAll(base.resources),
    working,
  };
}

/** JSON Merge Patch (RFC 7396): `patch` over `target`. */
function applyMergePatch(target: unknown, patch: unknown): unknown {
  if (!isObject(patch)) return clone(patch);
  const out: Record<string, unknown> = isObject(target) ? clone(target) : {};
  for (const [k, v] of Object.entries(patch)) {
    if (v === null) delete out[k];
    else out[k] = applyMergePatch(out[k], v);
  }
  return out;
}

/**
 * Board Setup's starting point read from the board's file itself (its
 * text), for when Logix Engine found problems in the boards folder and so
 * gives none of its boards: a file built on a supported board (`base`)
 * starts from that board in `catalog`, with the file's resources merged
 * over it; a board of the project's own starts from its resources. A
 * string says why it can't (not JSON, an unknown base), for people.
 */
export function stateFromFile(
  boardId: string,
  text: string,
  catalog: Board[],
): SetupState | string {
  const file = `boards/${boardId}.json`;
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch {
    return `${file} isn't valid JSON, so Board Setup can't read it: fix it in a text editor.`;
  }
  if (!isObject(doc))
    return `${file} isn't a JSON object, so Board Setup can't read it: fix it in a text editor.`;
  const resources = isObject(doc.resources) ? doc.resources : {};
  const own = (rs: Record<string, unknown>): Record<string, Res> =>
    Object.fromEntries(
      Object.entries(rs)
        .filter(([, r]) => isObject(r))
        .map(([n, r]) => [n, stripResource(r as Res)]),
    );
  if (typeof doc.base !== "string") {
    return { boardId, base: null, baseResources: {}, working: own(resources) };
  }
  const base = catalog.find((b) => b.id === doc.base && !b.custom);
  if (!base)
    return `${file} is built on ${doc.base}, which isn't a supported board: fix it in a text editor.`;
  const baseResources = stripAll(base.resources);
  const working: Record<string, Res | null> = {};
  for (const [name, r] of Object.entries(baseResources)) {
    const patch = resources[name];
    working[name] =
      patch === undefined
        ? clone(r)
        : patch === null
          ? null
          : (applyMergePatch(r, patch) as Res);
  }
  for (const [name, r] of Object.entries(resources)) {
    if (name in baseResources || !isObject(r)) continue;
    working[name] = stripResource(r as Res);
  }
  return { boardId, base: doc.base, baseResources, working };
}

/** Where resource `name` comes from now. */
export function originOf(s: SetupState, name: string): Origin {
  if (s.base === null) return "own";
  const now = s.working[name];
  const was = s.baseResources[name];
  if (now === null) return "hidden";
  if (was === undefined) return "added";
  return jsonEqual(was, now) ? "base" : "changed";
}

/** Every resource name Board Setup lists: the working ones, then hidden base ones it lost track of. */
export function resourceNames(s: SetupState): string[] {
  return Object.keys(s.working);
}

/**
 * The file's `resources` for a board built on a supported board: the merge
 * patch of the base's resources (null hides one, an added one is in full).
 */
export function resourcesPatch(s: SetupState): Record<string, Res | null> {
  const patch: Record<string, Res | null> = {};
  for (const [name, r] of Object.entries(s.working)) {
    const was = s.baseResources[name];
    if (r === null) {
      if (was !== undefined) patch[name] = null;
    } else if (was === undefined) {
      patch[name] = clone(r);
    } else {
      const d = mergePatchDiff(was, r);
      if (d !== undefined) patch[name] = d as Res;
    }
  }
  // A base resource missing from `working` (renamed away) is hidden too.
  for (const name of Object.keys(s.baseResources))
    if (!(name in s.working)) patch[name] = null;
  return patch;
}

/**
 * The fields Board Setup writes into the board file (the rest of the file
 * stays as it is): the patch with its `base`, or a board of the project's
 * own resources in full.
 */
export function fieldsToSave(s: SetupState): Record<string, unknown> {
  if (s.base === null) {
    const resources = Object.fromEntries(
      Object.entries(s.working).filter(([, r]) => r !== null),
    );
    return { resources };
  }
  return { base: s.base, resources: resourcesPatch(s) };
}

/**
 * The fields of a new board saved from this one (Save as New Board): it
 * stands alone, with every resource as it shows, its own `name` and no
 * `base`; the rest of its file comes from the board's complete file, as
 * Logix Engine merges it.
 */
export function newBoardFields(
  s: SetupState,
  name: string,
): Record<string, unknown> {
  const resources = Object.fromEntries(
    Object.entries(s.working).filter(([, r]) => r !== null),
  );
  return { base: null, name, resources };
}

/** Whether anything differs from the supported board (or, for a board of its own, from `before`). */
export function hasChanges(s: SetupState, before: SetupState): boolean {
  return !jsonEqual(s.working, before.working);
}

// ---- Editing ----

/** Hides base resource `name` (it stays listed, to show it again). */
export function hide(s: SetupState, name: string): void {
  s.working[name] = null;
}

/** Shows hidden base resource `name` again, as the base has it. */
export function show(s: SetupState, name: string): void {
  const was = s.baseResources[name];
  if (was) s.working[name] = clone(was);
}

/** Puts changed base resource `name` back as the base has it. */
export function undo(s: SetupState, name: string): void {
  show(s, name);
}

/** Removes added resource `name`. */
export function remove(s: SetupState, name: string): void {
  delete s.working[name];
}

/**
 * Puts resource `r` under `name`, in place of `oldName` (null for a new
 * one). A renamed base resource is the base's hidden and a new one added.
 */
export function put(
  s: SetupState,
  oldName: string | null,
  name: string,
  r: Res,
): void {
  if (oldName !== null && oldName !== name) {
    if (s.baseResources[oldName] !== undefined) {
      // Keep its place, hidden, and add the new name right after it.
      const entries = Object.entries(s.working).flatMap(
        ([n, v]): [string, Res | null][] =>
          n === oldName
            ? [
                [n, null],
                [name, r],
              ]
            : n === name
              ? []
              : [[n, v]],
      );
      s.working = Object.fromEntries(entries);
      return;
    }
    const entries = Object.entries(s.working).flatMap(
      ([n, v]): [string, Res | null][] =>
        n === oldName ? [[name, r]] : n === name ? [] : [[n, v]],
    );
    s.working = Object.fromEntries(entries);
    return;
  }
  s.working[name] = r;
}

// ---- Pins and connectors ----

/** One position of a connector (a PMOD or a header) wired to an FPGA pin. */
export interface ConnectorPin {
  /** The position's ID, such as "1". */
  position: string;
  /** The FPGA pin. */
  pin: string;
}

/** A connector of the board: its resource name and its positions wired to FPGA pins. */
export interface Connector {
  name: string;
  pins: ConnectorPin[];
}

/** A PMOD's positions for its 8 pins: 1 to 4, then 7 to 10 (5 and 11 are GND, 6 and 12 are 3.3V). */
export const PMOD_POSITIONS = ["1", "2", "3", "4", "7", "8", "9", "10"];

/**
 * A PMOD's 12 positions, in order, for Board Setup's form: each signal
 * position with its index in `pins`, each power position with its supply.
 */
export const PMOD_LAYOUT: {
  position: string;
  index: number;
  power?: string;
}[] = [
  ...PMOD_POSITIONS.slice(0, 4).map((position, index) => ({ position, index })),
  { position: "5", index: -1, power: "GND" },
  { position: "6", index: -1, power: "3.3V" },
  ...PMOD_POSITIONS.slice(4).map((position, i) => ({ position, index: i + 4 })),
  { position: "11", index: -1, power: "GND" },
  { position: "12", index: -1, power: "3.3V" },
];

/** The board's connectors (PMODs and headers) and their positions wired to FPGA pins. */
/**
 * A PMOD drawn as you see it facing the connector from the board's edge,
 * as in Digilent's PMOD specification: 6 to 1 on top, 12 to 7 below,
 * pin 1 at the top right.
 */
export const PMOD_DRAWING = [
  ["6", "5", "4", "3", "2", "1"],
  ["12", "11", "10", "9", "8", "7"],
].map((row) =>
  row.map((position) => PMOD_LAYOUT.find((p) => p.position === position)!),
);

/**
 * A PMOD's 8 pins copied from a connector's positions 1 to 4 and 7 to 10
 * (a PMOD of the board, or a header numbered as one); "" where it has none.
 */
/** The PMOD's signal positions (as in `PMOD_POSITIONS`) whose pin is also at another. */
export function pmodRepeated(pins: string[]): string[] {
  const t = pins.map((p) => p.trim());
  return PMOD_POSITIONS.filter(
    (_, i) => t[i] && t.indexOf(t[i]) !== t.lastIndexOf(t[i]),
  );
}

/**
 * What's wrong with a PMOD's 8 pins, one sentence each (none when nothing
 * is): each repeated pin with its positions, a malformed pin, and empty
 * positions. Board Setup shows them all under the PMOD's drawing.
 */
export function pmodPinProblems(pins: string[]): string[] {
  const t = PMOD_POSITIONS.map((_, i) => (pins[i] ?? "").trim());
  const repeated = [
    ...new Set(t.filter((p) => p && t.indexOf(p) !== t.lastIndexOf(p))),
  ];
  const out = repeated.map(
    (pin) =>
      `Pin ${pin} is at positions ${listed(PMOD_POSITIONS.filter((_, i) => t[i] === pin))}: a pin can be at only one position.`,
  );
  const bad = t.find((p) => p && !PIN.test(p));
  if (bad) out.push(`"${bad}" isn't a pin name (no spaces, quotes or ;).`);
  if (t.some((p) => !p))
    out.push("Give the FPGA pin of each of the PMOD's 8 positions.");
  return out;
}

/** "twice", "3 times". */
function times(n: number): string {
  return n === 2 ? "twice" : `${n} times`;
}

/** "a", "a and b", "a, b and c". */
export function listed(items: string[]): string {
  return items.length < 2
    ? items.join("")
    : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

export function pmodPinsFrom(c: Connector): string[] {
  return PMOD_POSITIONS.map(
    (pos) => c.pins.find((p) => p.position === pos)?.pin ?? "",
  );
}

export function connectors(resources: Record<string, Res | null>): Connector[] {
  const out: Connector[] = [];
  for (const [name, r] of Object.entries(resources)) {
    if (!r) continue;
    if (r.type === "pmod" && Array.isArray(r.pins)) {
      out.push({
        name,
        pins: r.pins.flatMap((p, i) =>
          typeof p === "string" && i < 8
            ? [{ position: PMOD_POSITIONS[i], pin: p }]
            : [],
        ),
      });
    } else if (r.type === "header" && isObject(r.positions)) {
      const pins = Object.entries(r.positions).flatMap(([pos, v]) =>
        isObject(v) && typeof v.pin === "string"
          ? [{ position: pos, pin: v.pin }]
          : [],
      );
      if (pins.length) out.push({ name, pins });
    }
  }
  return out;
}

/**
 * The FPGA pins a resource uses as a design port (connectors aren't
 * ports: their pins are what other resources use), and its `drive`
 * requirements' pins.
 */
export function pinsOf(r: Res): string[] {
  const out: string[] = [];
  const add = (v: unknown) => {
    if (typeof v === "string" && v) out.push(v);
  };
  if (r.type === "pmod" || r.type === "header") return out;
  add(r.pin);
  if (Array.isArray(r.pins)) r.pins.forEach(add);
  for (const k of ["red", "green", "blue", "tx", "rx", "rts", "cts"]) add(r[k]);
  if (Array.isArray(r.leds)) r.leds.forEach(add);
  if (isObject(r.colors))
    for (const k of ["red", "green", "blue"]) add(r.colors[k]);
  if (Array.isArray(r.requires))
    for (const q of r.requires)
      if (isObject(q) && Array.isArray(q.pins)) q.pins.forEach(add);
  return out;
}

/** Which resources use each FPGA pin as a port, by pin. */
export function pinUsers(
  resources: Record<string, Res | null>,
): Map<string, string[]> {
  const users = new Map<string, string[]>();
  for (const [name, r] of Object.entries(resources)) {
    if (!r) continue;
    for (const p of new Set(pinsOf(r)))
      users.set(p, [...(users.get(p) ?? []), name]);
  }
  return users;
}

/** "1", "1 and 2", "1, 2 and 3". */
function joinAnd(xs: string[]): string {
  return xs.length <= 1
    ? xs.join("")
    : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

/**
 * Where a resource's pins are when they're all on one connector, such as
 * "PMOD2, pins 1 and 2"; "" otherwise (or for a connector).
 */
export function whereText(r: Res, conns: Connector[]): string {
  const pins = pinsOf(r).filter((p, i, a) => a.indexOf(p) === i);
  if (!pins.length || r.type === "pmod" || r.type === "header") return "";
  for (const c of conns) {
    const pos = pins.map((p) => c.pins.find((cp) => cp.pin === p)?.position);
    if (pos.every((x) => x !== undefined)) {
      return `${c.name}, ${pos.length === 1 ? "pin" : "pins"} ${joinAnd(pos as string[])}`;
    }
  }
  return "";
}

// ---- The resource form ----

/** The resource types the form edits, in Logix Engine's order, with their labels. */
export const FORM_TYPES: { type: string; label: string }[] = [
  { type: "clock", label: "Clock" },
  { type: "leds", label: "LEDs" },
  { type: "rgb_led", label: "RGB LED" },
  { type: "buttons", label: "Buttons" },
  { type: "switches", label: "Switches" },
  { type: "uart", label: "UART (serial port)" },
  { type: "pmod", label: "PMOD connector" },
  { type: "header", label: "Header" },
  { type: "unclassified", label: "Other pins" },
];

/** Types the form can't edit: their file is edited by hand. */
export const FILE_ONLY_TYPES = ["led_matrix"];

/** A named pin field of a type ("tx"), or the type's list of pins (`pins`). */
export interface PinField {
  key: string;
  label: string;
  required: boolean;
}

/** A type's single pin fields; types with a list of pins have none. */
export function pinFields(type: string): PinField[] {
  switch (type) {
    case "clock":
      return [{ key: "pin", label: "Pin", required: true }];
    case "rgb_led":
      return ["red", "green", "blue"].map((k) => ({
        key: k,
        label: k[0].toUpperCase() + k.slice(1),
        required: true,
      }));
    case "uart":
      return [
        { key: "tx", label: "TX (FPGA output)", required: true },
        { key: "rx", label: "RX (FPGA input)", required: true },
        { key: "rts", label: "RTS", required: false },
        { key: "cts", label: "CTS", required: false },
      ];
    default:
      return [];
  }
}

/** Whether the type has a list of pins (`pins`). */
export const hasPinList = (type: string) =>
  ["leds", "buttons", "switches", "unclassified", "pmod"].includes(type);
/** Whether the type has an active level. */
export const hasActive = (type: string) =>
  ["leds", "buttons", "switches", "rgb_led"].includes(type);

/**
 * Every I/O standard, for an engine older than `get_catalog` families'
 * `io_standards`, which Board Setup offers instead.
 */
export const IO_STANDARDS = [
  "LVCMOS33",
  "LVCMOS25",
  "LVCMOS18",
  "LVCMOS15",
  "LVCMOS12",
  "LVTTL",
  "LVDS",
  "SSTL15",
  "SSTL135",
];

/** What a header position can be wired to (Logix Catalog's Position), with its label. */
export const POSITION_KINDS: { kind: PositionKind; label: string }[] = [
  { kind: "pin", label: "FPGA pin" },
  { kind: "power", label: "Power" },
  { kind: "net", label: "Net" },
  { kind: "unconnected", label: "Unconnected" },
  { kind: "unknown", label: "Unknown" },
];

export type PositionKind = "pin" | "power" | "net" | "unconnected" | "unknown";

/** Whether a position of this kind has a value (a pin, a supply or a net name). */
export const kindHasValue = (k: PositionKind) =>
  k === "pin" || k === "power" || k === "net";

/** One row of a header's positions table, as text. */
export interface PositionRow {
  /** The position's ID, such as "1" or "A3". */
  id: string;
  kind: PositionKind;
  /** The pin, the supply (GND, VIN, 3.3V) or the net; "" for the other kinds. */
  value: string;
}

/** The form's values, all as text, as the person types them. */
export interface ResourceForm {
  name: string;
  type: string;
  /** Single pin fields by key. */
  pin: Record<string, string>;
  /** The list of pins, for types with one. */
  pins: string[];
  mhz: string;
  /** "", "high" or "low". */
  active: string;
  /** "" for none. */
  ioStandard: string;
  userNotes: string;
  /** A header's positions, in order. */
  positions: PositionRow[];
}

/** A new resource's form, of `type`, named so as not to clash with `taken`. */
export function newForm(type: string, taken: string[]): ResourceForm {
  const stem = type === "unclassified" ? "pins" : type;
  let name = stem;
  for (let i = 2; taken.includes(name); i++) name = `${stem}${i}`;
  return {
    name,
    type,
    pin: {},
    pins: type === "pmod" ? Array(8).fill("") : [""],
    mhz: "",
    active: "",
    ioStandard: "",
    userNotes: "",
    positions: type === "header" ? [{ id: "1", kind: "pin", value: "" }] : [],
  };
}

const text = (v: unknown) => (v === undefined || v === null ? "" : String(v));

/** The form for resource `r`, named `name`. */
export function formOf(name: string, r: Res): ResourceForm {
  const type = text(r.type);
  return {
    name,
    type,
    pin: Object.fromEntries(
      pinFields(type).map((f) => [f.key, text(r[f.key])]),
    ),
    pins: Array.isArray(r.pins)
      ? r.pins.map(text)
      : type === "pmod"
        ? Array(8).fill("")
        : [""],
    mhz: text(r.mhz),
    active: text(r.active),
    ioStandard: text(r.io_standard),
    userNotes: text(r.user_notes),
    positions: isObject(r.positions)
      ? Object.entries(r.positions).map(([id, v]) => positionRow(id, v))
      : [],
  };
}

function positionRow(id: string, v: unknown): PositionRow {
  const p = isObject(v) ? v : {};
  for (const k of ["pin", "power", "net"] as const)
    if (typeof p[k] === "string") return { id, kind: k, value: p[k] as string };
  return {
    id,
    kind: p.unconnected === true ? "unconnected" : "unknown",
    value: "",
  };
}

/** Which grid a header keeps: its own when it has exactly the positions `ids`, or none. */
function gridFor(before: Res | null, ids: string[]): unknown {
  if (!before || !Array.isArray(before.grid)) return undefined;
  const inGrid = before.grid.flatMap((row) =>
    Array.isArray(row) ? row.filter((x) => typeof x === "string") : [],
  );
  const same =
    inGrid.length === ids.length && ids.every((id) => inGrid.includes(id));
  return same ? clone(before.grid) : undefined;
}

/** Whether header `before`'s grid (its layout) stays with the positions in `rows`. */
export function gridKept(before: Res, rows: PositionRow[]): boolean {
  return (
    gridFor(
      before,
      rows.map((row) => row.id.trim()),
    ) !== undefined
  );
}

/** The ID for a new position: one more than the largest numeric ID. */
export function nextPositionId(rows: PositionRow[]): string {
  const nums = rows
    .map((row) => Number(row.id.trim()))
    .filter((n) => Number.isInteger(n) && n >= 0);
  let n = nums.length ? Math.max(...nums) + 1 : rows.length + 1;
  while (rows.some((row) => row.id.trim() === String(n))) n++;
  return String(n);
}

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const PIN = /^[^\s";]+$/;
const POSITION_ID = /^[A-Za-z0-9_-]+$/;
const POWER = /^(GND|VIN|[0-9]+(\.[0-9]+)?V)$/;

/**
 * What's wrong with the form, for people (null when it can be saved):
 * `taken` is the other resources' names.
 */
export function formProblem(f: ResourceForm, taken: string[]): string | null {
  if (!NAME.test(f.name))
    return "The name must be a Verilog identifier: letters, digits and _, not starting with a digit.";
  if (taken.includes(f.name))
    return `The board already has a resource named ${f.name}.`;
  if (f.type === "pmod") {
    const pins = pmodPinProblems(f.pins);
    if (pins.length) return pins[0];
  }
  // Logix Engine refuses a pin twice in one resource (two resources may share one).
  const used = [
    ...pinFields(f.type).map((pf) => (f.pin[pf.key] ?? "").trim()),
    ...(hasPinList(f.type) ? f.pins.map((p) => p.trim()) : []),
    ...(f.type === "header"
      ? f.positions
          .filter((row) => row.kind === "pin")
          .map((row) => row.value.trim())
      : []),
  ].filter(Boolean);
  const twice = [
    ...new Set(used.filter((p) => used.indexOf(p) !== used.lastIndexOf(p))),
  ];
  if (twice.length === 1) {
    const n = used.filter((p) => p === twice[0]).length;
    return `Pin ${twice[0]} is in this resource ${times(n)}: give each of its pins once.`;
  }
  if (twice.length)
    return `Pins ${listed(twice)} are each in this resource more than once: give each of its pins once.`;
  for (const pf of pinFields(f.type)) {
    const v = (f.pin[pf.key] ?? "").trim();
    if (!v && pf.required) return `${pf.label}: give its FPGA pin.`;
    if (v && !PIN.test(v))
      return `${pf.label}: "${v}" isn't a pin name (no spaces, quotes or ;).`;
  }
  if (hasPinList(f.type)) {
    const pins = f.pins.map((p) => p.trim());
    if (f.type === "pmod" ? pins.some((p) => !p) : !pins.some((p) => p)) {
      return f.type === "pmod"
        ? "Give the FPGA pin of each of the PMOD's 8 positions."
        : "Give at least one FPGA pin.";
    }
    const bad = pins.find((p) => p && !PIN.test(p));
    if (bad) return `"${bad}" isn't a pin name (no spaces, quotes or ;).`;
  }
  if (f.type === "header") {
    if (!f.positions.length) return "Give the header at least one position.";
    const seen = new Set<string>();
    for (const row of f.positions) {
      const id = row.id.trim();
      if (!POSITION_ID.test(id))
        return `Position "${id}": an ID is letters, digits, _ and -, such as 1 or A3.`;
      if (seen.has(id)) return `Position ${id} is there twice.`;
      seen.add(id);
      const v = row.value.trim();
      if (row.kind === "pin" && !PIN.test(v))
        return v
          ? `Position ${id}: "${v}" isn't a pin name (no spaces, quotes or ;).`
          : `Position ${id}: give its FPGA pin.`;
      if (row.kind === "power" && !POWER.test(v))
        return `Position ${id}: power is GND, VIN or a voltage such as 3.3V.`;
      if (row.kind === "net" && !v)
        return `Position ${id}: give the net's name, as the schematic has it.`;
    }
  }
  if (f.type === "clock") {
    const mhz = Number(f.mhz);
    if (!f.mhz.trim() || !Number.isFinite(mhz) || mhz <= 0)
      return "Give the clock's frequency in MHz, such as 12.";
  }
  return null;
}

/**
 * The resource the form describes, keeping `before`'s other fields (its
 * `requires` and `ai_hints`). A new or changed resource's facts are the
 * project's own, so its `source` says `user`.
 */
export function resourceOf(f: ResourceForm, before: Res | null): Res {
  const r: Res = { type: f.type };
  for (const pf of pinFields(f.type)) {
    const v = (f.pin[pf.key] ?? "").trim();
    if (v) r[pf.key] = v;
  }
  if (hasPinList(f.type)) {
    const pins = f.pins.map((p) => p.trim());
    r.pins = f.type === "pmod" ? pins : pins.filter(Boolean);
  }
  if (f.type === "clock") r.mhz = Number(f.mhz);
  if (f.type === "header") {
    const ids = f.positions.map((row) => row.id.trim());
    r.positions = Object.fromEntries(
      f.positions.map((row, i) => [
        ids[i],
        kindHasValue(row.kind)
          ? { [row.kind]: row.value.trim() }
          : { [row.kind]: true },
      ]),
    );
    const grid = before?.type === "header" ? gridFor(before, ids) : undefined;
    if (grid !== undefined) r.grid = grid;
  }
  if (f.type === "uart" && before?.usb_interface !== undefined)
    r.usb_interface = before.usb_interface;
  if (hasActive(f.type) && f.active) r.active = f.active;
  if (f.ioStandard) r.io_standard = f.ioStandard;
  if (f.userNotes.trim()) r.user_notes = f.userNotes.trim();
  if (before && before.type === f.type) {
    if (before.requires !== undefined) r.requires = clone(before.requires);
    if (before.ai_hints !== undefined) r.ai_hints = clone(before.ai_hints);
  }
  // Facts the form changed are the project's; unchanged ones keep their source.
  const same =
    before &&
    jsonEqual({ ...before, source: undefined }, { ...r, source: undefined });
  r.source =
    same && before?.source !== undefined
      ? clone(before.source)
      : { kind: "user" };
  return orderLike(r);
}

/** The schema's field order, so files read the same. */
const FIELD_ORDER = [
  "type",
  "positions",
  "grid",
  "pin",
  "mhz",
  "pins",
  "red",
  "green",
  "blue",
  "tx",
  "rx",
  "rts",
  "cts",
  "usb_interface",
  "active",
  "io_standard",
  "source",
  "requires",
  "user_notes",
  "ai_hints",
];

function orderLike(r: Res): Res {
  const keys = Object.keys(r).sort(
    (a, b) => FIELD_ORDER.indexOf(a) - FIELD_ORDER.indexOf(b),
  );
  return Object.fromEntries(keys.map((k) => [k, r[k]]));
}

/** A board ID, as Logix Engine takes it: lowercase letters, digits and -. */
export const BOARD_ID = /^[a-z0-9-]+$/;

// ---- Where a problem in a board file is ----

/** A problem Logix Engine found in the board's file, with the resource it's in (null: the board's own fields). */
export interface FileProblem {
  resource: string | null;
  message: string;
}

/**
 * The resource of board file `text` at 1-based `line` and `column` (the
 * line's first character without one), as Logix Engine's problems point
 * into it: the name of the `resources` entry there, or null outside one
 * (or in a file that isn't JSON). Board Setup shows a problem on its
 * resource's row: the file's lines mean nothing in the form.
 */
export function resourceAt(
  text: string,
  line: number,
  column: number | null,
): string | null {
  const lines = text.split("\n");
  if (line < 1 || line > lines.length) return null;
  let target = lines.slice(0, line - 1).reduce((n, l) => n + l.length + 1, 0);
  const own = lines[line - 1];
  target +=
    column !== null && column >= 1
      ? Math.min(column - 1, own.length)
      : own.length - own.trimStart().length;
  // Each open object or array, with its key (or index) now.
  const stack: {
    array: boolean;
    key: string | number | null;
    expectKey: boolean;
  }[] = [];
  const at = () => {
    const path = stack.map((f) => f.key);
    return path[0] === "resources" && typeof path[1] === "string"
      ? path[1]
      : null;
  };
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    const top = stack[stack.length - 1];
    if (c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === "\\" ? 2 : 1;
      if (top !== undefined && !top.array && top.expectKey) {
        try {
          top.key = JSON.parse(text.slice(i, j + 1)) as string;
        } catch {
          return null;
        }
      }
      i = j + 1;
      if (i > target) return at();
      continue;
    }
    if (i >= target) return at();
    if (c === "{" || c === "[")
      stack.push({
        array: c === "[",
        key: c === "[" ? 0 : null,
        expectKey: c === "{",
      });
    else if (c === "}" || c === "]") stack.pop();
    else if (c === ":" && top) top.expectKey = false;
    else if (c === "," && top) {
      if (top.array) top.key = (top.key as number) + 1;
      else top.expectKey = true;
    } else {
      while (i < text.length && !/[\s,:{}[\]"]/.test(text[i])) i++;
      if (i > target) return at();
      continue;
    }
    i++;
  }
  return null;
}
