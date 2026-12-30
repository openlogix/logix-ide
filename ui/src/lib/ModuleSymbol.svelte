<!--
  A module's symbol, for the Wizard dialog: a box with its name on top, its
  inputs on the left edge and its outputs (and inouts) on the right, a
  line each, buses drawn thicker with their range after the name. Labels
  never meet: the box is as wide as the longest input and the longest
  output, measured in the font they're drawn in, with a gap between; a
  symbol wider than its place scales down, labels and all. A port's
  comment is its hover text. Ports in groups are drawn in sections, one
  under the other, each with a thin line and the group's name at its top;
  ports before the first group, such as the clock, have neither.
-->
<script lang="ts">
  import type { ModulePort } from "./backend";

  let { name, ports }: { name: string; ports: ModulePort[] } = $props();

  const FONT_SIZE = 12;
  const ROW = 22; // Between two ports' lines.
  const STUB = 18; // A port's line outside the box.
  const PAD = 8; // Between a label and the box's edge.
  const GAP = 28; // At least between an input's label and an output's.
  const TOP = 30; // The name's band.
  const LINE = 6; // Above a section's line, and about as much below it.
  const HEADING = 15; // A section's name.
  const HEADING_SIZE = 11;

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

  const label = (p: ModulePort) => p.name + (p.range ?? "");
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
        ...ports.map((p) => (width(p.group ?? "") * HEADING_SIZE) / FONT_SIZE + 2 * PAD),
        96,
      ),
    ),
  );

  interface Section {
    name: string;
    /** Its line's y; none for the ports before the first group. */
    line: number | null;
    /** The y of its first row's top. */
    top: number;
    left: ModulePort[];
    right: ModulePort[];
  }
  const layout = $derived.by(() => {
    const sections: Section[] = [];
    let y = TOP;
    for (const group of new Set(ports.map((p) => p.group ?? ""))) {
      let line: number | null = null;
      if (group) {
        line = y + (sections.length ? LINE : 1); // Close under the name's band.
        y = line + LINE - 1 + HEADING;
      }
      const section: Section = {
        name: group,
        line,
        top: y,
        left: left.filter((p) => (p.group ?? "") === group),
        right: right.filter((p) => (p.group ?? "") === group),
      };
      sections.push(section);
      y += Math.max(section.left.length, section.right.length) * ROW;
    }
    return { sections, bottom: Math.max(y, TOP + ROW) };
  });
  const height = $derived(layout.bottom + 6);
  const svgW = $derived(box + 2 * STUB);
  const y = (s: Section, i: number) => s.top + i * ROW + ROW / 2;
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
  {#each layout.sections as s (s.name)}
    {#if s.line !== null}
      <line class="divider" x1={STUB} x2={STUB + box} y1={s.line} y2={s.line} />
      <text class="group" x={STUB + box / 2} y={s.top - 5} text-anchor="middle">{s.name}</text>
    {/if}
    {#each s.left as p, i (p.name)}
      <g>
        <title>{tip(p)}</title>
        <line class="pin" class:bus={!!p.range} x1="0" x2={STUB} y1={y(s, i)} y2={y(s, i)} />
        <text x={STUB + PAD} y={y(s, i) + 4}>{p.name}<tspan class="range">{p.range}</tspan></text>
      </g>
    {/each}
    {#each s.right as p, i (p.name)}
      <g>
        <title>{tip(p)}</title>
        <line class="pin" class:bus={!!p.range} x1={STUB + box} x2={svgW} y1={y(s, i)} y2={y(s, i)} />
        <text x={STUB + box - PAD} y={y(s, i) + 4} text-anchor="end"
          >{p.name}<tspan class="range">{p.range}</tspan></text
        >
        {#if p.direction === "inout"}
          <circle class="inout" cx={svgW - 3} cy={y(s, i)} r="2.5" />
        {/if}
      </g>
    {/each}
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
  .range,
  .group {
    fill: var(--muted);
  }
  .group {
    font-size: 11px;
    font-style: italic;
  }
  .divider {
    stroke: var(--accent);
    stroke-width: 1;
    stroke-opacity: 0.45;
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
