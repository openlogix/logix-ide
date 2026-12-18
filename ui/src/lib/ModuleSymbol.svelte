<!--
  A module's symbol, for the Wizard dialog: a box with its name on top, its
  inputs on the left edge and its outputs (and inouts) on the right, a
  line each, buses drawn thicker with their range after the name. Labels
  never meet: the box is as wide as the longest input and the longest
  output, measured in the font they're drawn in, with a gap between; a
  symbol wider than its place scales down, labels and all. A port's
  comment is its hover text.
-->
<script lang="ts">
  import type { ModulePort } from "./modulePorts";

  let { name, ports }: { name: string; ports: ModulePort[] } = $props();

  const FONT_SIZE = 12;
  const ROW = 22; // Between two ports' lines.
  const STUB = 18; // A port's line outside the box.
  const PAD = 8; // Between a label and the box's edge.
  const GAP = 28; // At least between an input's label and an output's.
  const TOP = 30; // The name's band.

  /** The labels' font, the page's own, to measure them as they're drawn. */
  let canvas: HTMLCanvasElement | null = null;
  function width(text: string, bold = false): number {
    const family = getComputedStyle(document.body).fontFamily || "sans-serif";
    canvas ??= document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return text.length * FONT_SIZE * 0.62; // No canvas (tests): a generous guess.
    ctx.font = `${bold ? "600 " : ""}${FONT_SIZE}px ${family}`;
    return ctx.measureText(text).width;
  }

  const label = (p: ModulePort) => p.name + p.range;
  /** A port's hover text, such as "input tx_data[7:0]: The byte to send".
   * One string: Svelte drops the space between two {expressions} in SVG. */
  function tip(p: ModulePort): string {
    return `${p.direction} ${label(p)}${p.comment ? `: ${p.comment}` : ""}`;
  }
  const left = $derived(ports.filter((p) => p.direction === "input"));
  const right = $derived(ports.filter((p) => p.direction !== "input"));
  const leftW = $derived(Math.max(0, ...left.map((p) => width(label(p)))));
  const rightW = $derived(Math.max(0, ...right.map((p) => width(label(p)))));
  const box = $derived(
    Math.ceil(
      Math.max(
        PAD + leftW + (left.length && right.length ? GAP : 0) + rightW + PAD,
        width(name, true) + 2 * PAD,
        96,
      ),
    ),
  );
  const rows = $derived(Math.max(left.length, right.length, 1));
  const height = $derived(TOP + rows * ROW + 6);
  const svgW = $derived(box + 2 * STUB);
  const y = (i: number) => TOP + i * ROW + ROW / 2;
</script>

<svg
  class="symbol"
  viewBox="0 0 {svgW} {height + 2}"
  width={svgW}
  role="img"
  aria-label="The module's ports"
  style="max-width: 100%; height: auto"
>
  <rect class="box" x={STUB} y="1" width={box} height={height} rx="6" />
  <text class="name" x={STUB + box / 2} y="20" text-anchor="middle">{name}</text>
  {#each left as p, i (p.name)}
    <g>
      <title>{tip(p)}</title>
      <line class="pin" class:bus={!!p.range} x1="0" x2={STUB} y1={y(i)} y2={y(i)} />
      <text x={STUB + PAD} y={y(i) + 4}>{p.name}<tspan class="range">{p.range}</tspan></text>
    </g>
  {/each}
  {#each right as p, i (p.name)}
    <g>
      <title>{tip(p)}</title>
      <line class="pin" class:bus={!!p.range} x1={STUB + box} x2={svgW} y1={y(i)} y2={y(i)} />
      <text x={STUB + box - PAD} y={y(i) + 4} text-anchor="end"
        >{p.name}<tspan class="range">{p.range}</tspan></text
      >
      {#if p.direction === "inout"}
        <circle class="inout" cx={svgW - 3} cy={y(i)} r="2.5" />
      {/if}
    </g>
  {/each}
</svg>

<style>
  .symbol {
    display: block;
    font-size: 12px;
    font-family: inherit;
  }
  .box {
    fill: color-mix(in srgb, var(--accent) 10%, var(--bg));
    stroke: var(--accent);
    stroke-width: 1.2;
  }
  .name {
    font-weight: 600;
    fill: var(--fg);
  }
  text {
    fill: var(--fg);
  }
  .range {
    fill: var(--muted);
  }
  .pin {
    stroke: var(--accent);
    stroke-width: 1.5;
  }
  .pin.bus {
    stroke-width: 4;
  }
  .inout {
    fill: var(--accent);
  }
</style>
