<!--
  A module's timing, for the Wizard dialog: a row per signal and a column per
  clock cycle, numbered on top, from the Wizard's own rows (run_wizard's
  timing). A cell with a 1 or a mark, such as #1 (the first number, or its
  result), stands out from a 0 and from an empty one, where the value
  doesn't matter. A row named clock, the first, has the cycles' own numbers,
  with "…" where the Wizard skips some. It scrolls sideways when it's wider
  than its place. Each number is at its slot's right end, where the rising
  clock edge that ends the cycle is (the user's choice, 2026-12-30).
-->
<script lang="ts">
  import type { WizardOutput } from "./backend";

  // name: the part of the module it's for, such as Send, if any.
  let { rows, name = "" }: { rows: NonNullable<WizardOutput["timing"]>; name?: string } = $props();
  const SKIPPED = "…";
  const CLOCK_HELP =
    "Each cycle ends with a rising clock edge. Inputs are read at that edge, and outputs change right after it.";
  const clock = $derived(rows[0]?.signal === "clock" ? rows[0].values : null);
  const signals = $derived(clock ? rows.slice(1) : rows);
  const cycles = $derived(
    clock ?? Array.from({ length: Math.max(0, ...rows.map((r) => r.values.length)) }, (_, i) => String(i + 1)),
  );
</script>

<div class="scroll">
  <table aria-label={name ? `Timing: ${name}` : "Timing"}>
    <thead>
      <tr>
        <th scope="row" title={CLOCK_HELP}>clock</th>
        {#each cycles as c, i (i)}<th scope="col" class:skipped={c === SKIPPED} title={CLOCK_HELP}>{c}</th>{/each}
      </tr>
    </thead>
    <tbody>
      {#each signals as r (r.signal)}
        <tr>
          <th scope="row">{r.signal}</th>
          {#each r.values as v, i (i)}<td class:on={v !== "" && v !== "0" && v !== SKIPPED} class:skipped={v === SKIPPED}>{v}</td>{/each}
        </tr>
      {/each}
    </tbody>
  </table>
</div>

<style>
  .scroll {
    overflow-x: auto;
  }
  table {
    border-collapse: separate;
    border-spacing: 2px 4px;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }
  th {
    font-weight: normal;
    color: var(--muted);
  }
  th[scope="row"] {
    padding-right: 10px;
    text-align: right;
    white-space: nowrap;
  }
  tbody th[scope="row"] {
    color: var(--fg);
  }
  th[scope="col"],
  td {
    min-width: 34px;
    height: 20px;
    padding: 0 4px;
    text-align: center;
    border-radius: 3px;
  }
  th[scope="col"]:not(.skipped) {
    padding-right: 1px;
    text-align: right;
  }
  td {
    color: var(--muted);
    background: color-mix(in srgb, var(--fg) 5%, var(--bg));
  }
  td.skipped {
    background: none;
  }
  td.on {
    color: var(--fg);
    background: color-mix(in srgb, var(--accent) 24%, var(--bg));
  }
</style>
