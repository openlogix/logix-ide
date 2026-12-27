// The Serial Monitor's Plot view: the numbers in the lines a board sends, as
// points. One line is one point; how it's drawn is in SerialPlot.svelte.

/** A line's numbers and their names. */
export interface PlotPoint {
  names: string[];
  values: number[];
}

const NUMBER = String.raw`[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?`;
/** A name, a colon or an equals sign, and a number that ends there or in a
 * unit ("temp: 25.5C"), but doesn't go on as something else ("12:30"). */
const PAIR = new RegExp(String.raw`([A-Za-z_][\w.[\]-]*)[ \t]*[:=][ \t]*(${NUMBER})(?![\w.]*[:\d])`, "g");
const PLAIN = new RegExp(`^${NUMBER}$`);

/**
 * The numbers in a line: `name:value` or `name=value` pairs, whatever else
 * the line has, or only numbers, with spaces, tabs, commas or semicolons
 * between them, named by their place ("1", "2"). Null for any other line,
 * such as a sentence with a number in it.
 */
export function parsePoint(line: string): PlotPoint | null {
  const names: string[] = [];
  const values: number[] = [];
  for (const [, name, value] of line.matchAll(PAIR)) {
    if (names.includes(name)) continue;
    names.push(name);
    values.push(Number(value));
  }
  if (!names.length) {
    const words = line.split(/[\s,;]+/).filter(Boolean);
    if (!words.length || !words.every((w) => PLAIN.test(w))) return null;
    words.forEach((w, i) => {
      names.push(String(i + 1));
      values.push(Number(w));
    });
  }
  return values.every(Number.isFinite) ? { names, values } : null;
}

/** The points kept: more than the most the view shows, for a pause. */
export const KEPT_POINTS = 5000;

/** The points of what a board sends, as it arrives. */
export class PlotPoints {
  points: PlotPoint[] = [];
  /** The line arriving. Null until the first line ends: after the port
   * opens, it may be cut off, and would be a wrong point. */
  private line: string | null = null;

  add(text: string) {
    const parts = text.split(/\r\n|\n|\r/);
    const rest = parts.pop()!;
    for (const part of parts) {
      const whole = this.line === null ? null : parsePoint(this.line + part);
      if (whole) this.points.push(whole);
      this.line = "";
    }
    // Not kept past a sane length: a board may never end its line.
    if (this.line !== null) this.line = (this.line + rest).slice(0, 1000);
    if (this.points.length > KEPT_POINTS * 1.2) this.points = this.points.slice(-KEPT_POINTS);
  }

  /** The port closed or opened: the next line may be cut off. */
  restart() {
    this.line = null;
  }

  clear() {
    this.points = [];
  }
}

/** The curves of some points, at most `max`: each one's name, and its value
 * at each point (undefined where a line has none). */
export interface Curve {
  name: string;
  values: (number | undefined)[];
}
export function curves(points: PlotPoint[], max = 8): Curve[] {
  const found = new Map<string, Curve>();
  points.forEach((p, i) => {
    p.names.forEach((name, k) => {
      let c = found.get(name);
      if (!c) {
        if (found.size >= max) return;
        c = { name, values: new Array(points.length).fill(undefined) };
        found.set(name, c);
      }
      c.values[i] = p.values[k];
    });
  });
  return [...found.values()];
}

/** The scale's marks: round numbers from at or below `low` to at or above
 * `high`, about `count` of them, the same distance apart. */
export function scaleMarks(low: number, high: number, count = 5): number[] {
  if (low === high) {
    // One value: in the middle.
    const room = Math.abs(low) / 2 || 1;
    low -= room;
    high += room;
  }
  const rough = (high - low) / Math.max(1, count);
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = power * [1, 2, 2.5, 5, 10].find((m) => m * power >= rough * 0.999)!;
  const first = Math.floor(low / step + 1e-9);
  const last = Math.ceil(high / step - 1e-9);
  // Rounded, so 0.1 + 0.2 shows as 0.3.
  return Array.from({ length: last - first + 1 }, (_, i) => Number(((first + i) * step).toPrecision(12)));
}
