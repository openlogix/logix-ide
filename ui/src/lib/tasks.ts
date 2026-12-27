import type { Diagnostic, Task, TaskOutcome, UartPort } from "./backend";
import { BOARDS_FOLDER_NAME, isBoardFile, isHidden } from "./workingProject";

const VERB: Record<Task, { running: string; done: string; noun: string }> = {
  build: { running: "Building…", done: "Build succeeded", noun: "Build" },
  report: { running: "Building the report…", done: "Build succeeded", noun: "Build" },
  upload: { running: "Uploading…", done: "Upload succeeded", noun: "Upload" },
  debug: { running: "Uploading and starting the debugger…", done: "Debugger ready", noun: "Debug" },
  test: { running: "Running tests…", done: "Tests passed", noun: "Test" },
  simulate: {
    running: "Simulating…",
    done: "Simulation done",
    noun: "Simulation",
  },
  diagram: {
    running: "Preparing the diagram…",
    done: "Diagram ready",
    noun: "Diagram",
  },
};

/** What a build with Project Settings' Disable compression ends with (temporary, as the setting is). */
export const NOT_COMPRESSED =
  "Compression is disabled in Project Settings, so uploads take longer. This is only a fallback " +
  "for a board that doesn't support a compressed bitstream. If yours doesn't, please report it " +
  "to Open Logix: https://github.com/openlogix/logix-engine/issues";

export function runningText(task: Task): string {
  return VERB[task].running;
}

/** Where a diagnostic points, e.g. "main.v:12", or "" if nowhere. */
export function location(d: Diagnostic): string {
  if (!d.file) return "";
  return d.line ? `${d.file}:${d.line}` : d.file;
}

/** The status line after a build or upload. */
export function outcomeText(task: Task, outcome: TaskOutcome): string {
  const errors = outcome.diagnostics.filter((d) => d.severity === "error");
  const warnings = outcome.diagnostics.length - errors.length;
  const time = `${outcome.seconds.toFixed(1)} s`;
  if (outcome.cancelled) return `${VERB[task].noun} stopped.`;
  if (outcome.ok) {
    const w = warnings > 0 ? `, ${plural(warnings, "warning")}` : "";
    if (task === "test") {
      const n = plural(outcome.testbenches.length, "testbench", "testbenches");
      return `${VERB.test.done} (${n}) in ${time}${w}.`;
    }
    if (task === "simulate") {
      return `${VERB.simulate.done} in ${time}. The Waveforms window shows the signals.`;
    }
    if (task === "diagram") return `${VERB.diagram.done} in ${time}.`;
    if (task === "debug") {
      return `${VERB.debug.done} in ${time}${w}. The Debugger window shows the nets.`;
    }
    // The engine's one-line report, as it words it ("Uses 0.4% of …").
    const summary = outcome.report?.summaryLine ?? "";
    return `${VERB[task].done} in ${time}${w}.${summary ? ` ${summary}` : ""}`;
  }
  const first = errors[0];
  if (!first) return `${VERB[task].noun} failed. See the output below.`;
  // The output above already lists the file's problems at its full path.
  // No count: the engine may stop before finding them all.
  // A board file, `boards/<id>.json`, or by its full path in a saved project.
  const file = first.file ?? "";
  if (isBoardFile(file)) {
    return `${VERB[task].noun} failed: the project's ${BOARDS_FOLDER_NAME} has problems.`;
  }
  // A located error is the tool's own line, already in the output just
  // above: repeated here it read twice (the user's choice, 2026-11-07).
  // One without a location (such as "No Alhambra II is connected. …")
  // shows only here.
  // So is one in a file that isn't a tab (debug.toml, a waveform view):
  // the editor can't show it there, so the status gives it in full, such
  // as "Debug failed: debug.toml:4: Two watch entries are named …".
  const hidden = isHidden(file.split(/[\\/]/).pop() ?? "");
  if (hidden && first.line) {
    return `${VERB[task].noun} failed: ${location(first)}: ${first.message}`;
  }
  const located = Boolean(first.file && first.line);
  // A failing testbench is still simulated: its waveform shows the problem.
  if (task === "simulate" && outcome.testbenches.length > 0) {
    return located
      ? "The testbench failed. The Waveforms window shows where."
      : `The testbench failed (the Waveforms window shows where): ${first.message}`;
  }
  return located
    ? `${VERB[task].noun} failed.`
    : `${VERB[task].noun} failed: ${first.message}`;
}

/** The first error (or else warning) that points into a file. */
export function firstLocated(diags: Diagnostic[]): Diagnostic | null {
  const located = diags.filter((d) => d.file && d.line);
  return (
    located.find((d) => d.severity === "error") ?? located[0] ?? null
  );
}

/** Diagnostics grouped by file (ones without a file are left out). */
export function byFile(diags: Diagnostic[]): Map<string, Diagnostic[]> {
  const map = new Map<string, Diagnostic[]>();
  for (const d of diags) {
    if (!d.file) continue;
    const list = map.get(d.file) ?? [];
    list.push(d);
    map.set(d.file, list);
  }
  return map;
}

/** Console lines listing each testbench's result after a test run. */
export function testbenchLines(outcome: TaskOutcome): string[] {
  return outcome.testbenches.map(
    (t) => `${t.passed ? "✓" : "✗"} ${t.name} ${t.passed ? "passed" : "failed"}`,
  );
}

function plural(n: number, word: string, many = `${word}s`): string {
  return `${n} ${n === 1 ? word : many}`;
}

/**
 * Debug's settings, reopened after Logix Engine refused a debug build whose
 * design uses the debugger's UART ("choose_debug_uart"): the pins and the
 * ports on them, and the two ways out, in short.
 */
export function debugUartNotice(ports: UartPort[]): string {
  const placed = ports.map((p) => (p.pin ? `${p.role ? `${p.role} ` : ""}pin ${p.pin} (${p.port})` : p.port));
  const list = placed.length <= 1 ? (placed[0] ?? "") : `${placed.slice(0, -1).join(", ")} and ${placed[placed.length - 1]}`;
  const what = list ? `: ${list}` : "";
  return `The debugger's UART pins are already used by the design${what}. Remove ${ports.length === 1 ? "this port" : "these ports"} from the design, or choose another UART below.`;
}
