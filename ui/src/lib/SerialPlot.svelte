<!--
  The Serial Monitor's Plot view (the user's choice of the preview,
  2026-12-27): a curve for each number in the lines the board sends (plot.ts).
  Across is the line, not the time: over USB, lines arrive in bursts, which
  would bend the curves. The newest line is at the right end.
-->
<script lang="ts">
  import { curves, scaleMarks, type PlotPoint } from "./plot";

  interface Props {
    /** The newest points, at most `count`. */
    points: PlotPoint[];
    /** How many points the width shows. */
    count: number;
    paused: boolean;
  }
  let { points, count, paused }: Props = $props();

  /** The curves' colors, of the console's own (app.css), so they read well
   * in both themes, in the preview's order. */
  const COLORS = [3, 6, 5, 4, 2, 1, 8, 12].map((n) => `var(--ansi-${n})`);
  const RIGHT = 14;
  const TOP = 34;
  const BOTTOM = 24;

  let width = $state(0);
  let height = $state(0);
  /** Where the mouse points, in the plot; null when it's elsewhere. */
  let pointer = $state<number | null>(null);

  const shown = $derived(curves(points, COLORS.length));
  const marks = $derived.by(() => {
    let low = Infinity;
    let high = -Infinity;
    for (const c of shown) {
      for (const v of c.values) {
        if (v === undefined) continue;
        if (v < low) low = v;
        if (v > high) high = v;
      }
    }
    return scaleMarks(low, high, Math.min(6, Math.max(1, Math.floor((height - TOP - BOTTOM) / 36))));
  });
  // Room for the longest number of the scale.
  const left = $derived(Math.max(46, 18 + 7 * Math.max(...marks.map((m) => String(m).length))));
  const across = $derived(Math.max(1, width - left - RIGHT));
  const down = $derived(Math.max(1, height - TOP - BOTTOM));
  /** The place of the line that came `ago` lines before the newest. */
  const x = (ago: number) => left + across * (1 - ago / (count - 1));
  const y = (v: number) => height - BOTTOM - (down * (v - marks[0])) / (marks[marks.length - 1] - marks[0]);

  function path(values: (number | undefined)[]): string {
    let d = "";
    values.forEach((v, i) => {
      if (v === undefined) return;
      d += `${d ? "L" : "M"}${x(values.length - 1 - i).toFixed(1)} ${y(v).toFixed(1)}`;
    });
    // A single point shows too, as a dot (a line of no length, round ends).
    return d.includes("L") ? d : `${d}h0`;
  }

  /** The line pointed at: how many lines before the newest. */
  const pointed = $derived.by(() => {
    if (pointer === null || pointer < left - 6 || !points.length) return null;
    const ago = Math.round((1 - (pointer - left) / across) * (count - 1));
    return Math.min(points.length - 1, Math.max(0, ago));
  });
  function latest(values: (number | undefined)[]): number | undefined {
    for (let i = values.length - 1; i >= 0; i--) if (values[i] !== undefined) return values[i];
  }
  /** The values at the top: the pointed line's, or each name's latest. */
  const legend = $derived(
    shown.map((c, i) => ({
      name: c.name,
      color: COLORS[i],
      value: pointed === null ? latest(c.values) : c.values[c.values.length - 1 - pointed],
    })),
  );
  const DIVISIONS = 6;
  const agos = $derived(
    Array.from({ length: DIVISIONS + 1 }, (_, i) => Math.round((count * (DIVISIONS - i)) / DIVISIONS)),
  );
</script>

<div
  class="plot"
  role="img"
  aria-label={points.length ? `Plot of ${shown.map((c) => c.name).join(", ")}` : "Plot, with no numbers yet"}
  bind:clientWidth={width}
  bind:clientHeight={height}
  onpointermove={(e) => (pointer = e.clientX - e.currentTarget.getBoundingClientRect().left)}
  onpointerleave={() => (pointer = null)}
>
  {#if !points.length}
    <p class="empty">
      No numbers yet. The board sends a line for each point, such as <code>512</code>, <code>512 130</code> or
      <code>target:200 value:143</code>.
    </p>
  {:else}
    <div class="legend">
      {#each legend as l (l.name)}
        <span class="name"><i style:background={l.color}></i>{l.name} <b>{l.value ?? "–"}</b></span>
      {/each}
      {#if pointed !== null}
        <span class="ago">{pointed === 0 ? "latest point" : `${pointed} ${pointed === 1 ? "point" : "points"} ago`}</span>
      {/if}
    </div>
    <svg {width} {height}>
      {#each marks as m (m)}
        <line class="mark" x1={left} x2={width - RIGHT} y1={y(m)} y2={y(m)} />
        <text x={left - 8} y={y(m) + 4} text-anchor="end">{m}</text>
      {/each}
      {#each agos as ago, i (i)}
        <text
          x={left + (across * i) / DIVISIONS}
          y={height - 8}
          text-anchor={i === 0 ? "start" : i === DIVISIONS ? "end" : "middle"}
          >{ago === 0 ? (paused ? "paused" : "now") : i === 0 ? `-${ago} points` : `-${ago}`}</text
        >
      {/each}
      {#each shown as c, i (c.name)}
        <path class="curve" d={path(c.values)} stroke={COLORS[i]} />
      {/each}
      {#if pointed !== null}
        <line class="pointed" x1={x(pointed)} x2={x(pointed)} y1={TOP} y2={height - BOTTOM} />
        {#each legend as l (l.name)}
          {#if l.value !== undefined}<circle cx={x(pointed)} cy={y(l.value)} r="3.5" fill={l.color} />{/if}
        {/each}
      {/if}
    </svg>
  {/if}
</div>

<style>
  .plot {
    flex: 1;
    min-width: 0;
    min-height: 0;
    position: relative;
    overflow: hidden;
    font-size: 11px;
  }
  .empty {
    margin: 0;
    padding: 6px 12px;
    font-size: 12px;
    color: var(--muted);
  }
  svg {
    position: absolute;
    inset: 0;
  }
  .legend {
    position: absolute;
    z-index: 1;
    top: 8px;
    left: 14px;
    right: 14px;
    display: flex;
    gap: 22px;
    overflow: hidden;
    white-space: nowrap;
    font-size: 12px;
    pointer-events: none;
  }
  .name i {
    display: inline-block;
    width: 12px;
    height: 3px;
    margin-right: 6px;
    border-radius: 2px;
    vertical-align: middle;
  }
  /* The same room for short and long values, so the names stay in place. */
  .name b {
    display: inline-block;
    min-width: 3.5em;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .ago,
  text {
    color: var(--muted);
    fill: var(--muted);
  }
  text {
    font-variant-numeric: tabular-nums;
  }
  .mark {
    stroke: var(--border);
  }
  .pointed {
    stroke: var(--muted);
    stroke-dasharray: 3 3;
  }
  .curve {
    fill: none;
    stroke-width: 1.6;
    stroke-linejoin: round;
    stroke-linecap: round;
  }
</style>
