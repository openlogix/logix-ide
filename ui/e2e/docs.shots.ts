// Screenshots for the user documentation (docs/images). Not a test: run
// with `npm run docs:screenshots` after UI changes, and check the images.
import { expect, test, type Locator, type Page } from "@playwright/test";

// Relative to the repo root, where npm runs the tests.
const IMAGES = "docs/images";

const menu = (page: Page, id: string) =>
  page.evaluate(
    (id) => (window as unknown as { __fake: { menu: (id: string) => void } }).__fake.menu(id),
    id,
  );

/** Starts Logix IDE with the Alhambra II blinky, as after "choose your board". */
async function startWithBoard(page: Page, query = "") {
  await page.goto(`/${query}`);
  await expect(page.locator(".console")).toContainText("Ready.");
  await openBlinky(page);
}

/** Opens the iCESugar v1.5 blinky from the start screen's Examples…. */
async function openBlinky(page: Page) {
  await expect(page.locator(".board-button")).toHaveText(/iCESugar v1\.5/);
  await page.getByRole("button", { name: "Examples…" }).click();
  const examples = page.getByRole("dialog", { name: "Examples" });
  await examples.getByRole("button", { name: /^blinky/ }).click();
  await examples.getByRole("button", { name: "New Project" }).click();
  await expect(page.locator(".tab", { hasText: "pinout.pcf" })).toBeVisible();
  // The board is plugged in, as when following the tutorial.
  await page.evaluate(() => {
    const w = window as unknown as { __fake: { connected: unknown[] } };
    w.__fake.connected = [
      {
        id: "usb:1-1.4.2:1d50:602b:07000001004300413100001056313032a5a5a5a500000000",
        name: "DAPLink CMSIS-DAP",
        serial: "07000001004300413100001056313032a5a5a5a500000000",
        boards: [{ board: "icesugar-1-5", level: "strong", variants: [{}] }],
      },
    ];
    window.dispatchEvent(new Event("focus"));
  });
  await expect(page.locator(".board-link")).toHaveText("Detected");
}

async function verify(page: Page, expected: RegExp) {
  await page.getByTitle(/^Verify/).click();
  await expect(page.locator(".status-text")).toHaveText(expected);
}

async function shot(page: Page, name: string) {
  // Let scrolling and fonts settle.
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${IMAGES}/${name}.png` });
}

test("the start screen", async ({ page }) => {
  await page.goto("/?recents=/Users/you/Documents/OpenLogix/IDE/counter,/Users/you/Documents/OpenLogix/IDE/uart");
  await expect(page.locator(".console")).toContainText("Ready.");
  await expect(page.getByLabel("Start")).toContainText("counter");
  await shot(page, "start");
});

test("the board picker", async ({ page }) => {
  // Three boards picked earlier, from the start screen: Recently used.
  await page.goto("/");
  await expect(page.locator(".console")).toContainText("Ready.");
  const button = page.locator(".board-button");
  for (const name of ["Arty A7-35T", "iCEBreaker", "iCESugar v1.5"]) {
    await button.click();
    await page.getByRole("combobox").fill(name);
    await page.getByRole("option", { name }).first().click();
    await page.getByRole("dialog", { name: "Examples" }).getByRole("button", { name: "Cancel" }).click();
    await expect(button).toContainText(name);
  }
  await openBlinky(page);
  await button.click();
  const list = page.getByRole("listbox");
  const group = (label: string) => list.locator(".group", { hasText: label });
  await expect(group("Recently used")).toContainText("3");
  await list.evaluate((e) => (e.scrollTop = 0));
  await shot(page, "boards");
  // Without the code and the output, cut off behind the list.
  await page.addStyleTag({ content: "main.editor, .console { visibility: hidden; }" });
  const panel = page.locator(".picker .panel");
  const area = (await panel.boundingBox())!;
  const link = (await page.locator(".board-link").boundingBox())!;
  const x = area.x - 12;
  await numbered(page, "boards", [
    [button, "above"],
    [page.locator(".board-link"), "above"],
    [panel.getByRole("combobox"), "end"],
    [group("Recently used"), [0.6, 0.5], { x: 3 }],
    [group("Lattice iCE40"), [0.6, 0.5], { x: 3 }],
  ], { x, y: 0, width: Math.max(area.x + area.width, link.x + link.width) + 16 - x, height: area.y + area.height + 16 }, 20);
});

test("main window after Verify", async ({ page }) => {
  await startWithBoard(page);
  await verify(page, /^Build succeeded/);
  await shot(page, "main");
});

/**
 * A part of a numbered picture: its element, and where its number goes: above
 * the picture, with a line down to the part, or on the picture, just before or
 * after the part, after its text (a part wider than its text), inside its
 * right end or its top right corner, or at a place in it, as fractions of its
 * width and height. Then, to line numbers up in a column or a row, the number
 * whose own `x` or `y` it takes: `{ x: 1 }` is number 1's column. Keep numbers
 * off the text.
 */
type Part = [Locator, "above" | "before" | "after" | "text" | "end" | "corner" | [number, number], { x?: number; y?: number }?];

/**
 * A picture with a number on each part, for the numbered list that follows it
 * in the docs (`.numbered` in docs/stylesheets/extra.css): keep the parts and
 * the list in the same order. The numbers are placed from the real elements,
 * so they follow UI changes. `crop` keeps only that part of the page, an
 * element or a box. `shown` is the picture's width on its docs page, in rem,
 * when it's narrower than the text column (its `width` in the page's text).
 * All numbers show at the same size there, the main window's (the user's
 * request, 2026-12-27): the page scales each picture to its width, so a
 * smaller window's numbers are drawn smaller.
 */
const COLUMN = 34.4;
type Box = { x: number; y: number; width: number; height: number };
async function numbered(page: Page, name: string, parts: Part[], crop?: Locator | Box, shown = COLUMN) {
  await page.mouse.move(0, 0);
  await page.waitForTimeout(300);
  const view = page.viewportSize()!;
  // Not boundingBox(), which is off for SVG text (WebKit).
  const box = (l: Locator) =>
    l.first().evaluate((e) => {
      const { x, y, width, height } = e.getBoundingClientRect();
      return { x, y, width, height };
    });
  const textEnd = (l: Locator) =>
    l.first().evaluate((e) => {
      const range = document.createRange();
      range.selectNodeContents(e);
      return range.getBoundingClientRect().right;
    });
  const clip = crop ? ("x" in crop ? crop : await box(crop)) : { x: 0, y: 0, width: view.width, height: view.height };
  // The numbers' scale: 1 for the main window, 1100 px wide.
  const k = (clip.width / 1100) * (COLUMN / shown);
  // The space above the picture, for the numbers there.
  const strip = parts.some(([, side]) => side === "above") ? Math.round(54 * k) : 0;
  const spots: { x: number; y: number; top: number }[] = [];
  for (const [part, side] of parts) {
    const b = await box(part);
    const [left, top] = [b.x - clip.x, b.y - clip.y + strip];
    const middle = top + b.height / 2;
    const [x, y] = Array.isArray(side)
      ? [left + b.width * side[0], top + b.height * side[1]]
      : {
          above: [left + b.width / 2, 20 * k],
          before: [left - 18 * k, middle],
          after: [left + b.width + 18 * k, middle],
          text: [side === "text" ? (await textEnd(part)) - clip.x + 18 * k : 0, middle],
          end: [left + b.width - 40, middle],
          corner: [left + b.width - 40, top + 24],
        }[side];
    spots.push({ x, y, top });
  }
  let marks = "";
  for (const [n, [, side, line]] of parts.entries()) {
    const { top } = spots[n];
    const x = spots[(line?.x ?? n + 1) - 1].x;
    const y = spots[(line?.y ?? n + 1) - 1].y;
    if (side === "above") marks += `<i style="left:${x}px;top:${y}px;height:${top - y}px"></i>`;
    marks += `<b style="left:${x}px;top:${y}px">${n + 1}</b>`;
  }
  const image = (await page.screenshot({ clip })).toString("base64");
  const sheet = await page.context().newPage();
  await sheet.setViewportSize({ width: Math.round(clip.width), height: Math.round(clip.height) + strip });
  await sheet.setContent(
    `<style>
      body { margin: 0; background: #f3f4f6; }
      img { position: absolute; left: 0; top: ${strip}px; width: ${clip.width}px; }
      b, i { position: absolute; transform: translateX(-50%); }
      b { width: ${28 * k}px; height: ${28 * k}px; margin-top: ${-14 * k}px; border-radius: 50%;
          background: #c2410c; color: #fff; font: 700 ${17 * k}px/${28 * k}px system-ui;
          text-align: center; box-shadow: 0 0 0 ${2 * k}px #fff; }
      i { width: ${2 * k}px; background: #c2410c; }
    </style><img src="data:image/png;base64,${image}">${marks}`,
  );
  await shot(sheet, `${name}-numbered`);
  await sheet.close();
}

test("the window, numbered", async ({ page }) => {
  await startWithBoard(page);
  await verify(page, /^Build succeeded/);
  await numbered(page, "main", [
    [page.getByTitle(/^Verify/), "above"],
    [page.getByTitle(/^Upload:/), "above"],
    [page.getByTitle(/^Debug:/), "above"],
    [page.getByTitle(/^Add a Wizard module/), "above"],
    [page.getByTitle(/^Run tests/), "above"],
    [page.getByTitle(/^Simulate/), "above"],
    [page.getByTitle(/^Stop/), "above"],
    [page.locator(".board-button"), "above"],
    [page.locator(".board-explorer"), "above"],
    [page.getByTitle(/Click to change how the board is programmed/), "above"],
    [page.locator(".board-link"), "above"],
    [page.locator(".toolbar").getByRole("button", { name: "Help", exact: true }), "above"],
    [page.locator(".tab-add"), "after"],
    [page.locator("main.editor"), "end", { x: 17 }],
    [page.locator(".console"), "end", { x: 17 }],
    [page.getByRole("tab", { name: "Serial Monitor" }), "after"],
    [page.locator(".status-text"), "end"],
  ]);
});

test("the Debugger, numbered", async ({ page }) => {
  // Logix Engine's debug panel (fixtures/debug-panel.html) as the Debugger
  // window shows it for the iCESugar v1.5's debugger-demo, whose nets' values
  // are worked out here as the design does: a fade up and down, 30 seconds
  // of it on a clock that runs fast.
  await page.setViewportSize({ width: 1100, height: 690 });
  await page.clock.install({ time: new Date("2026-12-01T10:00:00") });
  await page.addInitScript(() => {
    const port = "/dev/cu.usbmodem114202";
    const net = (name: string, width: number, format: string, color?: string) => ({ name, net: name, width, format, color });
    const watch = [
      net("main.speed", 8, "dec", "purple"),
      net("main.level", 8, "dec", "green"),
      net("main.brightness", 8, "dec", "blue"),
      net("main.direction", 1, "bin", "orange"),
    ];
    const drive = [
      net("main.pwm", 1, "bin"),
      net("main.brightness", 8, "dec", "blue"),
      net("main.speed", 8, "dec", "purple"),
      net("main.reverse", 1, "bin"),
    ].map((d) => ({ ...d, driven: false, bits: "0".repeat(d.width) }));
    const state = () => {
      const t = (Date.now() / 3000) % 2;
      const level = Math.round(255 * (t < 1 ? t : 2 - t));
      const values = [22, level, (level * level) >> 8, t < 1 ? 0 : 1];
      return {
        info: {
          session: "s", build_id: "b", board: "iCESugar v1.5", port, verified: true, watch, drive,
          panel: { refresh_ms: 100, window_s: 30 },
        },
        values: watch.map((w, i) => ({ name: w.name, bits: values[i].toString(2).padStart(w.width, "0") })),
      };
    };
    window.fetch = async (url) => {
      const path = String(url);
      const body = path.startsWith("/api/state") ? state()
        : path.startsWith("/api/sessions") ? { sessions: ["s"] }
        : path.startsWith("/api/ports") ? { ports: [{ port, description: "" }] }
        : { name: "Logix Engine" };
      return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });
    };
    Object.assign(window, { logixHost: { version: 1, features: ["chooseNets", "openHelp"], chooseNets: () => {}, openHelp: () => {} } });
  });
  await page.goto("/e2e/fixtures/debug-panel.html");
  await expect(page.locator("#drive tbody tr")).toHaveCount(4);
  await page.clock.runFor(31_000);
  await expect(page.locator("#status")).toHaveText("Live");
  await numbered(page, "debugger", [
    [page.locator("#status"), "above"],
    [page.locator("#refresh"), "above"],
    [page.locator("#choose-nets"), "above"],
    [page.locator("#port"), "above"],
    [page.locator("#help"), "above"],
    [page.locator("#section-drive summary"), "after", { x: 9 }],
    [page.locator("#plot-clear"), "after"],
    [page.locator("#plot-card"), [0.5, 0.055], { x: 7 }],
    [page.locator("#section-test-point summary"), "after"],
  ]);
});

test("choosing the nets to debug, numbered", async ({ page }) => {
  // The debugger-demo example's nets, as Logix Engine lists them.
  await page.setViewportSize({ width: 1100, height: 860 });
  await startWithBoard(page);
  await page.evaluate(() => {
    const port = "It is a port of the top module: debug files can watch it, but drive internal nets only.";
    const inside = (path: string, width: number) => ({ path, width, kind: "internal", can_watch: true, can_drive: true });
    (window as unknown as { __fake: { debugNets: unknown[] } }).__fake.debugNets = [
      { path: "main.clk", width: 1, kind: "input", can_watch: true, can_drive: false, pin: "35", clock_mhz: 12, why_not: port },
      inside("main.brightness", 8),
      inside("main.direction", 1),
      inside("main.level", 8),
      inside("main.pwm", 1),
      inside("main.reverse", 1),
      inside("main.speed", 8),
    ];
  });
  await page.getByTitle(/^Debug:/).click();
  const picker = page.getByRole("dialog", { name: "Choose the Nets to Debug" });
  const all = picker.getByLabel("All nets", { exact: true });
  await all.getByLabel("Watch main.level", { exact: true }).check();
  await all.getByLabel("Drive main.speed", { exact: true }).check();
  await all.getByLabel("Test point main.pwm", { exact: true }).check();
  const chosen = picker.getByLabel("Chosen nets", { exact: true });
  await chosen.getByLabel("Test point main.pwm bit 0 pin", { exact: true }).fill("10");
  await page.keyboard.press("Enter");
  await picker.getByRole("heading", { name: "Debug which nets?" }).click();
  await expect(chosen.getByLabel("Test point main.pwm pins")).toHaveText("10");
  await numbered(page, "debug-nets", [
    [picker.getByLabel("Debugger settings", { exact: true }), "end", { x: 7 }],
    [chosen.getByRole("button", { name: "Chosen Nets" }), "after"],
    [chosen.getByLabel("Drive main.level", { exact: true }), "after"],
    [chosen.getByLabel("Watch main.level", { exact: true }), "after"],
    [chosen.getByLabel("Test point main.level", { exact: true }), "after"],
    [all.getByRole("button", { name: "All Nets" }), "after", { x: 2 }],
    [all.getByLabel("Filter nets"), "end"],
    [picker.getByRole("button", { name: "Cancel" }), "before"],
  ], picker);
});

test("the build report", async ({ page }) => {
  await startWithBoard(page);
  await verify(page, /^Build succeeded/);
  await menu(page, "build-report");
  const dialog = page.getByRole("dialog", { name: "Board Utilization" });
  await expect(dialog).toBeVisible();
  await shot(page, "board-utilization");
  await numbered(page, "board-utilization", [
    [dialog.locator(".tools label"), "after"],
    [dialog.getByLabel("Filter resources"), "end", { y: 1 }],
    [dialog.locator(".resources thead"), "end", { x: 2 }],
    [dialog.getByRole("button", { name: "Set clock targets" }), "after", { x: 1 }],
    [dialog.locator(".clocks thead"), [0.16, 0.5], { x: 6 }],
    [dialog.getByRole("button", { name: "Copy" }), "before"],
  ], dialog);
});

test("the project settings", async ({ page }) => {
  // Tall enough for all of them, with the window's own limit off (below).
  await page.setViewportSize({ width: 1100, height: 1040 });
  await startWithBoard(page);
  await verify(page, /^Build succeeded/);
  await menu(page, "project-settings");
  const dialog = page.getByRole("dialog", { name: "Project Settings" });
  await dialog.getByLabel("Check clock speeds").check();
  await dialog.getByRole("button", { name: "+ Add a macro" }).click();
  await dialog.getByLabel("Macro name").fill("ON_MS");
  await dialog.getByLabel("Macro value").fill("200");
  await dialog.getByRole("button", { name: "+ Add a macro" }).click();
  await dialog.getByLabel("Macro name").nth(1).fill("OFF_MS");
  await dialog.getByLabel("Macro value").nth(1).fill("800");
  await dialog.getByRole("heading", { name: "Project Settings" }).click();
  const check = (label: string) => dialog.locator(".check", { hasText: label });
  await dialog.evaluate((e) => ((e as HTMLElement).style.maxHeight = "none"));
  await numbered(page, "project-settings", [
    [check("Check clock speeds"), "end"],
    [dialog.getByLabel("Clocks").getByText("Target speed", { exact: true }), [0.62, 0.5]],
    [dialog.getByLabel("Clocks").getByText("Margin", { exact: true }), [0.62, 0.5], { y: 2 }],
    [dialog.getByLabel("Clocks").getByText("With margin", { exact: true }), [0.2, 0.5], { y: 2 }],
    [check("Treat warnings as errors"), "end"],
    [check("Use DSP blocks"), "end"],
    [check("Verbose synthesis"), "end"],
    [check("Verbose place and route"), "end"],
    [dialog.locator(".style label").last(), "after", { x: 1 }],
    [dialog.getByRole("heading", { name: "Macros" }), "text", { x: 1 }],
  ], dialog);
});

test("an error marked in the editor", async ({ page }) => {
  await startWithBoard(page);
  // Remove the ";" at the end of "reg [N-1:0] counter = {N{1'b0}};".
  await page.locator(".cm-line", { hasText: "reg [N-1:0] counter = {N{1'b0}};" }).click();
  await page.keyboard.press("End");
  await page.keyboard.press("Backspace");
  await verify(page, /^Build failed/);
  await page.locator(".cm-lintRange-error").hover();
  await expect(page.locator(".cm-tooltip-lint")).toBeVisible();
  await shot(page, "error");
});

test("examples", async ({ page }) => {
  await startWithBoard(page);
  await menu(page, "examples");
  const dialog = page.getByRole("dialog", { name: "Examples" });
  await dialog.getByText("blinky", { exact: true }).click();
  await shot(page, "examples");
  await numbered(page, "examples", [
    [dialog.getByPlaceholder("Search boards and examples"), "end"],
    [dialog.getByLabel("Boards", { exact: true }), [0.6, 0.035]],
    [dialog.getByLabel("Examples", { exact: true }), "corner", { x: 1, y: 2 }],
    [dialog.getByRole("button", { name: "New Project" }), [1, 0]],
  ], dialog);
});

test("run tests", async ({ page }) => {
  await startWithBoard(page);
  await page.getByTitle(/^Run tests/).click();
  await expect(page.locator(".status-text")).toContainText("Tests passed");
  await shot(page, "tests");
});

test("diagram", async ({ page }) => {
  // The Diagram window shows Logix Engine's page, captured for the blinky
  // design (fixtures/diagram.html), at the window's size.
  await page.setViewportSize({ width: 1000, height: 640 });
  // As in Logix IDE, which offers its docs: the page then has a ?.
  await page.addInitScript(() => {
    Object.assign(window, { logixHost: { version: 1, features: ["openHelp"], openHelp: () => {} } });
  });
  await page.goto("/e2e/fixtures/diagram.html");
  await expect(page.locator("svg.logix-diagram")).toBeVisible();
  await shot(page, "diagram");
  const text = (t: RegExp) => page.locator("svg.logix-diagram text", { hasText: t });
  await numbered(page, "diagram", [
    [page.locator("#crumbs"), "above"],
    [page.locator("#fit"), "above"],
    [page.locator("#findBtn"), "above"],
    [page.locator("#exportBtn"), "above"],
    [page.locator("#keysBtn"), "above"],
    [page.locator("#helpBtn"), "above"],
    [page.locator("[data-pin=clk] .nodelabel"), "after"],
    [page.locator(".cat-reg .nodelabel"), "after", { y: 7 }],
    [page.locator("[data-kind=split]"), [0.5, -0.5], { y: 7 }],
    [text(/^24$/), "after"],
    [page.locator("[data-label=l0]"), "before"],
    [page.locator(".cat-fpga"), [0.5, 0.5]],
  ]);
});

test("waveforms", async ({ page }) => {
  // The Waveforms window shows Logix Engine's waveform viewer, captured for
  // the blinky testbench (fixtures/waveforms.html), at the window's size:
  // the testbench's signals, the design's counter and green_on added, and
  // the cursor on one of the LED's changes.
  await page.setViewportSize({ width: 1100, height: 640 });
  // As in Logix IDE, which offers its docs: the page then has a ?.
  await page.addInitScript(() => {
    Object.assign(window, { logixHost: { version: 1, features: ["openHelp"], openHelp: () => {} } });
  });
  await page.goto("/e2e/fixtures/waveforms.html?theme=light");
  await expect(page.locator(".nrow")).toHaveCount(2);
  await page.locator(".scope-h", { hasText: "dut" }).click();
  await page.locator('.var[data-path="main_tb.dut.counter"] .chk').click();
  await page.locator('.var[data-path="main_tb.dut.green_on"] .chk').click();
  const box = (await page.locator("#waves").boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.62, box.y + 45);
  await page.mouse.move(box.x + box.width * 0.62, box.y + 200);
  await shot(page, "waveforms");
  await numbered(page, "waveforms", [
    [page.locator("#sideBtn"), "above"],
    [page.locator("#undoBtn"), "above"],
    [page.locator("#zoomIn"), "above"],
    [page.locator("#nextEdge"), "above"],
    [page.locator("#setMarker"), "above"],
    [page.locator("#tbTime"), "above"],
    [page.locator("#imageBtn"), "above"],
    [page.locator("#settingsBtn"), "above"],
    [page.locator("#keysBtn"), "above"],
    [page.locator("#helpBtn"), "above"],
    [page.locator("#browser"), "corner"],
    [page.locator("#names"), [0.8, 0.86]],
    [page.locator("#vals"), [0.35, 0.86], { y: 12 }],
    [page.locator("#waves"), [0.12, 0.82], { y: 12 }],
    [page.locator("#status"), "end"],
  ]);
});

test("settings", async ({ page }) => {
  await startWithBoard(page);
  await menu(page, "settings");
  const dialog = page.getByRole("dialog", { name: "Settings" });
  await expect(dialog).toBeVisible();
  const check = (label: string) => dialog.locator(".check", { hasText: label });
  await numbered(page, "settings", [
    [dialog.getByLabel("Projects folder location:"), "end"],
    [dialog.getByLabel("Editor font size:"), "after", { x: 1 }],
    [dialog.locator(".control", { hasText: "Automatic" }).getByText("%"), "after", { x: 1 }],
    [dialog.getByLabel("Theme:"), "after", { x: 1 }],
    [dialog.getByLabel("Show the output:"), "after", { x: 1 }],
    [check("Save changes automatically"), "after", { x: 1 }],
    [check("Show lint warnings on Verify"), "after", { x: 1 }],
    [check("Check code while typing"), "after", { x: 1 }],
    [check("Show info when hovering"), "after", { x: 1 }],
  ], dialog);
});

// The canonical board, an iCESugar v1.5, with the USB names captured from a
// real one.
test("connected devices", async ({ page }) => {
  await startWithBoard(page);
  await menu(page, "devices");
  const dialog = page.getByRole("dialog", { name: "Connected Devices" });
  await expect(dialog).toContainText("DAPLink CMSIS-DAP (MuseLab, 1d50:602b)");
  await shot(page, "devices");
  await numbered(page, "devices", [
    [dialog.getByRole("button", { name: "Refresh" }), "before"],
    [dialog.locator(".device-toggle"), "text"],
    [dialog.getByRole("button", { name: "USB values" }), "text", { x: 2 }],
    [dialog.getByRole("button", { name: /^Matching boards/ }), "text", { x: 2 }],
    [dialog.getByRole("button", { name: "Copy" }), "before"],
  ], dialog);
});

test("serial monitor", async ({ page }) => {
  await startWithBoard(page);
  // The serial example, whose greeting the monitor shows below.
  await menu(page, "examples");
  const examples = page.getByRole("dialog", { name: "Examples" });
  await examples.getByRole("button", { name: /^serial(?!-debug)/ }).click();
  await examples.getByRole("button", { name: "New Project" }).click();
  await expect(page.locator(".tab", { hasText: "wizards.sv" })).toBeVisible();
  await menu(page, "serial-monitor");
  const monitor = page.getByRole("log", { name: "Serial Monitor output" });
  await expect(monitor).toContainText("Opened");
  // What the serial example sends, and an echo of what was typed.
  await page.evaluate(() => {
    const f = (window as unknown as { __fake: { serialReceive: (t: string) => void } }).__fake;
    f.serialReceive("Hello from your FPGA board\r\nHello from your FPGA board\r\nhi\r\nHello from your FPGA board\r\n");
  });
  await expect(monitor.locator(".line").nth(-2)).toHaveText("Hello from your FPGA board");
  // In its default mode, each key sent as it's typed.
  await expect(page.getByRole("textbox", { name: "Keys to send" })).toBeVisible();
  const check = (label: string) => page.locator(".monitor .check", { hasText: label });
  await numbered(page, "serial-monitor", [
    [page.getByLabel("Serial port"), "above"],
    [page.getByLabel("Baud rate"), "above"],
    [page.getByRole("switch", { name: "Connection" }), "above"],
    [page.getByRole("group", { name: "Show what arrives as" }), "above"],
    [check("Local echo"), "above"],
    [check("Timestamps"), "above"],
    [check("Line buffer"), "above"],
    [page.getByLabel("Line ending"), "above"],
    [monitor, [0.5, 0.5]],
  ], page.locator(".monitor"));
});

test("serial monitor in hex", async ({ page }) => {
  // Room for a few lines.
  await page.addInitScript(() => localStorage.setItem("logix.consoleHeight", "240"));
  await startWithBoard(page);
  await menu(page, "serial-monitor");
  const monitor = page.getByRole("log", { name: "Serial Monitor output" });
  await expect(monitor).toContainText("Opened");
  await page.getByRole("button", { name: "Hex", exact: true }).click();
  await page.getByRole("checkbox", { name: "Local echo" }).check();
  const receive = (bytes: number[]) =>
    page.evaluate((b) => {
      const f = (window as unknown as { __fake: { serialReceiveBytes: (b: number[]) => void } }).__fake;
      f.serialReceiveBytes(b);
    }, bytes);
  for (const packet of [
    [0xaa, 0x55, 0x01, 0x00, 0xe7, 0x00, 0x19],
    [0xaa, 0x55, 0x02, 0x00, 0xe8, 0x00, 0x15],
  ]) {
    await page.waitForTimeout(100);
    await receive(packet);
  }
  const bar = page.getByRole("textbox", { name: "Bytes to send, in hex" });
  await bar.click();
  await page.keyboard.type("41 0D FF");
  await page.keyboard.press("Enter");
  await expect(monitor.locator(".line.hex")).toHaveCount(4);
  await page.keyboard.type("AA 55 10");
  await page.locator(".monitor").screenshot({ path: `${IMAGES}/serial-monitor-hex.png` });
});

test("serial monitor's plot", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("logix.consoleHeight", "300"));
  await startWithBoard(page);
  await menu(page, "serial-monitor");
  await expect(page.getByRole("log", { name: "Serial Monitor output" })).toContainText("Opened");
  await page.getByRole("button", { name: "Plot", exact: true }).click();
  // What the serial-plot example sends: a target that jumps every 100 lines,
  // and a value that goes 1/16 of the way to it at each line.
  const three = (n: number) => String(Math.round(n)).padStart(3, "0");
  let text = "\r\n";
  let value = 50;
  for (let i = 0; i < 380; i++) {
    const target = Math.floor(i / 100) % 2 ? 50 : 200;
    text += `target:${three(target)} value:${three(value)}\r\n`;
    value += (target - value) / 16;
  }
  await page.evaluate((t) => {
    (window as unknown as { __fake: { serialReceive: (t: string) => void } }).__fake.serialReceive(t);
  }, text);
  const plot = page.locator(".plot");
  await expect(plot.locator("path")).toHaveCount(2);
  const box = (await plot.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.42, box.y + box.height / 2);
  await expect(plot).toContainText("points ago");
  await page.locator(".monitor").screenshot({ path: `${IMAGES}/serial-monitor-plot.png` });
});

test("Find, numbered", async ({ page }) => {
  await startWithBoard(page);
  await menu(page, "replace-in-files");
  await page.getByLabel("Text to find").fill("clk");
  await page.getByRole("button", { name: "Whole word" }).click();
  await page.getByLabel("Replace with").fill("clock");
  const found = page.getByRole("region", { name: "Matches" });
  await expect(found.locator("ins").first()).toHaveText("clock");
  await numbered(page, "find", [
    [page.getByRole("button", { name: "Toggle Replace" }), "above"],
    [page.getByLabel("Text to find"), "above"],
    // For its three buttons: they're too close for one each.
    [page.getByRole("button", { name: "Whole word" }), "above"],
    // For both arrows.
    [page.locator(".search .steps"), "above"],
    [page.getByRole("group", { name: "Where to find" }), "above"],
    [page.getByLabel("Replace with"), "end"],
    // For the row's three buttons.
    [page.getByRole("button", { name: "Undo" }), "after"],
    [found, [0.6, 0.4]],
  ], page.locator(".search"));
});

test("Rename", async ({ page }) => {
  await startWithBoard(page);
  // On the clk of the clocked block, in the middle of the code.
  const at = await page.locator(".cm-line", { hasText: "posedge clk" }).first().evaluate((line) => {
    const walk = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    while (walk.nextNode()) {
      const i = (walk.currentNode as Text).data.search(/\bclk\b/);
      if (i < 0) continue;
      range.setStart(walk.currentNode, i);
      range.setEnd(walk.currentNode, i + 3);
      break;
    }
    const { x, y, width, height } = range.getBoundingClientRect();
    return { x: x + width / 2, y: y + height / 2 };
  });
  await page.mouse.click(at.x, at.y);
  await menu(page, "rename");
  await page.getByLabel("New name").fill("clock");
  await expect(page.locator(".cm-rename").first()).toHaveText("clock");
  await shot(page, "rename");
});

test("the pin file's form", async ({ page }) => {
  await startWithBoard(page);
  await page.locator(".tab", { hasText: "pinout.pcf" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Every signal has a pin." })).toBeVisible();
  await page.getByRole("button", { name: "Pin of rgb_led[0]", exact: true }).click();
  await page.getByLabel("Find a pin").fill("pmod");
  await shot(page, "pin-form");
});

test("project options after a board change", async ({ page }) => {
  await startWithBoard(page);
  await page.locator(".board-button").click();
  await page.getByRole("combobox").fill("iCEBreaker");
  await page.getByRole("option", { name: "iCEBreaker", exact: true }).first().click();
  const dialog = page.getByRole("dialog", { name: "Examples" });
  await expect(dialog).toContainText("Project options for board “iCEBreaker”");
  await numbered(page, "project-options", [
    [dialog.getByRole("button", { name: /^Change the board of the current project/ }), "end"],
    [dialog.locator(".section", { hasText: "New project" }), "end"],
    [dialog.getByRole("button", { name: "Cancel" }), "before"],
  ], dialog);
});

test("board options", async ({ page }) => {
  // The ButterStick, which has a choice of connections: from the start
  // screen, the toolbar's board and its options panel only.
  await page.goto("/");
  await expect(page.locator(".console")).toContainText("Ready.");
  await page.locator(".board-button").click();
  await page.getByRole("combobox").fill("ButterStick");
  await page.getByRole("option", { name: /^ButterStick r1\.0/i }).first().click();
  // No project for it: only its options.
  await page.getByRole("dialog", { name: "Examples" }).getByRole("button", { name: "Cancel" }).click();
  await expect(page.locator(".board-button")).toHaveText(/ButterStick/i);
  await page.getByTitle(/Click to change how the board is programmed/).click();
  const panel = page.getByRole("dialog", { name: /options$/ });
  await expect(panel).toContainText("Note");
  // Without the start screen's text, cut off behind the panel.
  await page.addStyleTag({ content: ".welcome { visibility: hidden; }" });
  await page.mouse.move(0, 0);
  await page.waitForTimeout(300);
  const [board, options] = [(await page.locator(".board-button").boundingBox())!, (await panel.boundingBox())!];
  const x = board.x - 12;
  const rows = panel.locator(".row");
  await numbered(page, "board-options", [
    [page.getByTitle(/Click to change how the board is programmed/), "above"],
    [rows.nth(0).locator(".label"), "end"],
    [rows.nth(1).locator(".label"), "end"],
    [rows.nth(2).locator(".label"), "end"],
  ], { x, y: 0, width: options.x + options.width + 16 - x, height: options.y + options.height + 16 }, 24);
});

test("board explorer", async ({ page }) => {
  await startWithBoard(page);
  await menu(page, "board-explorer");
  const dialog = page.getByRole("dialog", { name: "Board Explorer" });
  await expect(dialog.getByLabel("Details")).toContainText("ICE40UP5K-SG48");
  await shot(page, "board-explorer");
  await numbered(page, "board-explorer", [
    [dialog.getByLabel("Search"), "end"],
    [dialog.getByRole("tablist"), [0.5, 0.5]],
    [dialog.locator(".list"), [0.5, 0.03], { x: 2 }],
    [dialog.getByLabel("Details"), "corner", { x: 1, y: 2 }],
    [dialog.getByRole("button", { name: "Close" }).last(), "before"],
  ], dialog);
});

test("wizards", async ({ page }) => {
  // Logix Engine's real Wizards and UART code (fixtures/wizards.json).
  await startWithBoard(page, "?wizards=real");
  // The toolbar's Wizards menu, its Communication group open.
  await page.getByRole("button", { name: "Add a Wizard module" }).click();
  const menu = page.locator(".toolbar .add-menu");
  await menu.getByRole("menuitem", { name: "Communication" }).hover();
  await expect(page.getByRole("menu", { name: "Communication" })).toBeVisible();
  await shot(page, "wizards-menu");
  // The UART Wizard with its default values.
  await page.getByRole("menu", { name: "Communication" }).getByRole("menuitem", { name: "UART…" }).click();
  const dialog = page.getByRole("dialog", { name: /UART Wizard/ });
  await expect(dialog.getByLabel("Generated code")).toContainText("module uart");
  await page.mouse.move(0, 0);
  await page.setViewportSize({ width: 1100, height: 1200 });
  await numbered(page, "wizard", [
    [dialog.locator(".symbol-pane"), [0.06, 0.5]],
    [dialog.getByLabel("Module name:"), "after", { x: 3 }],
    [dialog.locator(".rows"), [0.92, 0.5]],
    [dialog.getByRole("table", { name: "Results" }), "end", { x: 3 }],
    [dialog.getByRole("table", { name: "Timing: Send" }), "end", { x: 3 }],
    [dialog.getByLabel("Generated code"), "corner", { x: 3 }],
    [dialog.getByRole("button", { name: "Close" }).last(), "before"],
  ], dialog);
  await page.setViewportSize({ width: 1100, height: 640 });
  // Added to wizards.sv: its Wizards page.
  await dialog.getByRole("button", { name: "Add to wizards.sv" }).click();
  const wizardsPage = page.getByLabel("Code Wizards", { exact: true });
  await expect(wizardsPage.locator(".row")).toHaveCount(1);
  await page.mouse.move(0, 0);
  // Each number under its part of the module's row.
  const row = wizardsPage.locator(".row");
  const under: [number, number] = [0.5, 2];
  const whole = (await wizardsPage.boundingBox())!;
  const line = (await row.boundingBox())!;
  await numbered(page, "wizards-page", [
    [wizardsPage.getByRole("button", { name: "Add Wizard Module" }), "after"],
    [row.locator(".chevron"), [0.5, 1.35], { y: 6 }],
    [row.locator(".switch"), under, { y: 6 }],
    [row.locator(".name"), under, { y: 6 }],
    [row.locator(".pill"), under, { y: 6 }],
    [row.getByRole("button", { name: "Edit" }), under],
    [row.getByRole("button", { name: "View code" }), under, { y: 6 }],
    [row.getByRole("button", { name: "Diagram" }), under, { y: 6 }],
    [row.getByRole("button", { name: "Duplicate" }), under, { y: 6 }],
    [row.getByRole("button", { name: "Delete" }), under, { y: 6 }],
  ], { ...whole, height: line.y + line.height + 48 - whole.y });
});

test("multiplier wizard", async ({ page }) => {
  // The Multiplier Wizard with its default values: fields in groups, and the
  // module's timing.
  await startWithBoard(page, "?wizards=real");
  await page.setViewportSize({ width: 1100, height: 1000 });
  await page.getByRole("button", { name: "Add a Wizard module" }).click();
  await page.locator(".toolbar .add-menu").getByRole("menuitem", { name: "Math" }).hover();
  await page.getByRole("menu", { name: "Math" }).getByRole("menuitem", { name: "Multiplier…" }).click();
  const dialog = page.getByRole("dialog", { name: /Multiplier Wizard/ });
  await expect(dialog.getByRole("table", { name: "Timing" })).toBeVisible();
  await page.mouse.move(0, 0);
  await dialog.screenshot({ path: `${IMAGES}/wizard-multiplier.png` });
});

test("toolbar icons", async ({ page }) => {
  // The toolbar buttons as small images for the docs text (icon-<name>.png),
  // taken from the real UI so they always match it: no toolbar color around
  // the round buttons, which get the toolbar's regular teal (the darker
  // one is for contrast on the teal toolbar; the docs page is white), and
  // Stop shown as when something runs.
  await startWithBoard(page);
  await page.addStyleTag({
    content:
      ".toolbar { background: transparent !important; }" +
      ".toolbar button { background: var(--toolbar-bg) !important; }",
  });
  const buttons: [string, RegExp][] = [
    ["verify", /^Verify/],
    ["upload", /^Upload:/],
    ["debug", /^Debug:/],
    ["wizard", /^Add a Wizard module/],
    ["test", /^Run tests/],
    ["simulate", /^Simulate/],
    ["stop", /^Stop/],
  ];
  for (const [name, title] of buttons) {
    const button = page.getByTitle(title);
    await button.evaluate((b) => b.removeAttribute("disabled"));
    await page.mouse.move(0, 0);
    await button.screenshot({ path: `${IMAGES}/icon-${name}.png`, omitBackground: true });
  }
});
