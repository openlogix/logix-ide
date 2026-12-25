// The Board Utilization window's table (`BuildReport.svelte`): the build's
// resources as Logix Engine gives them (the toolchain's names, with a short
// description and a checked share), the used ones by default. The status
// bar and output lines are the engine's own text (`summaryLine`, `text`),
// so the IDE keeps no FPGA knowledge or wording of its own for them.
import type { BuildReport } from "./backend";

export type ReportResource = BuildReport["resources"][number];

/**
 * The rows to show: the used resources, or all with `showUnused`, those
 * matching `filter` (in the name or the description, ignoring case), in the
 * engine's order (by name).
 */
export function reportRows(
  report: BuildReport,
  showUnused: boolean,
  filter: string,
): ReportResource[] {
  const f = filter.trim().toLowerCase();
  return report.resources.filter(
    (r) =>
      (showUnused || r.used > 0) &&
      (f === "" ||
        r.name.toLowerCase().includes(f) ||
        (r.description ?? "").toLowerCase().includes(f)),
  );
}

/** How many resources the design doesn't use (hidden by default). */
export function unusedCount(report: BuildReport): number {
  return report.resources.filter((r) => r.used === 0).length;
}

/**
 * A share for the table: the engine's (whole percent, rounded up, 100%
 * only when all are used), empty for an unused resource (so the used ones
 * stand out), "n/a" when the engine found nextpnr's numbers invalid.
 */
export function percentText(r: ReportResource): string {
  if (r.used === 0) return "";
  return r.displayPercent ?? "n/a";
}

export type ReportClock = BuildReport["clocks"][number];

/** The clock check in a line, above the clocks. */
export function clockCheckText(report: BuildReport): string {
  switch (report.clockCheck) {
    case "passed":
      return "Clock check: on, all clocks passed";
    case "failed": {
      const failed =
        report.clocks.filter((c) => c.result && c.result !== "ok").length + report.unusedClocks.length;
      return `Clock check: on, ${failed} of ${report.clocks.length + report.unusedClocks.length} clocks failed`;
    }
    case "skipped":
      return "Clock check: not done in a debug build";
    default:
      return "Clock check: off";
  }
}

/** A clock's result, for people. */
export function resultText(c: ReportClock): string {
  return c.result ? { ok: "OK", too_slow: "Too slow", speed_required: "Speed required" }[c.result] : "";
}

const red = (line: string) => `\x1b[31m${line}\x1b[0m`;

/** A clock's target in a sentence, as in the engine's line of a checked one. */
function targetText(c: ReportClock): string {
  const mhz = (n: number | null) => `${Math.round((n ?? 0) * 100) / 100} MHz`;
  const margin = c.marginPercent === 0 ? "" : ` + ${c.marginPercent}% = ${mhz(c.requiredMhz)}`;
  return `target ${mhz(c.targetMhz)}${margin}`;
}

/** Whether a clock can't reach its target with the margin, checked or not. */
export function isTooSlow(c: ReportClock): boolean {
  return c.requiredMhz !== null && c.maxMhz < c.requiredMhz;
}

/**
 * The engine's report for the output pane, a line each: in red, the clocks
 * that failed the check and, with the check off, those too slow for their
 * target, which the engine's line leaves out then.
 */
export function outputReport(report: BuildReport): string[] {
  const failed = [
    ...report.clocks.filter((c) => c.result && c.result !== "ok").map((c) => c.name),
    ...report.unusedClocks,
  ].map((name) => `Clock ${name}:`);
  return report.text
    .split("\n")
    .map((line) => {
      if (failed.some((f) => line.startsWith(f))) return red(line);
      const slow =
        report.clockCheck === "off" &&
        report.clocks.find((c) => isTooSlow(c) && line.startsWith(`Clock ${c.name}:`));
      return slow ? red(`${line.replace(/\.$/, "")}, ${targetText(slow)}.`) : line;
    });
}

export function mhzText(mhz: number): string {
  return `${mhz.toFixed(1)} MHz`;
}

/** Text columns, padded; the columns in `right` aligned right (numbers). */
function columns(rows: string[][], right: number[]): string {
  const widths = rows[0].map((_, i) => Math.max(...rows.map((r) => r[i].length)));
  return rows
    .map((r) =>
      r
        .map((cell, i) => (right.includes(i) ? cell.padStart(widths[i]) : cell.padEnd(widths[i])))
        .join("  ")
        .trimEnd(),
    )
    .join("\n");
}

/**
 * The report as plain text for Copy: a title line, the rows shown, then the
 * clocks, in columns.
 */
export function reportText(title: string, rows: ReportResource[], report: BuildReport): string {
  const resources = columns(
    [
      ["Resource", "Used", "Available", "%", "Description"],
      ...rows.map((r) => [
        r.name,
        r.used === 0 ? "" : String(r.used),
        String(r.available),
        percentText(r),
        r.description ?? "",
      ]),
    ],
    [1, 2, 3],
  );
  // The nets are only here: in the window they'd take the clocks' room.
  const checked = report.clocks.some((c) => c.result);
  const result = (text: string) => (checked ? [text] : []);
  const speed = (mhz: number | null) => (mhz === null ? "" : mhzText(mhz));
  const clocks =
    report.clocks.length === 0
      ? ""
      : `\n\n${clockCheckText(report)}\n\n` +
        columns(
          [
            ["Clock", "Target speed", "Margin", "With margin", "Max speed", ...result("Result"), "Net"],
            ...report.clocks.map((c) => [
              c.name,
              speed(c.targetMhz),
              c.targetMhz === null ? "" : `${c.marginPercent}%`,
              speed(c.requiredMhz),
              mhzText(c.maxMhz),
              ...result(resultText(c)),
              c.net,
            ]),
            ...report.unusedClocks.map((name) => [name, "", "", "", "", ...result("Not in the design"), ""]),
          ],
          [1, 2, 3, 4],
        );
  return `${title}\n\n${resources}${clocks}\n`;
}
