// End-to-end tests of the UI against the fake backend (e2e/fakeBackend.ts).
import { expect, test, type Locator, type Page } from "@playwright/test";

const status = (page: Page) => page.locator(".status-text");
const output = (page: Page) => page.locator(".console");
const tab = (page: Page, name: string) => page.locator(".tab", { hasText: name });

const boardButton = (page: Page) => page.locator(".board-button");

/** Opens the board picker and picks a board by its name. */
async function pickBoard(page: Page, name: string) {
  await boardButton(page).click();
  await page.getByRole("combobox", { name: "Search boards" }).fill(name);
  await page.getByRole("option", { name, exact: true }).first().click();
}

/**
 * Opens the app, waits until the (fake) FPGA tools are ready, and starts
 * with the Alhambra II's blinky (the start screen's Examples…).
 */
async function start(page: Page, query = "") {
  await page.goto(`/${query}`);
  await expect(output(page)).toContainText("Ready.");
  await page.getByRole("button", { name: "Examples…" }).click();
  const dialog = page.getByRole("dialog", { name: "Examples" });
  await dialog.getByRole("button", { name: /^blinky/ }).click();
  await dialog.getByRole("button", { name: "New Project" }).click();
  await expect(tab(page, "pinout.pcf")).toBeVisible();
}

/** Shows the pin file as text, the view with the editor (it opens as a form). */
async function pinsAsText(page: Page) {
  await tab(page, "pinout.pcf").click();
  await page.getByRole("button", { name: "Text", exact: true }).click();
}

const menu = (page: Page, id: string) =>
  page.evaluate(
    (id) => (window as unknown as { __fake: { menu: (id: string) => void } }).__fake.menu(id),
    id,
  );

/** Picks a board and opens its blinky from the examples it offers. */
async function chooseBoard(page: Page, name = "iCESugar v1.5") {
  if ((await boardButton(page).textContent())?.includes(name)) {
    await expect(tab(page, "pinout.pcf")).toBeVisible();
    return;
  }
  await pickBoard(page, name);
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /^blinky/ }).click();
  await dialog.getByRole("button", { name: "New Project" }).click();
  await expect(tab(page, "pinout.pcf")).toBeVisible();
}

/**
 * Project options after a board change: choose the current project and
 * Change the Board (nothing is selected at first).
 */
async function changeTheBoard(page: Page) {
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /^Change the board of/ }).click();
  await dialog.getByRole("button", { name: "Change the Board", exact: true }).click();
}

/** Types at the start of the open file. */
async function typeAtStart(page: Page, text: string) {
  await page.locator(".cm-content").click();
  // The document's start on every OS (Meta+ArrowUp is macOS only).
  await page.keyboard.press("ControlOrMeta+Home");
  await page.keyboard.type(text);
}

test("shows the engine's package download progress", async ({ page }) => {
  await page.goto("/?engineSetup");
  const bar = page.locator(".status-bar");
  await expect(status(page)).toContainText("Downloading FPGA tools.");
  await expect(bar).toContainText("Downloading oss-cad-suite 42%");
  await expect(bar.locator("progress")).toHaveJSProperty("value", 0.42);
  await expect(output(page)).toContainText("Downloading oss-cad-suite...");
  // The examples and boards come after the FPGA tools: the start screen's
  // three buttons wait meanwhile, not greyed out, and a click opens nothing
  // but lights up the line that says why.
  const examples = page.getByRole("button", { name: "Examples…" });
  const start = page.getByLabel("Start");
  const gettingReady = start.locator(".getting-ready");
  await expect(gettingReady).toContainText("Getting the FPGA tools ready");
  for (const name of ["New Project", "Open Project…", "Examples…"]) {
    const button = start.getByRole("button", { name });
    await expect(button).toBeEnabled();
    await expect(button).toHaveAttribute("title", "Available once the FPGA tools are ready.");
    await button.click();
    await expect(gettingReady).toHaveClass(/nudge/);
    await expect(gettingReady).not.toHaveClass(/nudge/);
  }
  // Nothing opened: no dialog, no project.
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(tab(page, "pinout.pcf")).toHaveCount(0);
  await expect(start).toBeVisible();
  await page.evaluate(() =>
    (
      window as unknown as { __fake: { finishSetup: () => void } }
    ).__fake.finishSetup(),
  );
  await expect(output(page)).toContainText("Ready.");
  await expect(bar.locator("progress")).toHaveCount(0);
  await expect(examples).toBeEnabled();
  await expect(examples).not.toHaveAttribute("title");
  await examples.click();
  await expect(page.getByRole("dialog", { name: "Examples" })).toBeVisible();
});

test("during the download, the recent projects, the toolbar and the board picker wait, not greyed out", async ({ page }) => {
  await page.goto("/?engineSetup&recents=/Users/you/Documents/OpenLogix/IDE/counter");
  const start = page.getByLabel("Start");
  const gettingReady = start.locator(".getting-ready");
  // A recent project waits as the three buttons do.
  const recent = start.getByRole("button", { name: /counter/ });
  await expect(recent).toHaveAttribute("title", /Available once the FPGA tools are ready\./);
  await recent.click();
  await expect(gettingReady).toHaveClass(/nudge/);
  await expect(start).toBeVisible();
  await page.evaluate(() =>
    (window as unknown as { __fake: { finishSetup: () => void } }).__fake.finishSetup(),
  );
  await expect(output(page)).toContainText("Ready.");
  await expect(recent).toHaveAttribute("title", "/Users/you/Documents/OpenLogix/IDE/counter");
});

test("with a project open during the download, the toolbar and the board picker wait, not greyed out", async ({ page }) => {
  await page.goto("/?engineSetup&lastProject");
  await expect(tab(page, "main.v")).toBeVisible();
  const verify = page.getByTitle(/^Verify/);
  await expect(verify).toBeEnabled();
  await expect(verify).toHaveAttribute("title", "Verify: available once the FPGA tools are ready.");
  await expect(page.getByTitle(/^Upload/)).toBeEnabled();
  await expect(page.getByTitle(/^Debug/)).toBeEnabled();
  // A click starts nothing: the status line says why for a moment, then the download again.
  await verify.click();
  await expect(status(page)).toHaveText("Available once the FPGA tools are ready.");
  await expect(status(page)).toContainText("Downloading FPGA tools.", { timeout: 6000 });
  await expect(output(page)).not.toContainText("Building");
  const picker = page.locator(".board-button");
  await expect(picker).toBeEnabled();
  await expect(picker).toHaveAttribute("title", /Available once the FPGA tools are ready\./);
  await picker.click();
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await expect(status(page)).toHaveText("Available once the FPGA tools are ready.");
  // Once the tools are ready, the buttons work as usual.
  await page.evaluate(() =>
    (window as unknown as { __fake: { finishSetup: () => void } }).__fake.finishSetup(),
  );
  await expect(output(page)).toContainText("Ready.");
  await expect(verify).toHaveAttribute("title", "Verify: build the design");
});

test("starts with the start screen, and New / Close Project", async ({ page }) => {
  await page.goto("/");
  await expect(output(page)).toContainText("Ready.");
  // No project: the start screen, with the last board in the toolbar.
  const start = page.getByLabel("Start");
  await expect(start).toContainText("Welcome to Logix IDE");
  await expect(boardButton(page)).toHaveText(/iCESugar v1\.5/);
  await expect(page.getByTitle(/^Verify/)).toBeDisabled();
  // New Project: the board's pins and an empty design, not blinky.
  await start.getByRole("button", { name: "New Project" }).click();
  await expect(tab(page, "pinout.pcf")).toBeVisible();
  await expect(tab(page, "main_tb.v")).toBeVisible();
  await expect(page.locator(".cm-content")).toContainText("input [3:0] sw ");
  await expect(output(page)).toContainText(/New project\.\s*Ready\./);
  // Close Project: back to the start screen, with the recent projects.
  await page.evaluate(() => {
    (window as unknown as { __fake: { recents: string[] } }).__fake.recents = [
      "/Users/you/Documents/OpenLogix/IDE/counter",
    ];
  });
  await menu(page, "close-project");
  await expect(start).toBeVisible();
  await expect(start.getByRole("button", { name: "counter" })).toBeVisible();
  await expect(output(page)).toContainText(/Closed the project\.\s*Ready\./);
  // File > Open Recent > Clear Menu empties the start screen's list too.
  await page.evaluate(() => {
    (window as unknown as { __fake: { recents: string[] } }).__fake.recents = [];
  });
  await menu(page, "recents-changed");
  await expect(start.getByText("Recent projects")).toHaveCount(0);
  await page.evaluate(() => {
    (window as unknown as { __fake: { recents: string[] } }).__fake.recents = [
      "/Users/you/Documents/OpenLogix/IDE/counter",
    ];
  });
  await menu(page, "recents-changed");
  await expect(start.getByRole("button", { name: "counter" })).toBeVisible();
  // The board can still be changed; it's used for the next project, and
  // its project options offer new projects on it, as in the editor (no
  // current project to move).
  await pickBoard(page, "iCEBreaker");
  await expect(boardButton(page)).toHaveText(/iCEBreaker/);
  const options = page.getByRole("dialog");
  await expect(options.getByRole("heading")).toHaveText("Project options for board “iCEBreaker”");
  await expect(options.getByRole("button", { name: /^Change the board of/ })).toHaveCount(0);
  await expect(options.getByRole("button", { name: /^blinky/ })).toBeVisible();
  // Cancel: still the start screen, with the board kept for the next project.
  await page.keyboard.press("Escape");
  await expect(options).toHaveCount(0);
  await expect(boardButton(page)).toHaveText(/iCEBreaker/);
  await expect(start).toBeVisible();
  // A recent project brings its own board to the toolbar.
  await start.getByRole("button", { name: "counter" }).click();
  await expect(tab(page, "main.v")).toBeVisible();
  await expect(boardButton(page)).toHaveText(/UPduino/i);
});

test("starts up with the tools ready and the boards listed", async ({ page }) => {
  // The start screen's output: Logix IDE's own first lines (opening a project
  // clears them).
  await page.goto("/");
  await expect(output(page)).toContainText("475 examples available.");
  await start(page);
  await expect(output(page)).not.toContainText("475 examples available.");
  // Logix Engine's 81 boards, grouped by FPGA family. Only the current
  // board's group starts expanded; searching shows matches in all groups.
  await boardButton(page).click();
  await expect(page.locator(".group")).toHaveText([
    /Lattice iCE40\s*27/,
    /Lattice ECP5\s*22/,
    /Gowin GW1N\s*6/,
    /Gowin GW2A\s*3/,
    /Xilinx Artix-7\s*16/,
    /Xilinx Spartan-7\s*2/,
    /Xilinx Zynq-7000\s*5/,
  ]);
  await expect(page.getByRole("option")).toHaveCount(27);
  await page.getByRole("button", { name: /Gowin GW1N/ }).click();
  await expect(page.getByRole("option")).toHaveCount(33);
  await page.getByRole("button", { name: /Lattice iCE40/ }).click();
  await expect(page.getByRole("option")).toHaveCount(6);
  await page.getByRole("combobox").fill("a");
  await expect(page.getByRole("option")).not.toHaveCount(6);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("listbox")).toBeHidden();
  // The iCESugar v1.5 by default, and its blinky (from the examples) is
  // ready to build.
  await expect(boardButton(page)).toHaveText(/iCESugar v1\.5/);
  await expect(tab(page, "pinout.pcf")).toBeVisible();
  await expect(page.locator(".welcome")).toHaveCount(0);
  await expect(page.getByTitle(/^Verify/)).toBeEnabled();
  // Idle: no busy indicator, and the status bar shows the last result.
  await expect(status(page)).toHaveText("Opened example icesugar-1-5/blinky.");
  await expect(page.locator(".spinner")).toHaveCount(0);
});

test("a new project for a board builds right away", async ({ page }) => {
  await start(page);
  await chooseBoard(page);
  await expect(tab(page, "main_tb.v")).toBeVisible();
  await page.getByTitle(/^Verify/).click();
  await expect(status(page)).toContainText("Build succeeded");
  await expect(status(page)).toContainText("1% of logic cells");
  // The output ends with the result, then Ready.
  await expect(output(page)).toContainText(/Build succeeded in .*\s*Ready\.\s*$/);
});

// The Waveforms window's view is a project file like the sources (the
// user's decision, 2026-11-16, for GTKWave's layouts): when the page saves
// it, it's an unsaved change, even in a project never saved, but no tab.
test("a view saved in the Waveforms window becomes an unsaved project file", async ({ page }) => {
  await start(page);
  await chooseBoard(page);
  type Fake = {
    waveView: (v: { key: string; name: string; text: string }) => void;
    lastRun?: { key: string };
    documentState?: { dirty: boolean };
  };
  await menu(page, "simulate");
  await expect(status(page)).toContainText("Simulation done");
  const key = await page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.lastRun?.key ?? "");
  await page.evaluate(
    (key) => (window as unknown as { __fake: Fake }).__fake.waveView({ key, name: "main_tb.view", text: '{"version": 1}\n' }),
    key,
  );
  await expect(tab(page, "main_tb.view")).toHaveCount(0);
  const dirty = () => page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.documentState?.dirty);
  await expect.poll(dirty).toBe(true);
  // Another project's view changes nothing here.
  await page.evaluate(() =>
    (window as unknown as { __fake: Fake }).__fake.waveView({ key: "other", name: "x_tb.view", text: "{}" }),
  );
});

test("Board Utilization shows the used resources, all on request, and copies them", async ({ page }) => {
  type Fake = { copiedText: string | null };
  const fake = () => page.evaluate(() => (window as unknown as { __fake: Fake }).__fake);
  page.on("console", (m) => console.log("PAGE", m.text()));
  await start(page);
  await chooseBoard(page);
  await page.getByTitle(/^Verify/).click();
  await expect(status(page)).toContainText("Uses 1% of logic cells.");
  // The output has the engine's report, as it words it.
  await expect(output(page)).toContainText("The design uses 1 of 39 I/O pins (3%).");
  await expect(output(page)).toContainText("Clock clk: max 79.7 MHz.");
  // Project > Board Utilization… builds (instant: nothing changed), then
  // shows the report.
  await menu(page, "build-report");
  const dialog = page.getByRole("dialog", { name: "Board Utilization" });
  await expect(dialog.getByRole("button", { name: "Help", exact: true })).toBeVisible();
  const rows = dialog.getByRole("table", { name: "Resources" }).locator("tbody tr");
  // The toolchain's names, with the engine's descriptions; used ones only.
  await expect(rows).toHaveCount(4);
  await expect(rows.first()).toContainText("ICESTORM_LC");
  await expect(rows.first()).toContainText("Logic cell: a 4-input LUT, a flip-flop and carry logic");
  // The clocks, with the check off: no results, and the net only in Copy.
  await expect(dialog).toContainText("Clock check: off");
  const clocks = dialog.getByRole("table", { name: "Clocks" });
  await expect(clocks.locator("tbody tr")).toHaveText("clk12.0 MHz20%14.4 MHz79.7 MHz");
  await expect(clocks).not.toContainText("Result");
  await expect(dialog).not.toContainText("clk$SB_IO_IN_$glb_clk");
  await dialog.getByLabel(/Show also unused resources \(12\)/).check();
  await expect(rows).toHaveCount(16);
  // Unused rows have no count or share, rather than "0" and "0%".
  const ram = rows.filter({ hasText: "ICESTORM_RAM" }).locator("td");
  await expect(ram.nth(1)).toHaveText("");
  await expect(ram.nth(3)).toHaveText("");
  await dialog.getByLabel("Filter resources").fill("block ram");
  await expect(rows).toHaveCount(1);
  await dialog.getByRole("button", { name: "Copy" }).click();
  await expect(dialog).toContainText("Copied.");
  expect((await fake()).copiedText).toMatch(/^Board Utilization: .* · iCESugar v1.5 · .*\n\nResource +Used +Available +% +Description\nICESTORM_RAM +30 +Block RAM, 4 Kbit\n/s);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);

  // From the menu it builds first, so the report is of the files as they
  // are now; each time, only the used resources at first.
  await menu(page, "build-report");
  await expect(status(page)).toContainText("Build succeeded");
  await expect(dialog.getByLabel(/Show also unused resources/)).not.toBeChecked();
  await expect(rows).toHaveCount(4);
  await page.keyboard.press("Escape");
  // A failed build: no report, and the last good one is gone.
  await typeAtStart(page, "oops\n");
  await menu(page, "build-report");
  await expect(status(page)).toHaveText("Build failed.");
  await expect(dialog).toHaveCount(0);
});

test("Show Project Folder on a project never saved offers Save As…, then shows the folder", async ({
  page,
}) => {
  type Fake = {
    shownFolder: string | null;
    confirms: { title: string; okLabel: string; kind: string }[];
    confirmAnswer: boolean;
  };
  const fake = () => page.evaluate(() => (window as unknown as { __fake: Fake }).__fake);
  const answer = (yes: boolean) =>
    page.evaluate((yes) => {
      (window as unknown as { __fake: Fake }).__fake.confirmAnswer = yes;
    }, yes);
  await start(page);

  // Cancel: nothing saved, no folder shown.
  await answer(false);
  await menu(page, "show-folder");
  await expect.poll(async () => (await fake()).confirms.length).toBe(1);
  expect((await fake()).confirms[0]).toEqual({
    title: "This project hasn't been saved yet",
    okLabel: "Save As…",
    kind: "info",
  });
  expect((await fake()).shownFolder).toBeNull();

  // Save As…: saved, then its new folder is shown.
  await answer(true);
  await menu(page, "show-folder");
  await expect.poll(async () => (await fake()).shownFolder).toMatch(/^\/fake\/projects\//);
  await expect(status(page)).toContainText("Saved");

  // Once saved, it shows the folder without asking.
  await menu(page, "show-folder");
  await expect.poll(async () => (await fake()).confirms.length).toBe(2);
});

test("Copy Project Folder Path offers Save As… first, then copies the path and says so", async ({
  page,
}) => {
  type Fake = { copiedPath: string | null; shownFolder: string | null; confirms: unknown[] };
  const fake = () => page.evaluate(() => (window as unknown as { __fake: Fake }).__fake);
  page.on("console", (m) => console.log("PAGE", m.text()));
  await start(page);
  await menu(page, "copy-path");
  await expect.poll(async () => (await fake()).copiedPath).toMatch(/^\/fake\/projects\//);
  expect((await fake()).confirms.length).toBe(1);
  expect((await fake()).shownFolder).toBeNull();
  // The status line shows the text copied, as quoted for the shell.
  await expect(status(page)).toContainText(
    `Copied the project folder's path: '${(await fake()).copiedPath}'`,
  );
});

test("a log folder that can't be opened is said in the output, with its path", async ({ page }) => {
  await start(page);
  const output = page.getByRole("tab", { name: "Output" });
  await menu(page, "serial-monitor");
  await expect(output).toHaveAttribute("aria-selected", "false");
  const message = "Can't open the log folder: /home/you/.logix/ide/logs/20261222-101500-4412";
  await page.evaluate(
    (m) => (window as unknown as { __fake: { openFailed: (m: string) => void } }).__fake.openFailed(m),
    message,
  );
  await expect(output).toHaveAttribute("aria-selected", "true");
  const console = page.getByRole("log", { name: "Output" });
  await expect(console).toContainText(message);
  await expect(console).toContainText(/Ready\.\s*$/);
});

test("Help > System Info shows the version tree and copies the text", async ({ page }) => {
  type Fake = { copiedText: string | null };
  const fake = () => page.evaluate(() => (window as unknown as { __fake: Fake }).__fake);
  page.on("console", (m) => console.log("PAGE", m.text()));
  await start(page);
  await menu(page, "system-info");
  const dialog = page.getByRole("dialog", { name: "System Info" });
  // Logix IDE's facts, then the tree, always fully open.
  await expect(dialog).toContainText("Operating system: macOS 26.5 (darwin-arm64)");
  const row = (name: string) => dialog.locator(".row", { hasText: name });
  await expect(row("Logix Engine")).toContainText("2026.11.14");
  await expect(row("logix-core")).toBeVisible();
  await expect(row("OSS CAD Suite")).toBeVisible();
  // It says that entries have details on click, on the dialog and on hover.
  await expect(dialog.locator(".hint")).toContainText("Click an entry for its details");
  await expect(row("Logix Engine")).toHaveAttribute("title", "Click for the details");
  // Details on click, under the entry; a second click hides them, and
  // hovering shows nothing.
  const details = (name: string) => dialog.getByRole("region", { name: `${name} details` });
  await row("Logix Engine").hover();
  await expect(details("Logix Engine")).toHaveCount(0);
  await row("Logix Engine").click();
  await expect(details("Logix Engine")).toContainText("Logix IDE's remote config 003, prod-channel.jsonc");
  await expect(row("Logix Engine")).toHaveAttribute("aria-expanded", "true");
  await expect(row("Logix Engine")).toHaveAttribute("title", "Click to hide the details");
  await row("Logix Engine").click();
  await expect(details("Logix Engine")).toHaveCount(0);
  // Up and Down move between the entries; Enter shows the details.
  await expect(row("Logix Engine")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(row("logix-core")).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(row("Logix Engine")).toBeFocused();
  // One entry's details at a time.
  await row("Logix Engine").click();
  await row("logix-core").click();
  await expect(details("Logix Engine")).toHaveCount(0);
  await expect(details("logix-core")).toBeVisible();
  // No developer settings for users.
  await expect(dialog).not.toContainText("Developer settings");
  // Copy gives the text, with the whole tree.
  await dialog.getByRole("button", { name: "Copy" }).click();
  await expect(dialog).toContainText("Copied.");
  const text = (await fake()).copiedText ?? "";
  expect(text).toMatch(/^Logix IDE .*\n\nVersions:\nLogix IDE /s);
  expect(text).toContain("│  │  └─ OSS CAD Suite 2026-11-04");
  // An update while it's open: it reads the report again by itself, and
  // the details shown stay shown.
  await expect(row("logix-catalog")).toContainText("2026.11.14");
  await menu(page, "check-for-updates");
  await expect(row("logix-catalog")).toContainText("2026.11.30");
  await expect(details("logix-core")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});

test("switching projects clears the output", async ({ page }) => {
  await start(page);
  await menu(page, "verify");
  await expect(status(page)).toContainText("Build succeeded");
  await expect(output(page)).toContainText("Build succeeded");
  // Another project: only its own lines.
  await menu(page, "new");
  await expect(output(page)).toContainText(/^\s*New project\.\s*Ready\.\s*$/);
  // Closing it, too.
  await menu(page, "verify");
  await expect(status(page)).toContainText("Build succeeded");
  await menu(page, "close-project");
  await expect(output(page)).toContainText(/^\s*Closed the project\.\s*Ready\.\s*$/);
});

test("a programmer's progress stays on one line, as in a terminal", async ({ page }) => {
  await start(page);
  await menu(page, "upload");
  // While it runs: its latest state, shown at once.
  await expect(output(page)).toContainText("addr 0x000100  50%");
  await expect(output(page)).not.toContainText("addr 0x000000");
  // Then printed over by the programmer's next line.
  await expect(output(page)).toContainText("programming..");
  await expect(output(page)).toContainText(/programming\.\.\s*done\./);
  await expect(output(page)).not.toContainText("addr 0x");
});

test("a build error is marked in the editor and linked in the output", async ({ page }) => {
  await start(page);
  await chooseBoard(page);
  await typeAtStart(page, "oops\n");
  await expect(tab(page, "main.v").locator(".dot")).toBeVisible();

  await page.getByTitle(/^Verify/).click();
  await expect(status(page)).toHaveText("Build failed.");
  await expect(page.locator(".cm-lintRange-error")).toBeVisible();
  await expect(tab(page, "main.v")).toHaveClass(/has-error/);

  // The "main.v:1" in the output jumps to the file (the tool's line; the
  // closing line doesn't repeat it).
  await tab(page, "pinout.pcf").click();
  await expect(page.locator(".file-link", { hasText: "main.v:1" })).toHaveCount(1);
  await page.locator(".file-link", { hasText: "main.v:1" }).first().click();
  await expect(tab(page, "main.v")).toHaveClass(/active/);

  // Editing the file clears what Verify found in it, marker and tab mark.
  await page.keyboard.press("End");
  await page.keyboard.type(" ");
  await expect(page.locator(".cm-lintRange-error")).toHaveCount(0);
  await expect(tab(page, "main.v")).not.toHaveClass(/has-error/);
});

test("adds a file as a new tab and checks names", async ({ page }) => {
  await start(page);
  await chooseBoard(page);
  await page.getByTitle(/^New file/).click();
  await page.keyboard.type("bad name.v");
  await page.keyboard.press("Enter");
  await expect(page.locator(".name-error")).toContainText("can't contain spaces");
  // Clicking the error to select and copy it keeps it, and the name field.
  await page.locator(".tab-input").fill("pins.xxxx");
  await page.keyboard.press("Enter");
  await expect(page.locator(".name-error")).toContainText("Use one of these extensions");
  await page.locator(".name-error").click();
  await expect(page.locator(".name-error")).toBeVisible();
  await expect(page.locator(".tab-input")).toBeVisible();
  // Leaving both cancels.
  await page.locator(".cm-content").click();
  await expect(page.locator(".name-error")).toHaveCount(0);
  await page.getByTitle(/^New file/).click();

  await page.locator(".tab-input").fill("counter.v");
  await page.keyboard.press("Enter");
  await expect(tab(page, "counter.v")).toHaveClass(/active/);
  await expect(page.locator(".cm-content")).toContainText("module counter");
});

test("tab icons mark testbenches and the board's kind of pin file", async ({ page }) => {
  await start(page);
  await expect(tab(page, "main_tb.v").locator(".tab-icon")).toHaveCount(1);
  await expect(tab(page, "main.v").locator(".tab-icon")).toHaveCount(0);
  // The Alhambra II is iCE40: its pin file is .pcf.
  await expect(tab(page, "pinout.pcf").locator(".tab-icon")).toHaveCount(1);
  await expect(tab(page, "pinout.pcf")).toHaveAttribute("title", /^Pin file: /);
  await page.getByTitle(/^New file/).click();
  await page.locator(".tab-input").fill("extra.lpf");
  await page.keyboard.press("Enter");
  await expect(tab(page, "extra.lpf").locator(".tab-icon")).toHaveCount(0);
  await expect(tab(page, "extra.lpf")).toHaveAttribute(
    "title",
    /another kind of board: not used with this board, whose pin file is a \.pcf file/,
  );
});

test("Auto Format replaces the text and reports it", async ({ page }) => {
  await start(page);
  await chooseBoard(page);
  await typeAtStart(page, "// note   \n");
  await page.evaluate(() =>
    (window as unknown as { __fake: { menu: (id: string) => void } }).__fake.menu(
      "auto-format",
    ),
  );
  await expect(status(page)).toHaveText("Auto Format finished.");
  await expect(output(page)).toContainText("$ verible-verilog-format --nofailsafe_success --inplace main.v");
});

test("picking the current board offers its examples too", async ({ page }) => {
  await start(page);
  await boardButton(page).click();
  // The list opens at the current board, checked; arrows and Enter pick.
  await expect(page.getByRole("option", { selected: true }).last()).toHaveText(/iCESugar v1\.5/);
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Examples" });
  await expect(dialog.getByRole("heading", { level: 2 })).toHaveText("Project options for board “iCESugar v1.5”");
  // The same board: keep the project, not "change" it.
  await expect(dialog.getByRole("button", { name: /^Change the board of/ })).toHaveCount(0);
  await dialog.getByRole("button", { name: /^Keep the current project, with board “iCESugar v1.5”/ }).click();
  await dialog.getByRole("button", { name: "Keep the Project", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(boardButton(page)).toHaveText(/iCESugar v1\.5/);
});

test("a board's variant: shown next to it, changed there or in Tools, saved and built with", async ({
  page,
}) => {
  const fake = () =>
    page.evaluate(
      () =>
        (window as unknown as { __fake: { menuState: unknown; taskVariant: unknown; saved: unknown } })
          .__fake,
    ) as Promise<{
      menuState: { variantMenus: { label: string; values: { label: string; checked: boolean }[] }[] };
      taskVariant: unknown;
      saved: { board: string; variant: unknown } | null;
      documentState: { name: string; dirty: boolean } | null;
    }>;
  const summary = page.locator(".variant .summary");
  await start(page);
  // Every board shows how it's programmed, even with nothing to choose.
  await expect(summary).toHaveText(/^\s*USB · Flash/);
  const plain = (await fake()).menuState.variantMenus;
  expect(plain.map((m) => m.values.map((v) => [v.label, v.checked]))).toEqual([
    [["USB", true]],
    [["Flash", true]],
  ]);
  await menu(page, "upload");
  // The engine says it when programming starts, after the build.
  await expect(output(page)).toContainText(
    /yosys[\s\S]*Programming the flash of the iCESugar v1\.5 through its USB port\.[\s\S]*Programmed/,
  );
  await expect(output(page)).toContainText(
    "Programmed the flash of the iCESugar v1.5: the design stays when the board is powered off.",
  );

  // The iCESugar-Pro can be programmed to flash or to RAM.
  await pickBoard(page, "Icesugar Pro");
  await changeTheBoard(page);
  await expect(summary).toHaveText(/^\s*USB · Flash/);
  const memory = (await fake()).menuState.variantMenus[1];
  expect(memory.label).toBe("Memory");
  expect(memory.values.map((v) => [v.label, v.checked])).toEqual([
    ["Flash", true],
    ["RAM", false],
  ]);

  // The summary opens a panel to change it.
  await summary.click();
  const panel = page.getByRole("dialog", { name: "Icesugar Pro options" });
  await panel.getByRole("radio", { name: "RAM" }).click();
  await expect(summary).toHaveText(/^\s*USB · RAM/);
  await expect(status(page)).toContainText("Icesugar Pro: USB · RAM.");
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();

  // Builds use it, and saving stores it.
  await menu(page, "verify");
  await expect(output(page)).toContainText("for Icesugar Pro (USB · RAM)");
  await expect(output(page)).toContainText("Ready.");
  expect((await fake()).taskVariant).toEqual({ connection: "usb", memory: "ram" });
  // After an upload to RAM, a reminder that it's lost at power-off.
  await menu(page, "upload");
  await expect(output(page)).toContainText(
    "Programmed the RAM of the Icesugar Pro: the design is lost when the board is powered off.",
  );
  await menu(page, "save-as");
  await expect(status(page)).toContainText("Saved");
  expect((await fake()).saved).toMatchObject({
    board: "icesugar-pro",
    variant: { connection: "usb", memory: "ram" },
  });

  // Tools > Board Memory > Flash: back to the default, stored as nothing. The
  // project isn't marked unsaved for it, but Save stores it.
  await menu(page, "variant:memory:flash");
  await expect(summary).toHaveText(/^\s*USB · Flash/);
  await expect.poll(async () => (await fake()).documentState?.dirty).toBe(false);
  await menu(page, "save");
  await expect(status(page)).toContainText("Saved");
  expect((await fake()).saved).toMatchObject({ board: "icesugar-pro", variant: {} });
});

test("a value that doesn't go with the others is greyed out, and choosing it switches them", async ({
  page,
}) => {
  const summary = page.locator(".variant .summary");
  await start(page);
  // The ButterStick's DFU bootloader writes flash, its JTAG adapters RAM.
  await pickBoard(page, "ButterStick r1.0");
  await changeTheBoard(page);
  await expect(summary).toHaveText(/^\s*DFU bootloader · Flash/);
  await summary.click();
  const panel = page.getByRole("dialog", { name: "ButterStick r1.0 options" });
  const ram = panel.getByRole("radio", { name: "RAM" });
  await expect(ram).toHaveClass(/unavailable/);
  await ram.click();
  await expect(summary).toHaveText(/^\s*FT2232H adapter · RAM/);
  // The selected values explain themselves.
  await expect(panel).toContainText("lost when the board is powered off");
  await expect(panel).toContainText("FT2232H chip");
  await expect(status(page)).toContainText("Connection: FT2232H adapter changed with it");
  await expect(panel.getByRole("radio", { name: "DFU bootloader" })).toHaveClass(/unavailable/);
});

test("changing the board offers project options: the current project first", async ({ page }) => {
  await start(page);
  // From another FPGA than the iCEBreaker's, to see what that implies.
  await chooseBoard(page, "Alhambra II");
  await typeAtStart(page, "// mine\n");
  // Recent projects aren't offered, whatever their board.
  await page.evaluate(() => {
    (window as unknown as { __fake: { recents: string[] } }).__fake.recents = [
      "/Users/you/Documents/OpenLogix/IDE/counter",
    ];
  });
  await pickBoard(page, "iCEBreaker");
  const dialog = page.getByRole("dialog", { name: "Examples" });
  await expect(dialog.getByRole("heading", { level: 2 })).toHaveText("Project options for board “iCEBreaker”");
  await expect(dialog.getByText("Recent projects", { exact: true })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: /counter/ })).toHaveCount(0);
  // Until a choice is made, the toolbar keeps the current board.
  await expect(boardButton(page)).toHaveText(/Alhambra II/);
  await expect(dialog.getByRole("list", { name: "Boards" })).toHaveCount(0);
  // Few choices: no search.
  await expect(dialog.getByRole("searchbox")).toHaveCount(0);
  // The current project, with what the change means; nothing is selected
  // until the user chooses.
  const current = dialog.getByRole("button", { name: /^Change the board of the current project to “iCEBreaker”/ });
  await expect(current).not.toHaveClass(/selected/);
  await expect(dialog.locator("button.selected")).toHaveCount(0);
  // The change, and how many things to check: the red implications show
  // only once the option is chosen.
  await expect(current.locator(".note .point")).toHaveText([
    "FPGA: ICE40HX4K-TQ144 → ICE40UP5K-SG48.",
    "3 things to check: choose this option to see them.",
  ]);
  await expect(current.locator(".note .point.risky")).toHaveCount(0);
  await expect(dialog.getByText("New project", { exact: true })).toBeVisible();
  // The main button waits for a choice, then follows it; Enter does
  // nothing before.
  const main = dialog.locator("footer .primary");
  await expect(main).toHaveText("Choose an Option");
  await expect(main).toBeDisabled();
  // The dialog has the focus (not the board button that opened it).
  await expect(dialog).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog).toBeVisible();
  await current.click();
  await expect(main).toHaveText("Change the Board");
  // Chosen: the change, then its implications, all red.
  await expect(current.locator(".note .point")).toHaveText([
    "FPGA: ICE40HX4K-TQ144 → ICE40UP5K-SG48.",
    /^FPGA-specific parts/,
    /^The design may not fit/,
    /^The pins, clock frequency and LED and button wiring may differ/,
  ]);
  await expect(current.locator(".note .point.risky")).toHaveCount(3);
  await dialog.getByRole("button", { name: /^blinky/ }).click();
  await expect(main).toHaveText("New Project");
  await expect(current).not.toHaveClass(/selected/);
  // Cancel keeps the board as it was.
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await expect(boardButton(page)).toHaveText(/Alhambra II/);
  // Another family: another kind of pin file, and probably more.
  await pickBoard(page, "ColorLight-5A-75B-V8");
  const other = dialog.getByRole("button", { name: /^Change the board of/ });
  await expect(other.locator(".note .point").first()).toHaveText(
    "FPGA family: Lattice iCE40 → Lattice ECP5.",
  );
  await other.click();
  await expect(other.locator(".note .point.risky")).toHaveText([
    "Needs a .lpf pin file instead of pinout.pcf, with this board's pins.",
    /^Probably significant changes/,
    /^The clock frequency/,
  ]);
  await page.keyboard.press("Escape");
  await expect(boardButton(page)).toHaveText(/Alhambra II/);
  // Change the Board: the files stay, the board changes.
  await pickBoard(page, "iCEBreaker");
  await changeTheBoard(page);
  await expect(dialog).toBeHidden();
  await expect(page.locator(".cm-content")).toContainText("// mine");
  await expect(boardButton(page)).toHaveText(/iCEBreaker/);
});

test("the board's Detected status follows it while another window is in front, not while out of sight", async ({
  page,
}) => {
  await start(page);
  await chooseBoard(page);
  const link = page.locator(".board-link");
  await expect(link).toHaveText("Not detected");
  /** Plugs the board in or out, with no focus event; in front, the timer is all there is. */
  const plug = (connected: boolean, hidden: boolean) =>
    page.evaluate(
      ([connected, hidden]) => {
        document.hasFocus = () => false;
        Object.defineProperty(document, "hidden", { value: hidden, configurable: true });
        const w = window as unknown as { __fake: { connected: unknown[] } };
        const boards = [{ board: "icesugar-1-5", level: "strong", variants: [{}] }];
        w.__fake.connected = connected ? [{ id: "usb:1-1", name: "DAPLink", serial: "1", boards }] : [];
      },
      [connected, hidden],
    );
  await plug(true, false);
  await expect(link).toHaveText("Detected");
  // Out of sight nothing is looked for; back in sight, at once.
  await plug(false, true);
  await page.waitForTimeout(3500);
  await expect(link).toHaveText("Detected");
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { value: false, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(link).toHaveText("Not detected", { timeout: 1000 });
});

test("shows if the board is detected, and lists recently used boards first", async ({ page }) => {
  await start(page);
  await chooseBoard(page);
  const link = page.locator(".board-link");
  await expect(link).toHaveText("Not detected");
  await expect(link).toHaveAttribute("title", /^Upload can't find the iCESugar v1\.5: no matching USB device\. Click/);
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
  await expect(link).toHaveText("Detected");
  await expect(link).toHaveAttribute("title", /may be the iCESugar v1\.5/);
  await boardButton(page).click();
  // No groups from connected devices: only the families.
  await expect(page.locator(".group", { hasText: "Connected" })).toHaveCount(0);
  await expect(page.locator(".group").first()).toHaveText(/Lattice iCE40/);
  await page.keyboard.press("Escape");

  // The device is a strong match for the Basys3 and a weak one for the
  // Arty: the status still says Detected (erring to that side: Upload
  // checks), and the selected Arty is listed under the device, after the
  // Basys3.
  await page.evaluate(() => {
    const w = window as unknown as { __fake: { connected: unknown[] } };
    w.__fake.connected = [
      {
        id: "usb:1-3:0403:6010:210319AFEF8F",
        name: "Digilent USB Device",
        serial: "210319AFEF8F",
        boards: [
          {
            board: "basys3",
            level: "strong",
            variants: [
              { connection: "usb", memory: "flash" },
              { connection: "usb", memory: "ram" },
            ],
          },
          {
            board: "arty-a7-35t",
            level: "weak",
            // Both of its configurations use the same USB port.
            variants: [
              { connection: "usb", memory: "flash" },
              { connection: "usb", memory: "ram" },
            ],
          },
        ],
      },
    ];
    window.dispatchEvent(new Event("focus"));
  });
  await pickBoard(page, "Arty A7-35T (Xilinx, Artix7)");
  await changeTheBoard(page);
  await expect(link).toHaveText("Detected");
  await expect(link).toHaveAttribute("title", /may be the Arty A7-35T/);
  await page.keyboard.press("Escape");

  // The boards picked come first, under "Recently used", newest first.
  await pickBoard(page, "iCEBreaker");
  await changeTheBoard(page);
  await boardButton(page).click();
  const recent = page.locator(".group").first();
  await expect(recent).toHaveText(/^\s*Recently used\s*2\s*$/);
  await expect(page.getByRole("option").nth(0)).toHaveText(/iCEBreaker/);
  await expect(page.getByRole("option").nth(1)).toHaveText(/Arty A7-35T/);
  // It opens at the current board's entry there, not the one in its family.
  const active = page.locator('[role="option"].active');
  await expect(active).toHaveCount(1);
  await expect(page.getByRole("option").nth(0)).toHaveClass(/active/);
  // It collapses like a family's group.
  const toggle = recent.getByRole("button");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("option").first()).not.toHaveText(/iCEBreaker/);
  // Collapsed, the list opens at the board's entry in its family's group.
  await page.keyboard.press("Escape");
  await boardButton(page).click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(active).toHaveText(/iCEBreaker/);
  await toggle.click();
  await expect(page.getByRole("option").first()).toHaveText(/iCEBreaker/);
  // A board programmed through its own bootloader may be running its design.
  await page.keyboard.press("Escape");
  await pickBoard(page, "Soan-Papdi-Mini");
  await changeTheBoard(page);
  await expect(link).toHaveText("Not detected");
  await expect(link).toHaveAttribute("title", /If it's running its design, put it in its bootloader to upload\./);
});

test("opens a board's bare-minimum from the examples", async ({ page }) => {
  await start(page);
  await chooseBoard(page);
  await page.evaluate(() =>
    (window as unknown as { __fake: { menu: (id: string) => void } }).__fake.menu(
      "examples",
    ),
  );
  const dialog = page.getByRole("dialog", { name: "Examples" });
  // Boards are grouped by FPGA family; the current board's group is open.
  const boards = dialog.getByRole("list", { name: "Boards" });
  await expect(boards.getByRole("button", { name: /Lattice iCE40/ })).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await expect(boards.getByRole("button", { name: /Xilinx Artix-7/ })).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  await expect(boards.getByRole("button", { name: /^Alchitry Au \(/ })).toHaveCount(0);
  await boards.getByRole("button", { name: /Xilinx Artix-7/ }).click();
  await expect(boards.getByRole("button", { name: /^Alchitry Au \(/ })).toBeVisible();
  await dialog.getByRole("button", { name: /^bare-minimum/ }).click();
  await dialog.getByRole("button", { name: "New Project" }).click();
  await expect(dialog).toBeHidden();
  await expect(tab(page, "pinout.pcf")).toBeVisible();
  await expect(tab(page, "main_tb.v")).toBeVisible();
  await expect(page.locator(".cm-content")).toContainText("input [3:0] sw ");
  await expect(status(page)).toHaveText("Opened bare-minimum for iCESugar v1.5.");
  // Like every command, its output ends with the result, then "Ready.".
  await expect(output(page)).toContainText(
    /Opened bare-minimum for iCESugar v1\.5\.\s*Ready\./,
  );
  await expect(page.locator(".spinner")).toHaveCount(0);
});

test("the editor's right-click menu comments lines", async ({ page }) => {
  await start(page);
  await chooseBoard(page);
  // A line of code (the file starts with comments).
  await page.locator(".cm-line", { hasText: "module main" }).click({ button: "right" });
  type Fake = { editorMenu: unknown; menu: (id: string) => void };
  const editorMenu = () =>
    page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.editorMenu);
  const menu = (id: string) =>
    page.evaluate((id) => (window as unknown as { __fake: Fake }).__fake.menu(id), id);
  // In main.v.
  expect(await editorMenu()).toMatchObject({
    project: true,
    formattable: true,
    comment: true,
    definition: true,
    testbenches: true,
    simulate: true,
    testbenchOpen: false,
    back: false,
    forward: false,
  });
  const first = page.locator(".cm-line", { hasText: "module main" });
  const before = (await first.textContent()) ?? "";
  await menu("toggle-comment");
  await expect(first).toHaveText(`// ${before}`);
  await menu("toggle-comment");
  await expect(first).toHaveText(before);
});

/** The middle of a name in a line of code, for the mouse. Where a line's own
 *  middle is depends on the font, and may be past its text. */
function namePlace(line: Locator, name: string) {
  return line.evaluate((el, name) => {
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const at = walk.currentNode.textContent!.indexOf(name);
      if (at < 0) continue;
      const range = document.createRange();
      range.setStart(walk.currentNode, at);
      range.setEnd(walk.currentNode, at + name.length);
      const r = range.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }
    throw new Error(`no ${name}`);
  }, name);
}

test("hovering a name shows its declaration, unless Settings says not to", async ({ page }) => {
  await start(page);
  const { x, y } = await namePlace(
    page.locator(".cm-line", { hasText: "counter <= counter + 1" }),
    "counter",
  );
  await page.mouse.move(x, y);
  await expect(page.locator(".declaration-hover pre")).toHaveText("reg [N-1:0] counter = {N{1'b0}}");
  // Its name goes to the declaration, and the box closes; there, no link.
  const link = page.locator(".declaration-hover button");
  await expect(link).toHaveText("counter");
  await link.click();
  await expect(page.locator(".declaration-hover")).toHaveCount(0);
  await expect(page.locator(".cm-line", { hasText: "reg [N-1:0] counter" })).toHaveClass(/cm-activeLine/);
  await expect(page.getByRole("button", { name: "Go Back" })).toBeEnabled();

  // Turned off in Settings: nothing.
  await menu(page, "settings");
  await page.getByLabel("Show info when hovering").uncheck();
  await page.getByRole("button", { name: "OK", exact: true }).click();
  await page.mouse.move(x, y);
  await page.waitForTimeout(800);
  await expect(page.locator(".declaration-hover")).toHaveCount(0);
});

test("Go Back returns to a name whose hover link was clicked", async ({ page }) => {
  await start(page);
  await page.locator(".cm-content").click();
  await page.keyboard.press("ControlOrMeta+A");
  const gap = "\n".repeat(60);
  await page.keyboard.insertText(`module main;\n  wire tick = 1;\n${gap}  assign y = tick;\n${gap}endmodule\n`);
  // The cursor stays at the top; only the view scrolls to the name.
  await page.keyboard.press("ControlOrMeta+Home");
  await page.locator(".cm-line", { hasText: "wire tick" }).click();
  const use = page.locator(".cm-line", { hasText: "assign y" });
  await page.locator(".cm-scroller").evaluate((el) => (el.scrollTop = el.scrollHeight / 2 - 150));
  const { x, y } = await namePlace(use, "tick");
  await page.mouse.move(x, y);
  await page.locator(".declaration-hover button").click();
  const active = page.locator(".cm-activeLine");
  await expect(active).toContainText("wire tick");
  await page.getByRole("button", { name: "Go Back" }).click();
  await expect(active).toContainText("assign y");
  await expect(use).toBeInViewport();
});

test("Go Back and Go Forward return to the places in the code", async ({ page }) => {
  await start(page);
  const editor = page.locator(".cm-content");
  const line = page.locator(".cm-lineNumbers .cm-activeLineGutter");
  const back = page.getByRole("button", { name: "Go Back" });
  const forward = page.getByRole("button", { name: "Go Forward" });
  await expect(tab(page, "main.v")).toHaveClass(/active/);
  await expect(back).toBeHidden();
  await editor.click();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.insertText(
    `module main(input clk);\n${"// text\n".repeat(60)}  wire tick = clk;\nendmodule`,
  );
  await expect(line).toHaveText("63");
  await page.keyboard.press("ArrowUp");

  await tab(page, "main_tb.v").click();
  await expect(back).toBeEnabled();
  await expect(forward).toBeDisabled();
  await back.click();
  await expect(tab(page, "main.v")).toHaveClass(/active/);
  await expect(line).toHaveText("62");

  // An edit above moves the place; the menu does the same as the arrows.
  await menu(page, "go-forward");
  await expect(tab(page, "main_tb.v")).toHaveClass(/active/);
  await expect(forward).toBeDisabled();
  await menu(page, "go-back");
  await expect(line).toHaveText("62");
  await page.keyboard.press("ControlOrMeta+Home");
  await expect(line).toHaveText("1");
  await page.keyboard.press("Enter");
  await menu(page, "go-back");
  await expect(line).toHaveText("63");
  // Typing goes to the code at once.
  await page.keyboard.insertText("x");
  await expect(editor).toContainText("x");
});

test("Go to Definition works in unfinished code and across tabs", async ({ page }) => {
  await start(page);
  const editor = page.locator(".cm-content");
  const type = async (file: string, text: string) => {
    await tab(page, file).click();
    await editor.click();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.insertText(text);
  };
  await type("main_tb.v", "module main_tb;\n  main dut();\nendmodule");
  await type(
    "main.v",
    "// é\nmodule main(input clk);\n  /* é */ wire tick = clk;\n  assign = ;\n  SB_IO pad(tick);\nendmodule",
  );
  const code = page.locator(".cm-line");
  // The text right after the cursor in its line.
  const after = () =>
    page.evaluate(() => {
      const s = getSelection()!;
      return s.focusNode!.textContent!.slice(s.focusOffset);
    });
  const goTo = async (line: number, name: string) => {
    const { x, y } = await namePlace(code.nth(line), name);
    await page.mouse.click(x, y);
    await menu(page, "go-to-definition");
  };

  await goTo(4, "tick");
  await expect(page.locator(".cm-lineNumbers .cm-activeLineGutter")).toHaveText("3");
  await expect.poll(after).toMatch(/^tick/);

  // Another file's module: its tab opens.
  await tab(page, "main_tb.v").click();
  await goTo(1, "main");
  await expect(code.nth(1)).toContainText("module main(input clk)");
  await expect(page.locator(".cm-lineNumbers .cm-activeLineGutter")).toHaveText("2");

  // Why there's nowhere to go, at the cursor.
  await goTo(4, "SB_IO");
  const box = page.getByRole("dialog", { name: "Go to Definition" });
  await expect(box).toHaveText("The files given have no definition of SB_IO.");
  await page.keyboard.press("Escape");
  await expect(box).toHaveCount(0);
  await goTo(1, "module");
  await expect(box).toHaveText("Click a name in the code, then choose Go to Definition again.");
});

test("Rename changes a name in every file, and undoes it as one", async ({ page }) => {
  await start(page);
  type Fake = { editorMenuName: string | null; saved: unknown };
  const editor = page.locator(".cm-content");
  const type = async (file: string, text: string) => {
    await tab(page, file).click();
    await editor.click();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.insertText(text);
  };
  await pinsAsText(page);
  await type("main_tb.v", "main dut(.clk(clk));");
  await type("pinout.pcf", "set_io clk 35");
  await type("main.v", "// clk\nmodule main(input clk, output led);\n  assign led = clk;\nendmodule");
  const code = page.locator(".cm-line");
  const box = page.getByRole("dialog", { name: "Rename clk" });
  const field = page.getByLabel("New name");
  const status = page.locator(".status-text");
  const undo = page.getByTitle("Undo the rename, in every file");

  // Not on a name: a keyword, a comment.
  await code.nth(1).click({ position: { x: 20, y: 5 } });
  await menu(page, "rename");
  const hint = page.getByRole("dialog", { name: "Rename" });
  await expect(hint).toHaveText("Click the name you want to rename in the code, then choose Rename again.");
  await expect(field).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(hint).toHaveCount(0);

  // The right-click menu says which name; the box is at it, with the name
  // selected and what changes.
  const use = code.nth(2);
  const place = async () => {
    const at = (await use.boundingBox())!;
    const width = await use.evaluate((line) => {
      const range = document.createRange();
      range.selectNodeContents(line);
      return range.getBoundingClientRect().width;
    });
    // On the "l" of "  assign led = clk;".
    return { x: at.x + 6 + (width * 16.5) / 19, y: at.y + at.height / 2 };
  };
  const at = await place();
  await page.mouse.click(at.x, at.y, { button: "right" });
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.editorMenuName))
    .toBe("clk");
  await menu(page, "rename");
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("clk");
  await expect(box).toContainText("Rename clk to:");
  await expect(box).toContainText(
    "Changes 5 places in 3 files. 1 comment mentions clk: comments don't change.",
  );
  const lineBox = (await use.boundingBox())!;
  const shown = (await box.boundingBox())!;
  expect(shown.y).toBeGreaterThan(lineBox.y + lineBox.height - 4);
  expect(shown.y).toBeLessThan(lineBox.y + lineBox.height + 20);

  // The code shows the new name while it's typed; a taken one is refused.
  await page.keyboard.type("led");
  await expect(box.getByRole("alert")).toHaveText("The module main already uses the name led.");
  await expect(box.getByRole("button", { name: "Rename" })).toBeDisabled();
  await page.keyboard.press("Enter");
  await expect(field).toBeVisible();
  await field.fill("clock");
  await expect(box.getByRole("alert")).toHaveCount(0);
  await expect(use).toHaveText("  assign led = clock;");
  await expect(page.locator(".cm-rename")).toHaveText(["clock", "clock"]);
  await expect(page.locator(".cm-rename-current")).toHaveCount(1);

  // Escape changes nothing.
  await page.keyboard.press("Escape");
  await expect(field).toHaveCount(0);
  await expect(use).toHaveText("  assign led = clk;");
  await expect(editor).toBeFocused();

  // Enter renames in every file.
  await menu(page, "rename");
  await field.fill("clock");
  await page.keyboard.press("Enter");
  await expect(status).toHaveText("Renamed clk to clock: 5 places in 3 files.");
  await expect(code.nth(0)).toHaveText("// clk");
  await expect(code.nth(1)).toHaveText("module main(input clock, output led);");
  await tab(page, "main_tb.v").click();
  await expect(code.nth(0)).toHaveText("main dut(.clock(clock));");
  await tab(page, "pinout.pcf").click();
  await expect(code.nth(0)).toHaveText("set_io clock 35");

  // The status line's Undo takes all of it back.
  await undo.click();
  await expect(status).toHaveText("Undid the rename of clk to clock.");
  await expect(undo).toHaveCount(0);
  await expect(code.nth(0)).toHaveText("set_io clk 35");
  await tab(page, "main_tb.v").click();
  await expect(code.nth(0)).toHaveText("main dut(.clk(clk));");

  // The editor's Undo and Redo in one file go for the others too: half a
  // rename wouldn't build. From the pin file this time.
  await tab(page, "pinout.pcf").click();
  await code.nth(0).click({ position: { x: 70, y: 5 } });
  await menu(page, "rename");
  await field.fill("osc");
  await page.keyboard.press("Enter");
  await expect(code.nth(0)).toHaveText("set_io osc 35");
  await page.keyboard.press("ControlOrMeta+Z");
  await expect(status).toHaveText("Undid the rename of clk to osc.");
  await tab(page, "main.v").click();
  await expect(use).toHaveText("  assign led = clk;");
  await tab(page, "pinout.pcf").click();
  await editor.focus();
  // The editor's Redo is Ctrl+Y on Windows.
  const windows = await page.evaluate(() => navigator.platform.startsWith("Win"));
  await page.keyboard.press(windows ? "Control+Y" : "ControlOrMeta+Shift+Z");
  await expect(status).toHaveText("Renamed clk to osc again.");
  await tab(page, "main.v").click();
  await expect(use).toHaveText("  assign led = osc;");

  // A name that can't be renamed: only why. A click elsewhere closes it.
  await code.nth(1).click({ position: { x: 70, y: 5 } });
  await menu(page, "rename");
  const refused = page.getByRole("dialog", { name: "Rename" });
  await expect(refused).toHaveText("Can't rename main: it's the design's top module.");
  await expect(field).toHaveCount(0);
  await code.nth(3).click();
  await expect(refused).toHaveCount(0);
});

// Tab indents and Shift+Tab un-indents, as in most code editors (the
// user's choice, 2026-11-18); Escape, then Tab, leaves the editor.
test("Tab indents in the editor", async ({ page }) => {
  await start(page);
  const first = page.locator(".cm-line", { hasText: "module main" });
  const before = (await first.textContent()) ?? "";
  await first.click();
  await page.keyboard.press("Tab");
  await expect(first).toHaveText(`  ${before}`);
  await expect(page.locator(".cm-content")).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(first).toHaveText(before);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Tab");
  await expect(page.locator(".cm-content")).not.toBeFocused();
  await expect(first).toHaveText(before);
});

test("file commands are enabled only where they work", async ({ page }) => {
  await start(page);
  type Fake = {
    menuState: Record<string, boolean> | null;
    lastRun: { task?: string; target?: string | null } | null;
  };
  const menuState = () =>
    page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.menuState);
  const lastRun = () => page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.lastRun);
  const runTests = page.getByTitle(/^Run tests/);
  const simulate = page.getByTitle(/^Simulate/);
  // Blinky: main.v open, one testbench. Show Module Diagram works from the menu
  // bar too, on the module at the cursor (the user's report, 2026-11-22:
  // only right-click menus had it).
  await expect.poll(menuState).toMatchObject({
    formattable: true,
    testbenches: true,
    simulate: true,
    testbenchOpen: false,
    moduleOpen: true,
  });
  await expect(runTests).toBeEnabled();
  await expect(simulate).toBeEnabled();
  await menu(page, "show-module-diagram");
  await expect.poll(lastRun).toMatchObject({ task: "diagram", target: null });
  await expect(page.locator(".status-text")).not.toContainText("…");
  // A testbench: its own Run Test, from the menu bar or its right-click
  // menus; no Show Module Diagram.
  await tab(page, "main_tb.v").click();
  await expect.poll(menuState).toMatchObject({ testbenchOpen: true, moduleOpen: false });
  await menu(page, "run-this-test");
  await expect(page.locator(".status-text")).toContainText("Tests passed");
  // A pin file: Comment/Uncomment with its own line comment, but no Auto
  // Format.
  await pinsAsText(page);
  await expect.poll(menuState).toMatchObject({
    formattable: false,
    comment: true,
    definition: false,
    testbenchOpen: false,
    moduleOpen: false,
  });
  const first = page.locator(".cm-line", { hasText: "set_io clk " });
  const before = (await first.textContent()) ?? "";
  await first.click();
  await menu(page, "toggle-comment");
  await expect(first).toHaveText(`# ${before}`);
  await menu(page, "toggle-comment");
  await expect(first).toHaveText(before);
  // A project without a testbench: no Run Tests or Simulate. (A new
  // project has one, as every Bare Minimum: delete it.)
  await menu(page, "new");
  await tab(page, "main_tb.v").click({ button: "right" });
  await page.getByRole("menu").getByRole("menuitem", { name: "Delete…" }).click();
  await expect(tab(page, "main_tb.v")).toHaveCount(0);
  await expect.poll(menuState).toMatchObject({
    formattable: true,
    testbenches: false,
    simulate: false,
  });
  await expect(runTests).toBeDisabled();
  await expect(simulate).toBeDisabled();
  // No project: nothing that needs one.
  await menu(page, "close-project");
  await expect.poll(menuState).toMatchObject({
    project: false,
    formattable: false,
    comment: false,
    definition: false,
    testbenches: false,
    simulate: false,
    testbenchOpen: false,
    moduleOpen: false,
  });
});

test("the output can be selected, copied and cleared", async ({ page }) => {
  await start(page);
  type Fake = { textMenus: unknown[]; menu: (id: string) => void };
  const selected = () => page.evaluate(() => window.getSelection()?.toString() ?? "");

  // Cmd+A in the output selects only the output, not the editor.
  await output(page).click();
  await page.keyboard.press("Meta+a");
  expect(await selected()).toContain("Ready.");
  expect(await selected()).not.toContain("module main");

  // Edit > Select All does the same while the output has the focus.
  await page.evaluate(() => window.getSelection()?.removeAllRanges());
  await page.evaluate(() =>
    (window as unknown as { __fake: Fake }).__fake.menu("select-all"),
  );
  expect(await selected()).toContain("Ready.");

  // Right-click shows the output's menu; Clear Output empties it.
  await output(page).click({ button: "right" });
  expect(
    await page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.textMenus),
  ).toMatchObject([{ clear: true }]);
  // Select All, then Copy, both from the menu: all of the output, a line each.
  await page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.menu("text-select-all"));
  const all = await selected();
  await output(page).dispatchEvent("contextmenu", { clientX: 300, clientY: 300 });
  expect(await page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.textMenus.at(-1))).toEqual({
    copy: true,
    clear: true,
    paste: null,
  });
  await page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.menu("text-copy"));
  const copied = await page.evaluate(() => (window as unknown as { __fake: { copiedText: string } }).__fake.copiedText);
  expect(copied).toBe(all);
  expect(copied.trim().split("\n").length).toBe(await output(page).locator(".line").count());
  await page.evaluate(() =>
    (window as unknown as { __fake: Fake }).__fake.menu("clear-output"),
  );
  await expect(output(page)).toHaveText("");
});

test("Clear empties the output and the status, not the problem marks", async ({ page }) => {
  await start(page);
  await chooseBoard(page);
  await typeAtStart(page, "oops\n");
  await page.getByTitle(/^Verify/).click();
  await expect(status(page)).toContainText("Build failed");
  await expect(tab(page, "main.v").locator(".problem-icon.error")).toBeVisible();
  await expect(tab(page, "main.v")).toHaveAttribute("title", /^1 error\n/);
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(output(page)).toHaveText("");
  await expect(status(page)).toHaveText("Ready.");
  await expect(tab(page, "main.v").locator(".problem-icon.error")).toBeVisible();
});

test("the output can be hidden and comes back for a build", async ({ page }) => {
  await start(page);
  await chooseBoard(page);
  await page.getByRole("button", { name: /Hide/ }).click();
  await expect(output(page)).toBeHidden();
  // The one-line status bar stays.
  await expect(page.locator(".status-bar")).toBeVisible();

  await page.getByTitle(/^Verify/).click();
  await expect(output(page)).toBeVisible();
  await expect(status(page)).toContainText("Build succeeded");
});

test("the output comes back only on errors if the setting says so", async ({ page }) => {
  await start(page);
  await menu(page, "settings");
  const dialog = page.getByRole("dialog", { name: "Settings" });
  await expect(dialog.getByLabel("Show the output:")).toHaveValue("onCommand");
  await dialog.getByLabel("Show the output:").selectOption("onError");
  await dialog.getByRole("button", { name: "OK" }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole("button", { name: /Hide/ }).click();
  await expect(output(page)).toBeHidden();
  // A build that succeeds leaves it hidden...
  await page.getByTitle(/^Verify/).click();
  await expect(status(page)).toContainText("Build succeeded");
  await expect(output(page)).toBeHidden();
  // ...and one that fails brings it back.
  await typeAtStart(page, "oops\n");
  await page.getByTitle(/^Verify/).click();
  await expect(status(page)).toContainText("Build failed");
  await expect(output(page)).toBeVisible();
});

test("dragging the divider to the bottom hides the output", async ({ page }) => {
  await start(page);
  const divider = page.locator(".divider");
  const before = await page.locator(".console-area").boundingBox();
  const box = (await divider.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, page.viewportSize()!.height - 2, {
    steps: 5,
  });
  await page.mouse.up();
  await expect(output(page)).toBeHidden();
  await expect(page.locator(".status-bar")).toBeVisible();
  // Show brings it back at its earlier height.
  await page.getByRole("button", { name: /^Show ▴/ }).click();
  await expect(output(page)).toBeVisible();
  const after = await page.locator(".console-area").boundingBox();
  expect(Math.round(after!.height)).toBe(Math.round(before!.height));
  // Hidden again, the divider can be dragged back up to show it.
  await page.getByRole("button", { name: /Hide/ }).click();
  await expect(output(page)).toBeHidden();
  const low = (await divider.boundingBox())!;
  await page.mouse.move(low.x + low.width / 2, low.y + low.height / 2);
  await page.mouse.down();
  await page.mouse.move(low.x + low.width / 2, low.y - 200, { steps: 5 });
  await page.mouse.up();
  await expect(output(page)).toBeVisible();
  await expect(page.getByRole("button", { name: /Hide/ })).toBeVisible();
  const dragged = await page.locator(".console-area").boundingBox();
  expect(dragged!.height).toBeGreaterThan(150);
});

test("shows the design diagram and goes to a block's source", async ({ page }) => {
  await start(page);
  await chooseBoard(page);
  type Fake = {
    menu: (id: string) => void;
    diagramShown: { key: string; module: string | null } | null;
    diagramClick: (key: string, file: string, line: number) => void;
  };
  await page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.menu("show-diagram"));
  await expect(status(page)).toContainText("Diagram ready");
  // The backend opens the Diagram window, a window of its own, on main.
  const shown = await page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.diagramShown);
  expect(shown?.module).toBeNull();
  // No dialog in the main window: it stays usable.
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // A click on a block in it shows its source line in the editor.
  await page.evaluate(
    (key) => (window as unknown as { __fake: Fake }).__fake.diagramClick(key, "main.v", 3),
    shown!.key,
  );
  await expect(page.locator(".cm-activeLine")).toBeVisible();
  // Another project's click is ignored.
  await page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.diagramClick("other", "main.v", 1));
});

test("the Diagram window can ask for the diagram of a deeper module", async ({ page }) => {
  await start(page);
  await chooseBoard(page);
  type Fake = {
    menu: (id: string) => void;
    diagramShown: { key: string; module: string | null } | null;
    diagramRequest: (key: string, module: string | null) => void;
    diagramEnded: { key: string; problem: string | null }[];
  };
  const shown = () => page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.diagramShown);
  const ended = () => page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.diagramEnded.map((e) => e.problem));
  const ask = (key: string, module: string | null) =>
    page.evaluate(([k, m]) => (window as unknown as { __fake: Fake }).__fake.diagramRequest(k!, m), [key, module]);
  await page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.menu("show-diagram"));
  await expect(status(page)).toContainText("Diagram ready");
  const key = (await shown())!.key;
  await ask(key, "uart");
  await expect.poll(async () => (await shown())?.module).toBe("uart");
  await expect.poll(ended).toEqual([null]);
  // Back to main, once Verify made it out of date.
  await ask(key, "main");
  await expect.poll(async () => (await shown())?.module).toBeNull();
  await expect.poll(ended).toEqual([null, null]);
  // Not another project's.
  await ask("other", "uart");
  await expect.poll(ended).toEqual([null, null, "Its project isn't the open one."]);
  expect((await shown())?.module).toBeNull();
  // A design with errors: the window gets the reason.
  await typeAtStart(page, "oops\n");
  await ask(key, "uart");
  await expect.poll(async () => (await ended()).length).toBe(4);
  expect((await ended())[3]).toContain("See Logix IDE's output.");
});

test("the editor's right-click menu shows the diagram of the module at the cursor", async ({ page }) => {
  await start(page);
  await chooseBoard(page);
  type Fake = {
    menu: (id: string) => void;
    editorMenuModule: string | null;
    diagramShown: { key: string; module: string | null } | null;
  };
  await page.locator(".cm-content").click({ button: "right" });
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.editorMenuModule))
    .toBe("main");
  await page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.menu("show-module-diagram"));
  await expect(status(page)).toContainText("Diagram ready");
  // main is the top module: the diagram starts there.
  const shown = await page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.diagramShown);
  expect(shown?.module).toBeNull();

  // Another module at the cursor. While it's prepared, the status says of
  // which module: every text it shows is kept, since it's soon done.
  await page.locator(".cm-content").click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("\nmodule counter; endmodule");
  await page.evaluate(() => {
    const texts: string[] = [];
    Object.assign(window, { __statuses: texts });
    new MutationObserver(() => texts.push(document.querySelector(".status-message")?.textContent?.replace(/\s+/g, " ").trim() ?? "")).observe(
      document.body,
      { subtree: true, childList: true, characterData: true },
    );
  });
  await page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.menu("show-module-diagram"));
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.diagramShown?.module))
    .toBe("counter");
  await expect(status(page)).toContainText("Diagram ready");
  const statuses = await page.evaluate(() => (window as unknown as { __statuses: string[] }).__statuses);
  // With its percentage next to the bar, from the start (the user's request, 2026-12-23).
  expect(statuses).toContain("Preparing the diagram of counter… 0%");
  expect(statuses).toContain("Preparing the diagram of counter… 42%");
});

test("developer settings show one banner for the whole session", async ({ page }) => {
  await page.goto("/?developerSettings");
  const banner = page.getByRole("status").filter({ hasText: "developer configuration" });
  await expect(banner).toHaveText(
    "Using a developer configuration. See Help > System Info for details.",
  );
  // Hovering it lists the settings, Logix IDE's and the engine's.
  await expect(banner).toHaveAttribute("title", "LOGIX_DEV_ENGINE_FOLDER\nLOGIX_ENGINE_CHANNEL");
  // Still there once setup is done.
  await expect(output(page)).toContainText("Ready.");
  await expect(banner).toBeVisible();
});

test("no banner without developer settings", async ({ page }) => {
  await start(page);
  await expect(page.getByText("developer configuration")).toHaveCount(0);
});

test("a newer Logix IDE shows a banner with Download and an x", async ({ page }) => {
  type Fake = { newerDismissed: number; newerPageOpened: number };
  const fake = () => page.evaluate(() => (window as unknown as { __fake: Fake }).__fake);
  await page.goto("/?newerIde");
  await expect(output(page)).toContainText("Ready.");
  const banner = page.getByRole("status").filter({ hasText: "is available" });
  await expect(banner).toContainText("Logix IDE 2026.12.01 is available (you have 2026.11.22).");
  await banner.getByRole("button", { name: "Download…" }).click();
  await expect.poll(async () => (await fake()).newerPageOpened).toBe(1);
  // Download leaves it, so it can be found again; the x hides it.
  await expect(banner).toBeVisible();
  await banner.getByRole("button", { name: "Hide for a week" }).click();
  await expect(banner).toHaveCount(0);
  expect((await fake()).newerDismissed).toBe(1);
});

test("Check for Updates says a newer Logix IDE is out, in the output and the banner", async ({ page }) => {
  type Fake = { newerPageOpened: number; updateFindsNewer: unknown };
  await start(page);
  const url = "https://github.com/openlogix/logix-ide/releases/tag/2026-12-01";
  await page.evaluate((url) => {
    (window as unknown as { __fake: Fake }).__fake.updateFindsNewer = {
      version: "2026.12.01",
      current: "2026.11.22",
      url,
      wrongDate: false,
    };
  }, url);
  await menu(page, "check-for-updates");
  const text = "Logix IDE 2026.12.01 is available (you have 2026.11.22).";
  await expect(page.locator(".banner.newer")).toContainText(text);
  await expect(status(page)).toContainText(text);
  // What changed, then the new version, its page and Ready.
  await expect(output(page).locator(".line", { hasText: url })).toHaveCount(1);
  const lines = (await output(page).locator(".line").allInnerTexts()).map((l) => l.trim());
  expect(lines.slice(-4)).toEqual([
    "Updated logix-catalog to 2026.11.30.",
    text,
    `Download it from ${url}`,
    "Ready.",
  ]);
  await output(page).getByRole("link", { name: url }).click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.newerPageOpened))
    .toBe(1);
});

test("a Logix IDE with a wrong date is told which version to get", async ({ page }) => {
  await start(page);
  await page.evaluate(() => {
    (window as unknown as { __fake: { updateFindsNewer: unknown } }).__fake.updateFindsNewer = {
      version: "2026.12.23",
      current: "2036.12.12",
      url: "https://github.com/openlogix/logix-ide/releases/tag/2026-12-23",
      wrongDate: true,
    };
  });
  await menu(page, "check-for-updates");
  const text = "Something is wrong with this version's date. We recommend Logix IDE 2026.12.23.";
  await expect(page.locator(".banner.newer")).toContainText(text);
  await expect(status(page)).toContainText(text);
  await expect(output(page)).toContainText("Download it from https://github.com/openlogix/logix-ide/releases/tag/2026-12-23");
});

test("no newer-version banner when this is the newest", async ({ page }) => {
  await start(page);
  await expect(page.getByText("is available")).toHaveCount(0);
});

test("Check for Updates shows the progress and what changed", async ({ page }) => {
  await start(page);
  type Fake = { holdUpdates: boolean; finishUpdates: () => void };
  await page.evaluate(() => ((window as unknown as { __fake: Fake }).__fake.holdUpdates = true));
  await menu(page, "check-for-updates");
  await expect(output(page)).toContainText("Checking for updates…");
  await expect(output(page)).toContainText("Downloading logix-catalog 2026.11.30...");
  // While a package downloads, the status bar shows it, with its
  // percentage and a progress bar, as setup does.
  const bar = page.locator(".status-bar");
  await expect(bar.locator(".setup-detail")).toHaveText("Downloading logix-catalog 2026.11.30 42%");
  await expect(bar.locator("progress")).toHaveAttribute("value", "0.42");
  await page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.finishUpdates());
  // Done: the bar goes, the result stays.
  await expect(bar.locator("progress")).toHaveCount(0);
  await expect(bar.locator(".setup-detail")).toHaveCount(0);
  await expect(output(page)).toContainText("Updated logix-catalog to 2026.11.30.");
  await expect(status(page)).toContainText("Updated logix-catalog to 2026.11.30.");
  // Once in the output, not twice (the status line was written again).
  await expect(output(page).locator(".line", { hasText: "Updated logix-catalog to 2026.11.30." })).toHaveCount(1);
});

test("examples Check for Updates brings show at once, without a restart", async ({ page }) => {
  await start(page);
  const dialog = page.getByRole("dialog", { name: "Examples" });
  const search = dialog.getByPlaceholder("Search boards and examples");
  await menu(page, "examples");
  await search.fill("fresh-from-update");
  await expect(dialog.getByRole("button", { name: /^fresh-from-update/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  type Fake = { updateBringsExample: boolean };
  await page.evaluate(() => ((window as unknown as { __fake: Fake }).__fake.updateBringsExample = true));
  await menu(page, "check-for-updates");
  await expect(status(page)).toContainText("Updated logix-catalog to 2026.11.30.");
  await menu(page, "examples");
  await search.fill("fresh-from-update");
  await expect(dialog.getByRole("button", { name: /^fresh-from-update/ })).toBeVisible();
});

test("Upload asks which device when several fit the board", async ({ page }) => {
  await start(page);
  await chooseBoard(page, "Alhambra II");
  await page.evaluate(() => {
    const f = (window as unknown as { __fake: { uploadDevices: unknown[] } }).__fake;
    const device = (serial: string, level: string) => ({
      id: `usb:1-${serial}:0403:6010:${serial}`,
      label: "Alhambra II v1.0A (AlhambraBits, 0403:6010)", likelyBoards: ["alhambra-ii"],
      vid: "0403", pid: "6010", manufacturer: "AlhambraBits",
      product: "Alhambra II v1.0A", serialNumber: serial,
      boards: [{ board: "alhambra-ii", level }], buildMatch: level,
    });
    f.uploadDevices = [device("A1", "strong"), device("B2", "strong")];
  });
  await menu(page, "upload");
  const picker = page.getByRole("dialog", { name: "Choose a Device" });
  await expect(picker.getByRole("button", { name: "Help", exact: true })).toBeVisible();
  await expect(picker).toContainText("2 connected devices could be the Alhambra II");
  await expect(picker).toContainText("serial B2 · Strong match");
  await expect(status(page)).toContainText("Choose the device to upload to.");
  // Up and Down move between the devices' Upload buttons.
  const uploads = picker.getByRole("button", { name: "Upload" });
  await uploads.first().focus();
  await page.keyboard.press("ArrowDown");
  await expect(uploads.nth(1)).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(uploads.first()).toBeFocused();
  await picker.getByRole("listitem").filter({ hasText: "serial B2" }).getByRole("button", { name: "Upload" }).click();
  await expect(picker).toBeHidden();
  await expect(output(page)).toContainText("Programmed the flash of the Alhambra II");
  expect(
    await page.evaluate(
      () => (window as unknown as { __fake: { uploadedDevice: string } }).__fake.uploadedDevice,
    ),
  ).toBe("usb:1-B2:0403:6010:B2");
});

// Windows: a board whose programmer needs WinUSB, which it doesn't have
// yet (FTDI's driver). Upload asks first, then installs it and programs the board.
test("Upload offers the WinUSB driver a board needs", async ({ page }) => {
  type Fake = {
    uploadDevices: unknown[];
    uploadDriver: unknown;
    sameIdsMessage: string | null;
    confirmAnswer: boolean;
    confirms: { title: string; okLabel: string }[];
    driverInstalls: { device: string; allowSameIds: boolean }[];
    driverStatuses: string[];
    uploadedDevice: string;
  };
  const fake = (p: Page) => p.evaluate(() => (window as unknown as { __fake: Fake }).__fake);
  await start(page);
  await chooseBoard(page, "Alhambra II");
  await page.evaluate(() => {
    const f = (window as unknown as { __fake: Fake }).__fake;
    f.uploadDevices = [{
      id: "usb:1-2:0403:6010:", label: "USB device (0403:6010)", likelyBoards: [],
      vid: "0403", pid: "6010", manufacturer: "", product: "", serialNumber: "",
      boards: [{ board: "alhambra-ii", level: "weak" }], buildMatch: "weak", driver: null,
    }];
    f.uploadDriver = { needed: "winusb", interface: 0, current: "ftdibus", ready: false };
  });
  // Asked in Logix IDE's own dialog. Declined: nothing is installed, and
  // Upload says why it stopped.
  await menu(page, "upload");
  const ask = page.getByRole("alertdialog", { name: "Install the board's USB driver?" });
  await expect(ask).toContainText("To program the Alhambra II, Windows needs to use the WinUSB driver for it.");
  await expect(ask).toContainText("What happens");
  await ask.getByRole("button", { name: "Cancel" }).click();
  await expect(ask).toHaveCount(0);
  await expect(status(page)).toContainText("Cancelled: the driver wasn't installed. Nothing was uploaded");
  expect((await fake(page)).driverInstalls).toEqual([]);

  // Agreed, while another device with the same USB IDs is connected: asked
  // again, then installed for all, and the board is programmed.
  await page.evaluate(() => {
    const f = (window as unknown as { __fake: Fake }).__fake;
    f.sameIdsMessage = "Another connected device has the same USB IDs (0403:6010): Dual RS232-HS.";
  });
  await menu(page, "upload");
  await page.getByRole("alertdialog", { name: "Install the board's USB driver?" }).getByRole("button", { name: "Install Driver" }).click();
  const same = page.getByRole("alertdialog", { name: "Other devices of the same kind are connected" });
  await expect(same).toContainText("Dual RS232-HS");
  await same.getByRole("button", { name: "Continue for All" }).click();
  await expect(output(page)).toContainText("Installed the WinUSB driver for the Alhambra II.");
  await expect(output(page)).toContainText("Programmed the flash of the Alhambra II");
  const f = await fake(page);
  expect(f.driverInstalls).toEqual([{ device: "usb:1-2:0403:6010:", allowSameIds: true }]);
  // The status said so while the driver was installed, not "Uploading…".
  expect(f.driverStatuses).toEqual(["Installing the board's driver, which may take a minute or two…"]);
  // Programmed with the device's ID after the driver (its serial number now read).
  expect(f.uploadedDevice).toBe("usb:1-2:0403:6010:FT1");

  // Next time the driver is ready: no question.
  await menu(page, "upload");
  await expect(status(page)).toContainText("Upload succeeded");
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
});

// Linux: a board without a udev rule can't be opened. Upload asks first,
// then adds the rule (Linux asks for the password) and programs the board.
test("Upload offers the udev rule a board needs", async ({ page }) => {
  type Fake = {
    uploadDevices: unknown[];
    uploadDriver: unknown;
    driverInstalls: { device: string; allowSameIds: boolean }[];
    driverStatuses: string[];
  };
  const fake = (p: Page) => p.evaluate(() => (window as unknown as { __fake: Fake }).__fake);
  await start(page);
  await chooseBoard(page, "Alhambra II");
  await page.evaluate(() => {
    const f = (window as unknown as { __fake: Fake }).__fake;
    f.uploadDevices = [{
      id: "usb:1-2:0403:6010:", label: "USB device (0403:6010)", likelyBoards: [],
      vid: "0403", pid: "6010", manufacturer: "", product: "", serialNumber: "",
      boards: [{ board: "alhambra-ii", level: "weak" }], buildMatch: "weak", driver: null,
    }];
    f.uploadDriver = { needed: "udev-rule", interface: null, current: null, ready: false };
  });
  await menu(page, "upload");
  const ask = page.getByRole("alertdialog", { name: "Let your user account program the board?" });
  await expect(ask).toContainText("To program the Alhambra II, Linux needs a udev rule that lets your user account use it.");
  await expect(ask).toContainText("Linux asks for your password.");
  // The output says why Upload stopped, and waits for the answer.
  // No "Ready." right after it (a background notice may still follow).
  await expect(output(page)).toContainText(/The board needs a udev rule first\.(?!\s*Ready\.)/);
  await ask.getByRole("button", { name: "Cancel" }).click();
  await expect(status(page)).toContainText("Cancelled: the udev rule wasn't added. Nothing was uploaded");
  // The answer ends the output, then Ready. A background notice (such as
  // the language server timing out on a slow runner) may come before or
  // after it, but no "Ready." while Upload waits for the answer.
  await expect(output(page)).toContainText(
    /The board needs a udev rule first\.(?:(?!Ready\.)[\s\S])*Cancelled: the udev rule wasn't added\. Nothing was uploaded: choose Upload again when you're ready\.\s*Ready\./,
  );
  expect((await fake(page)).driverInstalls).toEqual([]);

  await menu(page, "upload");
  await page.getByRole("alertdialog", { name: "Let your user account program the board?" }).getByRole("button", { name: "Add udev Rule" }).click();
  await expect(output(page)).toContainText("Added a udev rule for the Alhambra II.");
  await expect(output(page)).toContainText("Programmed the flash of the Alhambra II");
  const f = await fake(page);
  expect(f.driverInstalls).toEqual([{ device: "usb:1-2:0403:6010:", allowSameIds: false }]);
  expect(f.driverStatuses).toEqual(["Adding the board's udev rule…"]);
});

// A failed driver change shows the engine's reason, and its details in the
// log: such as the commands to run when Linux can't ask for the password.
test("Connected Devices shows why a driver change failed", async ({ page }) => {
  type Fake = { usb: unknown[]; driverError: { message: string; details: string } | null; menu: (id: string) => void };
  await start(page);
  await page.evaluate(() => {
    const f = (window as unknown as { __fake: Fake }).__fake;
    f.usb = [{
      id: "usb:1-4:0403:6010:", label: "Alhambra II v1.0A (AlhambraBits, 0403:6010)", likelyBoards: ["alhambra-ii"],
      vid: "0403", pid: "6010", manufacturer: "AlhambraBits", product: "Alhambra II v1.0A", serialNumber: "",
      boards: [{ board: "alhambra-ii", level: "strong" }], buildMatch: null,
      driver: { needed: "udev-rule", interface: null, current: null, ready: false },
    }];
    f.driverError = {
      message: "Linux can't ask for your password here (no password dialog). Run the commands in the details in a terminal instead.",
      details: "sudo udevadm control --reload-rules\nsudo udevadm trigger",
    };
    f.menu("devices");
  });
  const dialog = page.getByRole("dialog", { name: "Connected Devices" });
  await dialog.getByRole("button", { name: "Add udev Rule…" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Add udev Rule" }).click();
  const work = dialog.locator("section.work");
  await expect(work.locator(".work-status.error")).toContainText("Linux can't ask for your password here");
  await work.getByRole("button", { name: /Show log/ }).click();
  await expect(work.locator(".work-output")).toContainText("Failed: Linux can't ask for your password here");
  await expect(work.locator(".work-output")).toContainText("sudo udevadm control --reload-rules");
  await expect(work.locator(".work-output")).toContainText("sudo udevadm trigger");
});

test("Connected Devices installs and removes a board's driver", async ({ page }) => {
  type Fake = {
    usb: unknown[];
    driverInstalls: { device: string }[];
    driverRemovals: string[];
    driverHold: Promise<void> | null;
    release: () => void;
    menu: (id: string) => void;
  };
  await start(page);
  await page.evaluate(() => {
    const f = (window as unknown as { __fake: Fake }).__fake;
    f.usb = [{
      id: "usb:1-4:0403:6010:", label: "Alhambra II v1.0A (AlhambraBits, 0403:6010)", likelyBoards: ["alhambra-ii"],
      vid: "0403", pid: "6010", manufacturer: "AlhambraBits", product: "Alhambra II v1.0A", serialNumber: "",
      boards: [{ board: "alhambra-ii", level: "strong" }], buildMatch: null,
      driver: { needed: "winusb", interface: 0, current: "ftdibus", ready: false },
    }];
    f.menu("devices");
  });
  const dialog = page.getByRole("dialog", { name: "Connected Devices" });
  await expect(dialog).toContainText("Driver: needs WinUSB on USB interface 0 to program the board (it has FTDI's driver now).");
  // While it installs, the dialog's bottom shows it with the engine's
  // phase and output (held here as Windows' prompt would).
  await page.evaluate(() => {
    const f = (window as unknown as { __fake: Fake }).__fake;
    f.driverHold = new Promise((resolve) => (f.release = resolve));
  });
  await dialog.getByRole("button", { name: "Install Driver…" }).click();
  // Asked in Logix IDE's own dialog, above Connected Devices.
  const ask = page.getByRole("alertdialog", { name: "Install the board's USB driver?" });
  await expect(ask).toContainText("Right now Windows uses FTDI's driver for it.");
  await ask.getByRole("button", { name: "Install Driver" }).click();
  const work = dialog.locator("section.work");
  await expect(work).toContainText("Installing the board's driver, which may take a minute or two…");
  await expect(work).toContainText("Waiting for permission");
  await expect(work.locator(".spinner")).toBeVisible();
  // The log is collapsed by default.
  await expect(work.locator(".work-output")).toHaveCount(0);
  await page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.release());
  await expect(dialog).toContainText("Driver: WinUSB, ready to program the board.");
  // Ended: the status line says so in green, and the log ends the same way.
  await expect(work.locator(".work-status.ok")).toContainText("Installed the WinUSB driver for the Alhambra II.");
  await expect(work.locator(".spinner")).toHaveCount(0);
  await work.getByRole("button", { name: /Show log/ }).click();
  await expect(work.locator(".work-output")).toContainText("$ wdi-simple.exe --vid 0x0403 --pid 0x6010");
  const installEnd = (await work.locator(".work-output").textContent())?.trim().split("\n").slice(-2);
  expect(installEnd?.[0]).toMatch(/^Done in \d+ s\.$/);
  expect(installEnd?.[1]).toBe("Installed the WinUSB driver for the Alhambra II.");
  await expect(status(page)).toContainText("Installed the WinUSB driver for the Alhambra II");
  // Remove, then Cancel: the panel shows that, not the install before it.
  await dialog.getByRole("button", { name: "Remove Driver…" }).click();
  await page.getByRole("alertdialog", { name: "Remove the board's USB driver?" }).getByRole("button", { name: "Cancel" }).click();
  await expect(work.locator(".work-status.error")).toHaveText("Cancelled: the driver wasn't removed.");
  await expect(status(page)).toContainText("Cancelled: the driver wasn't removed.");
  await dialog.getByRole("button", { name: "Remove Driver…" }).click();
  await page.getByRole("alertdialog", { name: "Remove the board's USB driver?" }).getByRole("button", { name: "Remove Driver" }).click();
  await expect(dialog).toContainText("it has FTDI's driver now");
  await expect(work.locator(".work-output")).toContainText("$ pnputil /delete-driver oem12.inf");
  // One line each: how long it took, what was done, what Windows does now.
  const removeEnd = (await work.locator(".work-output").textContent())?.trim().split("\n").slice(-3);
  expect(removeEnd?.[0]).toMatch(/^Done in \d+ s\.$/);
  expect(removeEnd?.slice(1)).toEqual([
    "Removed the WinUSB driver for the Alhambra II.",
    "Windows uses its original driver again.",
  ]);
  // Refresh starts over: no status or log of the change before.
  await dialog.getByRole("button", { name: "Refresh" }).click();
  await expect(work.locator(".work-status")).toHaveCount(0);
  // Close, at the bottom.
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const f = await page.evaluate(() => (window as unknown as { __fake: Fake }).__fake);
  expect(f.driverInstalls.map((i) => i.device)).toEqual(["usb:1-4:0403:6010:"]);
  expect(f.driverRemovals).toEqual(["usb:1-4:0403:6010:"]);
});

// Windows: a board with FTDI's driver can't be opened, so its names are
// unknown. It's listed first, before devices that aren't boards, and says
// which board it may be (the user's requests, 2026-11-14).
test("Connected Devices lists a board with no driver first, and says what it may be", async ({ page }) => {
  type Fake = { usb: unknown[]; unreachable: unknown[]; menu: (id: string) => void };
  await start(page);
  await chooseBoard(page, "Alhambra II");
  await page.evaluate(() => {
    const f = (window as unknown as { __fake: Fake }).__fake;
    f.usb = [{
      id: "usb:1-1:046d:c52b:", label: "USB Receiver (Logitech, 046d:c52b)", likelyBoards: [],
      vid: "046d", pid: "c52b", manufacturer: "Logitech", product: "USB Receiver", serialNumber: "",
      boards: [], buildMatch: null, driver: null,
    }];
    f.unreachable = [{
      id: "usb:1-4:0403:6010:", label: "USB device (0403:6010)", vid: "0403", pid: "6010",
      action: "install_drivers", actionDescription: "Install the driver this device needs.",
      driver: { needed: "winusb", interface: 0, current: "ftdibus", ready: false },
      boards: [{ board: "alhambra-ii", level: "weak" }, { board: "icestick", level: "weak" }],
    }];
    f.menu("devices");
  });
  const dialog = page.getByRole("dialog", { name: "Connected Devices" });
  await expect(dialog.locator("li.device button.device-toggle .name")).toHaveText([
    "USB device (0403:6010)",
    "USB Receiver (Logitech, 046d:c52b)",
  ]);
  await expect(dialog).toContainText(
    "This may be your Alhambra II (the board selected in the toolbar): it has the same USB IDs. It needs its driver first, so it can be programmed.",
  );
  await expect(dialog.getByRole("button", { name: /^Boards with these USB IDs\s*2$/ })).toBeVisible();
  await dialog.getByRole("button", { name: "Install Driver…" }).click();
  await page.getByRole("alertdialog", { name: "Install the board's USB driver?" }).getByRole("button", { name: "Install Driver" }).click();
  await expect(dialog.locator("section.work")).toContainText("Installed the WinUSB driver for the Alhambra II.");
});

test("lists the connected devices", async ({ page }) => {
  await start(page);
  await chooseBoard(page, "Alhambra II");
  await page.evaluate(() => (window as unknown as { __fake: { useAlhambra: () => void } }).__fake.useAlhambra());
  await page.evaluate(() =>
    (window as unknown as { __fake: { menu: (id: string) => void } }).__fake.menu(
      "devices",
    ),
  );
  const dialog = page.getByRole("dialog", { name: "Connected Devices" });
  await expect(dialog).toContainText("Alhambra II v1.0A (AlhambraBits, 0403:6010)");
  // Its USB values: a group, closed, then a table in USB's own terms, the
  // device's strings without quotes, then its serial ports.
  const usb = dialog.getByRole("button", { name: "USB values" }).first();
  await expect(usb).toHaveAttribute("aria-expanded", "false");
  await expect(dialog.getByRole("table", { name: "USB values" })).toHaveCount(0);
  await usb.click();
  const values = dialog.getByRole("table", { name: "USB values" }).first();
  await expect(values.getByRole("row", { name: /^iSerialNumber/ })).toHaveText(/FTATANKC/);
  await expect(values.getByRole("row", { name: /^idVendor/ })).toHaveText(/0403/);
  // The port, with the engine's description on a line of its own.
  await expect(values.getByRole("row", { name: /^Serial port/ }).first().locator("td div")).toHaveText([
    "/dev/cu.usbserial-FTATANKC0 (USB interface 0)",
    "USB device (0403:6010)'s programming port",
  ]);
  // The device is a group, open, with its matches as a bullet list.
  const device = dialog.getByRole("button", { name: /Alhambra II v1.0A/ });
  await expect(device).toHaveAttribute("aria-expanded", "true");
  const matches = dialog.getByRole("button", { name: /^Matching boards/ });
  await expect(matches).toHaveAttribute("aria-expanded", "true");
  await expect(dialog.locator("ul.boards li")).toHaveText(["Alhambra II (selected)"]);
  // A strong match: the weaker ones aren't listed.
  await expect(dialog.getByRole("button", { name: /^Other possible boards/ })).toHaveCount(0);
  // Copy: all of it as text, for a problem report.
  await dialog.getByRole("button", { name: "Copy", exact: true }).click();
  await expect(dialog.locator(".copy-note")).toHaveText("Copied.");
  const copied = await page.evaluate(() => (window as unknown as { __fake: { copiedText: string | null } }).__fake.copiedText);
  expect(copied).toMatch(/^Connected Devices\nSelected board: Alhambra II \(alhambra-ii\)\n\nAlhambra II v1\.0A \(AlhambraBits, 0403:6010\)\n  ID: usb:/);
  expect(copied).toContain("  Matching boards: Alhambra II");
  // The device collapses, to skip it.
  await device.click();
  await expect(device).toHaveAttribute("aria-expanded", "false");
  await expect(matches).toHaveCount(0);
  await page.keyboard.press("Escape");

  // A device with no strong match: its boards under Other possible
  // matches, closed until clicked.
  await page.evaluate(() => {
    (window as unknown as { __fake: { usb: unknown[] } }).__fake.usb = [
      {
        id: "usb:1-4:0403:6010:", label: "Dual RS232-HS (FTDI, 0403:6010)", likelyBoards: [],
        vid: "0403", pid: "6010", manufacturer: "FTDI",
        product: "Dual RS232-HS", serialNumber: "", buildMatch: null, driver: null,
        boards: [{ board: "alchitry-au", level: "weak" }, { board: "icestick", level: "weak" }],
      },
    ];
    (window as unknown as { __fake: { menu: (id: string) => void } }).__fake.menu("devices");
  });
  const others = dialog.getByRole("button", { name: /^Other possible boards\s*2$/ });
  await expect(others).toHaveAttribute("aria-expanded", "false");
  await others.click();
  await expect(dialog.getByRole("button", { name: /^Alchitry Au/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  // The toolbar's Detected / Not detected status opens it too.
  await page.getByRole("button", { name: /^(Detected|Not detected)$/ }).click();
  await expect(dialog).toBeVisible();
});

test("a project's boards folder, edited outside Logix IDE, adds its own boards", async ({ page }) => {
  type Fake = {
    customBoardsOnDisk: Record<string, Record<string, string>>;
    taskBoardsFolder: unknown;
    scannedBoardsFolder: unknown;
  };
  const folder = "/Users/you/Documents/OpenLogix/IDE/mine";
  // boards/my-upduino.json, as users write it, so editors check the file.
  const myBoard = {
    $schema: "https://www.openlogix.org/schemas/logix-board-v1.json",
    name: "My UPduino",
    fpga_id: "ice40up5k-sg48",
    variants: [
      {
        selector: { connection: "usb", memory: "flash" }, programmer: "iceprog",
        args: "-d d:${BUS}/${DEV} ${BITSTREAM}",
        usb: { vid: "0403", pid: "6014" }, tested: false,
      },
    ],
  };
  /** Writes (or, with null, deletes) boards/my-upduino.json on the fake disk, as another editor would. */
  const writeFile = async (text: string | null) => {
    await page.evaluate(
      ([dir, t]) => {
        const disk = (window as unknown as { __fake: Fake }).__fake.customBoardsOnDisk;
        if (t === null) delete disk[dir as string];
        else disk[dir as string] = { "my-upduino": t as string };
        // The IDE checks the file when the window gets the focus back.
        window.dispatchEvent(new Event("focus"));
      },
      [folder, text],
    );
  };
  await page.goto(`/?recents=${folder}`);
  await writeFile(JSON.stringify(myBoard, null, 2));
  await expect(output(page)).toContainText("Ready.");
  await page.getByRole("button", { name: /mine/ }).click();
  // Not a tab: it's edited outside Logix IDE.
  await expect(tab(page, "main.v")).toBeVisible();
  await expect(tab(page, "my-upduino.json")).toHaveCount(0);

  // Listed first in "Custom boards" (expanded), and first in its
  // family's group too, with the board icon and a tooltip saying
  // where it comes from.
  await boardButton(page).click();
  await expect(page.locator(".group").first()).toContainText("Custom boards");
  await expect(
    page.locator(".group").first().locator("xpath=following-sibling::li[1]"),
  ).toHaveText(/My UPduino/);
  // (The current board's group, iCE40, opens by itself.)
  const first = page
    .locator(".group", { hasText: "Lattice iCE40" })
    .locator("xpath=following-sibling::li[1]");
  await expect(first).toHaveText(/My UPduino/);
  await expect(first.locator(".custom")).toHaveCount(1);
  await expect(first.locator(".custom")).toHaveText("(custom)");
  await expect(first).toHaveAttribute("title", "Custom board, in this project: boards/my-upduino.json\nFPGA: Lattice iCE40 ICE40UP5K-SG48 (5k)");
  await page.getByRole("combobox").fill("My UPduino");
  await page.getByRole("option", { name: "My UPduino (custom)", exact: true }).first().click();
  // Its project options: the current project, with the change note, and
  // no examples or new projects, saying why.
  const options = page.getByRole("dialog", { name: "Examples" });
  await expect(options.getByRole("heading")).toHaveText("Project options for custom board “My UPduino”");
  await expect(options.locator(".current .note .point").first()).toHaveText(/^Board: UPduino v3\.1 → My UPduino\. Same FPGA: /);
  await expect(options.locator(".custom-note")).toContainText("Custom boards have no examples");
  await expect(options.getByRole("button", { name: /^bare-minimum/ })).toHaveCount(0);
  await expect(options.getByRole("button", { name: /^blinky/ })).toHaveCount(0);
  // Not applied until chosen.
  await expect(boardButton(page)).toHaveText(/UPduino v3\.1/);
  await changeTheBoard(page);
  await expect(options).toBeHidden();
  await expect(boardButton(page)).toHaveText(/My UPduino/);
  await expect(boardButton(page).locator(".custom")).toHaveCount(1);
  await expect(boardButton(page)).toHaveAttribute("title", "Board: My UPduino\nCustom board, in this project: boards/my-upduino.json");
  // The Board Explorer lists it with the catalog's boards, marked as in the picker.
  await page.getByRole("button", { name: "Show the board in the Board Explorer" }).click();
  const explorer = page.getByRole("dialog", { name: "Board Explorer" });
  await expect(explorer.getByLabel("Details")).toContainText("Custom board");
  await expect(explorer.getByLabel("Details")).toContainText("This project: boards/my-upduino.json");
  const mine = explorer.locator(".item.selected");
  await expect(mine).toHaveText(/My UPduino/);
  await expect(mine.locator(".custom")).toHaveAttribute("title", "Custom board, in this project: boards/my-upduino.json");
  await page.keyboard.press("Escape");

  // The project folder goes with every task and device scan (the engine
  // reads the file there), and the output says where the board is from.
  await menu(page, "verify");
  await expect(status(page)).toContainText("Build succeeded");
  await expect(output(page)).toContainText("The board is a custom board, in this project: boards/my-upduino.json.");
  const fake = () => page.evaluate(() => (window as unknown as { __fake: Fake }).__fake);
  expect((await fake()).taskBoardsFolder).toBe(folder);
  await expect.poll(async () => (await fake()).scannedBoardsFolder).toBe(folder);

  // Broken in another editor: its problems go to the output at line and
  // column, the board list says so in one line and leaves its boards out,
  // and there's no banner.
  await writeFile("oops");
  // At the file's full path: it's edited outside Logix IDE. Noticed in the
  // background, so "Ready." comes again after it: it's always last when idle.
  await expect(output(page)).toContainText(`${folder}/boards/my-upduino.json:1:1: error: Expected value.`);
  await expect(output(page)).toContainText(/Expected value\.\s*Ready\.\s*$/);
  await expect(page.locator(".banner")).toHaveCount(0);
  await boardButton(page).click();
  // The note is in the Custom boards group, which stays, empty.
  await expect(page.locator(".problem-note")).toContainText("boards folder has problems");
  await expect(page.locator(".group").first()).toContainText("Custom boards");
  await expect(page.locator(".group").first().locator(".count")).toHaveText("0");
  await page.getByRole("combobox").fill("My UPduino");
  await expect(page.getByRole("option", { name: "My UPduino (custom)", exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape");
  // A task stops with the same problems.
  await menu(page, "verify");
  await expect(output(page)).toContainText(`${folder}/boards/my-upduino.json:1:1: error: Expected value.`);
  // The status line counts them rather than repeating them.
  await expect(status(page)).toHaveText(
    "Build failed: the project's boards folder has problems.",
  );

  // Fixed: said once, and the boards are back.
  await writeFile(JSON.stringify(myBoard));
  await expect(output(page)).toContainText("boards folder has no problems now.");
  await expect(output(page)).toContainText(/has no problems now\.\s*Ready\.\s*$/);
  await boardButton(page).click();
  await expect(page.locator(".problem-note")).toHaveCount(0);
  // In Custom boards and in its iCE40 group.
  await expect(page.getByRole("option", { name: "My UPduino (custom)", exact: true })).toHaveCount(2);
  await page.keyboard.press("Escape");

  // Deleted: its boards and the group go.
  await writeFile(null);
  await boardButton(page).click();
  await expect(page.locator(".group", { hasText: "Custom boards" })).toHaveCount(0);
  await page.getByRole("combobox").fill("My UPduino");
  await expect(page.getByRole("option", { name: "My UPduino (custom)", exact: true })).toHaveCount(0);
});

test("Simulate runs the open file's testbench, else asks which one and remembers it", async ({ page }) => {
  await start(page);
  type Fake = { lastRun: { task?: string; target?: string | null } | null };
  const ran = () =>
    page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.lastRun?.target ?? null);
  const forget = () =>
    page.evaluate(() => ((window as unknown as { __fake: Fake }).__fake.lastRun = null));
  const simulate = page.getByTitle(/^Simulate/);
  // Blinky, with a second testbench.
  await page.getByTitle(/^New file/).click();
  await page.locator(".tab-input").fill("blink_tb.v");
  await page.keyboard.press("Enter");
  await expect(page.locator(".tab-input")).toHaveCount(0);
  // main.v: its own testbench.
  await tab(page, "main.v").click();
  await expect(simulate).toHaveAttribute("title", "Simulate main_tb.v: run it and show its signals");
  // The pin file has no testbench of its own, and none was simulated yet:
  // Simulate is enabled and asks which one.
  await tab(page, "pinout.pcf").click();
  await expect(simulate).toBeEnabled();
  await expect(simulate).toHaveAttribute("title", /asks which testbench/);
  await simulate.click();
  const picker = page.getByRole("dialog", { name: "Choose a Testbench" });
  await expect(picker.getByRole("button", { name: "Help", exact: true })).toBeVisible();
  await expect(picker.getByRole("listitem")).toHaveText([/main_tb\.v/, /blink_tb\.v/]);
  await picker.getByRole("listitem").filter({ hasText: "blink_tb.v" }).getByRole("button").click();
  await expect(picker).toHaveCount(0);
  await expect.poll(ran).toBe("blink_tb.v");
  await expect(status(page)).toHaveText(/^Simulation done/);
  // Next time it runs that one without asking.
  await expect(simulate).toHaveAttribute("title", "Simulate blink_tb.v: run it and show its signals");
  await forget();
  await simulate.click();
  await expect.poll(ran).toBe("blink_tb.v");
  await expect(picker).toHaveCount(0);
  // An open testbench is the one Simulate runs.
  await tab(page, "main_tb.v").click();
  await expect(simulate).toHaveAttribute("title", "Simulate main_tb.v: run it and show its signals");
});

test("Simulate shows the signals in the Waveforms window, which opens source lines", async ({ page }) => {
  await start(page);
  type Fake = {
    waveOpenSource: (at: { key: string; file: string; line: number }) => void;
    lastRun?: { key: string };
  };
  await menu(page, "simulate");
  await expect(status(page)).toHaveText(/^Simulation done in [\d.]+ s\. The Waveforms window shows the signals\.$/);
  await expect(page.locator(".status-bar .spinner")).toHaveCount(0);
  // A signal's declaration, asked for in the Waveforms window.
  const key = await page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.lastRun?.key ?? "");
  await page.evaluate(
    (key) => (window as unknown as { __fake: Fake }).__fake.waveOpenSource({ key, file: "main_tb.v", line: 3 }),
    key,
  );
  await expect(tab(page, "main_tb.v").first()).toHaveClass(/active/);
});

test("the Board Explorer shows the board's FPGA and the boards with the same FPGA", async ({ page }) => {
  await start(page);
  await chooseBoard(page, "Alhambra II");
  // The board picker: the FPGA as a hover hint, and search by it.
  await boardButton(page).click();
  await page.getByRole("combobox").fill("hx4k");
  const alhambra = page.getByRole("option", { name: "Alhambra II", exact: true }).first();
  await expect(alhambra).toHaveAttribute("title", "FPGA: Lattice iCE40 ICE40HX4K-TQ144 (8k)");
  await page.keyboard.press("Escape");

  // The ⓘ next to the board opens the Explorer at the board.
  await page.getByRole("button", { name: "Show the board in the Board Explorer" }).click();
  const explorer = page.getByRole("dialog", { name: "Board Explorer" });
  const details = explorer.getByLabel("Details");
  await expect(details.getByRole("heading", { level: 3 })).toHaveText("Alhambra II");
  await expect(details).toContainText("ICE40HX4K-TQ144");
  await expect(details).toContainText("Lattice iCE40");
  await expect(details).toContainText(".pcf");
  await expect(details).toContainText("USB · Flash (default)");
  // Each way's command, with the engine's placeholders, closed until asked for.
  const command = details.locator("details.command").first();
  await expect(command.locator("code")).toBeHidden();
  await command.getByText("Command").click();
  await expect(command.locator("code")).toHaveText(/^openfpgaloader .*\$\{BITSTREAM\}/);
  // Its resources, from the engine's catalog.
  const resources = details.locator("table.resources");
  await expect(resources.getByRole("row", { name: /^Clock|clk/ }).first()).toContainText("12 MHz");
  // It's selected in the Boards list, its family's group open.
  await expect(explorer.getByRole("tab", { name: "Boards" })).toHaveAttribute("aria-selected", "true");
  await expect(explorer.locator(".item.selected")).toHaveText(/Alhambra II/);
  await expect(explorer.getByRole("button", { name: "Select This Board" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(explorer).toBeHidden();

  // Tools > Board Explorer opens it too. A board with the same FPGA shows its own details; Back returns.
  await menu(page, "board-explorer");
  await expect(details.getByRole("heading", { level: 3 })).toHaveText("Alhambra II");
  const back = explorer.getByRole("button", { name: "Back" });
  await expect(back).toHaveCount(0);
  await details.getByRole("button", { name: "AZUKAR v2" }).click();
  await expect(details.getByRole("heading", { level: 3 })).toHaveText("AZUKAR v2");
  await back.click();
  await expect(details.getByRole("heading", { level: 3 })).toHaveText("Alhambra II");
  // Select This Board picks the board shown, as the board picker does.
  await details.getByRole("button", { name: "AZUKAR v2" }).click();
  await explorer.getByRole("button", { name: "Select This Board" }).click();
  await expect(explorer).toBeHidden();
  await changeTheBoard(page);
  await expect(boardButton(page)).toHaveText(/AZUKAR v2/);
});

test("the Board Explorer links families, FPGAs, boards and examples", async ({ page }) => {
  await start(page);
  await menu(page, "board-explorer");
  const explorer = page.getByRole("dialog", { name: "Board Explorer" });
  const details = explorer.getByLabel("Details");
  const title = details.getByRole("heading", { level: 3 });
  // Families: every family the engine supports, with or without boards.
  await explorer.getByRole("tab", { name: "Families" }).click();
  const list = explorer.getByRole("list", { name: "Families" });
  await expect(list.getByRole("button")).toHaveCount(8);
  await list.getByRole("button", { name: /Gowin GW5A/ }).click();
  await expect(title).toHaveText("Gowin GW5A");
  await expect(details).toContainText("No boards yet.");
  await expect(details).toContainText("FPGAs48");
  // A family's FPGA, then its board, then the board's example, and back up by links.
  await explorer.getByRole("tab", { name: "FPGAs" }).click();
  await explorer.getByRole("searchbox").fill("up5k-sg48");
  await explorer.getByRole("button", { name: /^ICE40UP5K-SG48/ }).click();
  await expect(title).toHaveText("ICE40UP5K-SG48");
  await expect(details).toContainText("ice40up5k-sg48");
  await details.getByRole("button", { name: "iCEBreaker", exact: true }).click();
  await expect(title).toHaveText("iCEBreaker");
  await expect(explorer.getByRole("tab", { name: "Boards" })).toHaveAttribute("aria-selected", "true");
  await details.getByRole("button", { name: "blinky" }).click();
  await expect(title).toHaveText("blinky");
  await details.getByRole("button", { name: "Lattice iCE40" }).click();
  await expect(title).toHaveText("Lattice iCE40");
  // Open Example opens the example shown.
  await explorer.getByRole("button", { name: "Back" }).click();
  await expect(title).toHaveText("blinky");
  await explorer.getByRole("button", { name: "Open Example" }).click();
  await expect(explorer).toBeHidden();
  await expect(status(page)).toHaveText("Opened example icebreaker/blinky.");
});

// Up and Down move through lists (the user's request, 2026-11-18: Up and
// Down only, no Left and Right); Tab goes from list to list.
test("Up and Down move through the lists", async ({ page }) => {
  await page.goto("/");
  await expect(output(page)).toContainText("Ready.");
  await page.getByRole("button", { name: "Examples…" }).click();
  const dialog = page.getByRole("dialog", { name: "Examples" });
  const boards = dialog.getByRole("list", { name: "Boards" });
  const examples = dialog.getByRole("list", { name: "Examples" });
  const focused = page.locator(":focus");
  // Down from the search field: the selected board.
  const first = await boards.locator("button.selected").textContent();
  await page.keyboard.press("ArrowDown");
  await expect(boards.locator("button.selected")).toBeFocused();
  // Down to the next entry: a board is selected as a click would; a
  // family's toggle only takes the focus. Up comes back.
  await page.keyboard.press("ArrowDown");
  await expect(focused).not.toHaveText(first ?? "");
  if (!(await focused.evaluate((el) => el.classList.contains("family-toggle")))) {
    await expect(focused).toHaveClass(/selected/);
  }
  await page.keyboard.press("ArrowUp");
  await expect(boards.locator("button.selected")).toHaveText(first ?? "");
  await expect(boards.locator("button.selected")).toBeFocused();
  // Tab: on to the examples list, one stop; Down selects the next example.
  await page.keyboard.press("Tab");
  const ex = examples.getByRole("button");
  await expect(ex.first()).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(ex.nth(1)).toBeFocused();
  await expect(ex.nth(1)).toHaveClass(/selected/);
  await page.keyboard.press("ArrowUp");
  await expect(ex.first()).toHaveClass(/selected/);
  // Enter opens it.
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(tab(page, "pinout.pcf")).toBeVisible();

  // The file tab menu, as a native one: nothing highlighted when it opens,
  // Down goes to its first item, then the next; Escape closes.
  await tab(page, "pinout.pcf").click({ button: "right" });
  const menuItems = page.getByRole("menu").getByRole("menuitem");
  const enabled = menuItems.and(page.locator(":enabled"));
  await expect(enabled.first()).not.toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(enabled.first()).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(enabled.nth(1)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  // Its keys work while it's open even when something else, such as the
  // editor, has the focus: Down goes to its first item.
  await tab(page, "pinout.pcf").click({ button: "right" });
  await page.locator(".cm-content").focus();
  await page.keyboard.press("ArrowDown");
  await expect(enabled.first()).toBeFocused();
  await page.locator(".cm-content").focus();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);

  // The Board Explorer: after a click on an item (which macOS doesn't
  // focus by itself), Down shows the next one.
  await menu(page, "board-explorer");
  const explorer = page.getByRole("dialog", { name: "Board Explorer" });
  const items = explorer.locator("button.item");
  await items.first().click();
  await expect(items.first()).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(items.nth(1)).toBeFocused();
  await expect(items.nth(1)).toHaveClass(/selected/);
  await page.keyboard.press("Escape");
});

test("examples show their summary and notes, selected or not", async ({ page }) => {
  await page.goto("/");
  await expect(output(page)).toContainText("Ready.");
  await page.getByRole("button", { name: "Examples…" }).click();
  const dialog = page.getByRole("dialog", { name: "Examples" });
  await dialog.getByRole("searchbox").fill("Primer 20K Lite");
  const blinky = dialog.getByRole("button", { name: /^blinky/ });
  const points = ["Blinks a segment of a 7-segment PMOD", "Not yet tried on the board."];
  await expect(blinky.locator(".point")).toHaveText(points);
  // Not selected: the note still shows.
  await dialog.getByRole("button", { name: /^bare-minimum/ }).click();
  await expect(blinky).not.toHaveClass(/selected/);
  await expect(blinky.locator(".point")).toHaveText(points);
});

test("a failed command's banner says why, with one red line", async ({ page }) => {
  await start(page);
  await page.evaluate(() => {
    (window as unknown as { __fake: { saveAsError: unknown } }).__fake.saveAsError = {
      message: "Couldn't save the project.",
      details:
        "Couldn't save the project.: /Users/you/fpga/blinky is inside a Logix IDE project. Choose another location.",
    };
  });
  await menu(page, "save-as");
  // The reason is in the banner, so the closed output doesn't hide it.
  await expect(page.getByRole("alert")).toContainText(
    "Couldn't save the project. /Users/you/fpga/blinky is inside a Logix IDE project. Choose another location.",
  );
  // The status line repeats the message without a second red line.
  await expect(status(page)).toHaveText("Couldn't save the project.");
  await expect(page.locator(".status-bar")).not.toHaveClass(/error/);
});

test("selects a board from the connected devices", async ({ page }) => {
  await start(page);
  await page.evaluate(() => (window as unknown as { __fake: { useAlhambra: () => void } }).__fake.useAlhambra());
  await pickBoard(page, "Arty A7-35T (Xilinx, Artix7)");
  await changeTheBoard(page);
  await page.evaluate(() =>
    (window as unknown as { __fake: { menu: (id: string) => void } }).__fake.menu(
      "devices",
    ),
  );
  const dialog = page.getByRole("dialog", { name: "Connected Devices" });
  await expect(dialog.locator("ul.boards li")).toHaveText(["Alhambra II"]);
  // The board's name is a link that selects it, as the board picker does.
  await dialog.getByRole("button", { name: "Alhambra II", exact: true }).click();
  await expect(dialog).toBeHidden();
  await changeTheBoard(page);
  await expect(boardButton(page)).toHaveText(/Alhambra II/);
});

test("settings change the theme and font size", async ({ page }) => {
  await start(page);
  const menu = (id: string) =>
    page.evaluate(
      (id) =>
        (window as unknown as { __fake: { menu: (id: string) => void } }).__fake.menu(id),
      id,
    );
  await menu("settings");
  const dialog = page.getByRole("dialog", { name: "Settings" });
  await expect(dialog.getByLabel("Projects folder location:")).toHaveValue(
    "/Users/you/Documents/OpenLogix/IDE",
  );

  // A bad value is reported and the dialog stays open.
  await dialog.getByLabel("Editor font size:").fill("99");
  await dialog.getByRole("button", { name: "OK" }).click();
  await expect(dialog).toContainText("between 8 and 32");

  await dialog.getByLabel("Editor font size:").fill("18");
  await dialog.getByLabel("Theme:").selectOption("dark");
  await dialog.getByRole("button", { name: "Browse" }).click();
  await expect(dialog.getByLabel("Projects folder location:")).toHaveValue("/Users/you/fpga");
  await dialog.getByRole("button", { name: "OK" }).click();
  await expect(dialog).toBeHidden();

  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  const fontSize = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue("--editor-font-size"),
  );
  expect(fontSize.trim()).toBe("18px");
});

test("a tab's right-click menu has the commands for its file", async ({ page }) => {
  await start(page);
  await chooseBoard(page);
  type Fake = { diagramShown: { key: string; module: string | null } | null };
  await tab(page, "main.v").first().click({ button: "right" });
  const menu = page.getByRole("menu");
  await expect(menu.getByRole("menuitem", { name: "Auto Format" })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "Run Test" })).toHaveCount(0);
  await menu.getByRole("menuitem", { name: "Show Module Diagram" }).click();
  await expect(status(page)).toContainText("Diagram ready");
  // main.v's module is main, the top module: the whole design.
  const shown = await page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.diagramShown);
  expect(shown?.module).toBeNull();
});

test("the Serial Monitor opens the board's serial port, shows what arrives and sends what's typed", async ({ page }) => {
  type Fake = {
    serialOpened: { port: string; baud: number; device: string | null }[];
    serialSent: string[];
    serialReceive: (text: string, events?: string[]) => void;
    savedBaud: number | null | undefined;
  };
  const fake = () => page.evaluate(() => (window as unknown as { __fake: Fake }).__fake);
  page.on("console", (m) => console.log("PAGE", m.text()));
  await start(page);
  await menu(page, "serial-monitor");
  const monitor = page.getByRole("log", { name: "Serial Monitor output" });
  // Opened by itself: the board's UART, as Logix Engine marks it, with the device.
  await expect(monitor).toContainText("Opened /dev/cu.usbmodem114202 (the iCESugar v1.5, interface 2) at 115200 baud.");
  // Its state in words, on the switch that changes it.
  const connection = page.getByRole("switch", { name: "Connection" });
  await expect(connection).toHaveText("Connected");
  await expect(connection).toHaveAttribute("aria-checked", "true");
  // Ready to type, with no click first, once the port is open: each key goes
  // out as it's pressed (Line buffer off, the default).
  await expect(page.getByRole("textbox", { name: "Keys to send" })).toBeFocused();
  await expect(page.getByRole("textbox", { name: "Message to send" })).toBeHidden();
  // Line buffer on: a bar to type a line in, ready to type.
  await page.getByRole("checkbox", { name: "Line buffer" }).check();
  await expect(page.getByRole("textbox", { name: "Message to send" })).toBeFocused();
  expect((await fake()).serialOpened).toEqual([
    { port: "/dev/cu.usbmodem114202", baud: 115200, device: "usb:1-1.4.2:1d50:602b:07000001004300413100001056313032a5a5a5a500000000" },
  ]);
  // A click disconnects, and another connects again.
  await connection.click();
  await expect(connection).toHaveText("Disconnected");
  await expect(page.getByRole("status").filter({ hasText: "Disconnected. Click Disconnected to connect again." })).toBeVisible();
  await connection.click();
  await expect(connection).toHaveText("Connected");
  await expect.poll(async () => (await fake()).serialOpened.length).toBe(2);
  // Said to be the board's, from its data, in the port's hover text.
  await expect(page.locator(".monitor .port select")).toHaveAttribute(
    "title",
    "The iCESugar v1.5's serial port\n/dev/cu.usbmodem114202\nDevice: DAPLink CMSIS-DAP (MuseLab, 1d50:602b)\nUSB interface 2",
  );
  // Text from the board, in pieces, becomes lines.
  await page.evaluate(() => {
    const f = (window as unknown as { __fake: Fake }).__fake;
    f.serialReceive("Hello from ");
    f.serialReceive("your FPGA board\r\n");
  });
  await expect(monitor.locator(".line").nth(-2)).toHaveText("Hello from your FPGA board");
  // A typed line goes out with the chosen ending, and the board echoes it.
  const input = page.getByRole("textbox", { name: "Message to send" });
  await input.fill("AB");
  await input.press("Enter");
  await expect.poll(async () => (await fake()).serialSent).toEqual(["AB\n"]);
  await expect(monitor.locator(".line").nth(-2)).toHaveText("AB");
  // The line feed started the next line at once, empty, as in a terminal.
  await expect(monitor.locator(".line").last()).toHaveText("");
  // Local echo shows a sent line too, exactly as sent, before the board's echo.
  await page.getByRole("checkbox", { name: "Local echo" }).check();
  await input.fill("CD");
  await input.press("Enter");
  await expect.poll(async () => (await fake()).serialSent).toEqual(["AB\n", "CD\n"]);
  await expect(monitor.locator(".line").nth(-3)).toHaveText("CD");
  await expect(monitor.locator(".line").nth(-2)).toHaveText("CD");
  await page.getByRole("checkbox", { name: "Local echo" }).uncheck();
  // Without Line buffer: no message bar; typed in the output, each key goes
  // out as it's pressed, with a cursor where the next character shows.
  await page.getByRole("checkbox", { name: "Line buffer" }).uncheck();
  await expect(input).toBeHidden();
  await monitor.click();
  await expect(monitor.locator(".caret")).toHaveCount(1);
  await page.keyboard.type("xy");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await fake()).serialSent.slice(2)).toEqual(["x", "y", "\b", "\n"]);
  // The board's echo of the backspace moved back, and the line ended there.
  await expect(monitor.locator(".line").nth(-2)).toHaveText("x");
  // Select All, by its shortcut while typing there or in the right-click
  // menu, selects the monitor's text alone, and typing goes on after it.
  type Menus = { textMenus: unknown[]; menu: (id: string) => void };
  const selected = () => page.evaluate(() => window.getSelection()!.toString());
  // The unfinished last line, with the caret, included.
  await page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.serialReceive("last, open"));
  for (const select of [
    () => page.keyboard.press("Meta+a"),
    () => page.evaluate(() => (window as unknown as { __fake: Menus }).__fake.menu("select-all")),
    async () => {
      await monitor.click({ button: "right" });
      expect(await page.evaluate(() => (window as unknown as { __fake: Menus }).__fake.textMenus.at(-1))).toMatchObject({
        clear: true,
      });
      await page.evaluate(() => (window as unknown as { __fake: Menus }).__fake.menu("text-select-all"));
    },
  ]) {
    await page.evaluate(() => window.getSelection()!.removeAllRanges());
    await monitor.click();
    await expect(page.getByRole("textbox", { name: "Keys to send" })).toBeFocused();
    await select();
    expect(await selected()).toContain("Hello from your FPGA board");
    expect(await selected()).toContain("last, open");
    expect(await selected()).not.toContain("module main");
  }
  await page.keyboard.type("z");
  await expect.poll(async () => (await fake()).serialSent.at(-1)).toBe("z");
  // Back from the Output tab, keys go to the board with no click first.
  await page.getByRole("tab", { name: "Output" }).click();
  await page.getByRole("tab", { name: "Serial Monitor" }).click();
  await expect(page.getByRole("textbox", { name: "Keys to send" })).toBeFocused();
  await expect(monitor.locator(".caret")).toHaveCount(1);
  await page.getByRole("checkbox", { name: "Line buffer" }).check();
  await expect(input).toBeVisible();
  // The engine's notes, such as a pause for Upload, show in the output.
  await page.evaluate(() =>
    (window as unknown as { __fake: Fake }).__fake.serialReceive("", [
      "Closing the serial port while the board is programmed.",
    ]),
  );
  await expect(monitor).toContainText("Closing the serial port while the board is programmed.");
  // Clear empties the tab shown: the Serial Monitor here, not the output.
  // So does the right-click menu's Clear Output.
  await page.evaluate(() => (window as unknown as { __fake: Menus }).__fake.menu("clear-output"));
  await expect(monitor.locator(".line")).toHaveCount(0);
  await page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.serialReceive("again\r\n"));
  await expect(monitor).toContainText("again");
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(monitor.locator(".line")).toHaveCount(0);
  await expect(output(page)).toBeHidden();
  await page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.serialReceive("Hello from your FPGA board\r\n"));
  await expect(monitor.locator(".line").nth(-2)).toHaveText("Hello from your FPGA board");
  // Scrolled up to read, new lines don't pull it down; at the end, they do.
  await page.evaluate(() => {
    const f = (window as unknown as { __fake: Fake }).__fake;
    for (let i = 0; i < 60; i++) f.serialReceive(`line ${i}\r\n`);
  });
  await expect(monitor.locator(".line").nth(-2)).toHaveText("line 59");
  // The monitor learns of a scroll from its scroll event, which comes
  // after the scroll itself, so each scroll here waits for it, as a
  // person's scroll has always fired before more text arrives.
  const scrollTo = (top: "start" | "end") =>
    monitor.evaluate(
      (el, top) =>
        new Promise<void>((done) => {
          el.addEventListener("scroll", () => done(), { once: true });
          el.scrollTop = top === "start" ? 0 : el.scrollHeight;
        }),
      top,
    );
  await scrollTo("start");
  await page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.serialReceive("more\r\n"));
  await expect(monitor.locator(".line").nth(-2)).toHaveText("more");
  expect(await monitor.evaluate((el) => el.scrollTop)).toBe(0);
  await scrollTo("end");
  await page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.serialReceive("last\r\n"));
  await expect.poll(() => monitor.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight)).toBeLessThan(8);
  // Timestamps show and hide the times of every line, then two spaces.
  await page.getByRole("checkbox", { name: "Timestamps" }).check();
  await expect(monitor.locator(".line").nth(-2)).toHaveText(/^\d\d:\d\d:\d\d\.\d\d\d {2}last$/);
  await page.getByRole("checkbox", { name: "Timestamps" }).uncheck();
  await expect(monitor.locator(".line").nth(-2)).toHaveText("last");
  // The Output tab and back: the monitor kept its lines.
  await page.getByRole("tab", { name: "Output" }).click();
  await expect(output(page)).toBeVisible();
  await expect(output(page)).toContainText("Ready.");
  await page.getByRole("tab", { name: "Serial Monitor" }).click();
  await expect(monitor).toContainText("Hello from your FPGA board");
  // Ready to type again, with no click first.
  await expect(input).toBeFocused();
  // Another speed reopens the port at it, and is saved with the project.
  await page.getByRole("combobox", { name: "Baud rate" }).selectOption("9600");
  await expect.poll(async () => (await fake()).serialOpened.at(-1)?.baud).toBe(9600);
  await menu(page, "save-as");
  await expect.poll(async () => (await fake()).savedBaud).toBe(9600);
});

test("the Serial Monitor waits for a board that's away, and opens its port when it's back", async ({ page }) => {
  type Fake = {
    usb: unknown;
    serialOpened: { port: string }[];
    serialReceive: (text: string, events?: string[]) => void;
  };
  const unplug = (away: boolean) =>
    page.evaluate((away) => ((window as unknown as { __fake: Fake }).__fake.usb = away ? [] : null), away);
  const opened = () => page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.serialOpened.length);
  await start(page);
  // No board when the tab is first shown: its port opens once it's there.
  await unplug(true);
  await menu(page, "serial-monitor");
  const connection = page.getByRole("switch", { name: "Connection" });
  await expect(connection).toHaveText("Waiting…");
  await expect(page.getByRole("status").filter({ hasText: "No serial port found. Waiting for one to appear." })).toBeVisible();
  await unplug(false);
  await expect(connection).toHaveText("Connected");
  expect(await opened()).toBe(1);
  // The board went away: Logix Engine's session waits, nothing is opened here.
  await page.evaluate(() =>
    (window as unknown as { __fake: Fake }).__fake.serialReceive("", ["The serial port went away: it's reopened when the board is back."]),
  );
  await expect(connection).toHaveText("Waiting…");
  // A click stops waiting; another waits again, for the same port.
  await unplug(true);
  await connection.click();
  await expect(connection).toHaveText("Disconnected");
  await connection.click();
  await expect(connection).toHaveText("Waiting…");
  await expect(page.getByRole("status").filter({ hasText: "/dev/cu.usbmodem114202, isn't there" })).toBeVisible();
  expect(await opened()).toBe(1);
  await unplug(false);
  await expect(connection).toHaveText("Connected");
  expect(await opened()).toBe(2);
  // Once disconnected, a board that comes back isn't connected to.
  await unplug(true);
  await connection.click();
  await unplug(false);
  await page.waitForTimeout(1500);
  await expect(connection).toHaveText("Disconnected");
  expect(await opened()).toBe(2);
});

test("the Serial Monitor shows control characters in a small box each, sent ones with Local echo too", async ({ page }) => {
  type Fake = { serialReceive: (text: string) => void; serialSent: string[] };
  await start(page);
  await menu(page, "serial-monitor");
  const monitor = page.getByRole("log", { name: "Serial Monitor output" });
  await expect(monitor).toContainText("Opened");
  await page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.serialReceive("Bye\x04 ^D\x1b[31mred\r\nend"));
  // In the board's text, what Copy gives: as characters.
  await expect(monitor.locator(".line").nth(-2)).toHaveText("Bye^D ^D^[[31mred");
  const marks = monitor.locator(".control");
  await expect(marks).toHaveText(["^D", "^["]);
  await expect(marks.first()).toHaveAttribute("title", "Ctrl+D, byte 4 (0x04): end of transmission");
  // Sent with Local echo: the echo and the board's own, as the fake sends it back.
  await page.getByRole("checkbox", { name: "Local echo" }).check();
  await monitor.click();
  await page.keyboard.press("Control+d");
  await expect(marks).toHaveText(["^D", "^[", "^D", "^D"]);

  // Each is one character to select: whole or not at all, wherever a drag
  // ends in it.
  const box = (await marks.first().boundingBox())!;
  const selected = () => page.evaluate(() => window.getSelection()!.toString());
  const y = box.y + box.height / 2;
  // How much plain text a drag takes depends on the font, so the checks look
  // only at the boxes: without the whole ones, no part of one is left.
  const drag = async (from: number, to: number) => {
    // A drag that starts in selected text moves that text instead.
    await page.evaluate(() => window.getSelection()!.removeAllRanges());
    await page.mouse.move(from, y);
    await page.mouse.down();
    await page.mouse.move(to, y, { steps: 5 });
    await page.mouse.up();
    return selected();
  };
  const results: string[] = [];
  for (const at of [0.25, 0.45, 0.6, 0.8]) {
    const x = box.x + box.width * at;
    results.push(await drag(box.x - 30, x), await drag(box.x + box.width + 22, x));
  }
  results.push(await drag(box.x + 3, box.x + box.width - 3));
  for (const r of results) expect(r.replace(/\^[D[]/g, "")).not.toMatch(/[\^D[]/);
  expect(results.at(-1)).toBe("^D");
  // A drag past it takes it whole.
  expect(await drag(box.x - 60, box.x + box.width + 1)).toMatch(/e\^D$/);
  // A triple click on one selects its line, as on the text around it.
  await marks.first().click({ clickCount: 3 });
  expect((await selected()).trim()).toBe("Bye^D ^D^[[31mred");
  // After a click on one, typing still goes to the board.
  await marks.first().click();
  await page.keyboard.press("k");
  expect((await page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.serialSent)).join("")).toContain("k");
});

test("the Serial Monitor copies control characters as they are, and pastes and sends Ctrl keys without Line buffer", async ({
  page,
}) => {
  type Fake = {
    serialReceive: (text: string) => void;
    serialSent: string[];
    menu: (id: string) => void;
    clipboard: string;
    copiedText: string;
    textMenus: { copy: boolean; clear: boolean; paste: boolean | null }[];
  };
  const get = <K extends keyof Fake>(k: K) =>
    page.evaluate((k) => (window as unknown as { __fake: Fake }).__fake[k], k) as Promise<Fake[K]>;
  const choose = (id: string) =>
    page.evaluate((id) => (window as unknown as { __fake: Fake }).__fake.menu(id), id);
  const sent = async () => (await get("serialSent")).join("");
  await start(page);
  await menu(page, "serial-monitor");
  const monitor = page.getByRole("log", { name: "Serial Monitor output" });
  await expect(monitor).toContainText("Opened");
  await page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.serialReceive("Bye\x04 ^D\x1b[31m\x00\r\nend"));
  const marks = monitor.locator(".control");
  await expect(marks).toHaveText(["^D", "^[", "^@"]);

  // Copy, from the right-click menu: all of it, then one box. Byte 0 can't
  // be in Windows' clipboard text, so it's copied as shown.
  await monitor.click({ button: "right" });
  expect((await get("textMenus")).at(-1)).toEqual({ copy: false, clear: true, paste: true });
  await choose("text-select-all");
  await monitor.click({ button: "right" });
  await choose("text-copy");
  await expect.poll(() => get("copiedText")).toMatch(/^Opened [^\n]*\nBye\x04 \^D\x1b\[31m\^@\nend$/);
  const box = (await marks.first().boundingBox())!;
  const drag = async () => {
    // A drag that starts in selected text moves that text instead.
    await page.evaluate(() => window.getSelection()!.removeAllRanges());
    await page.mouse.move(box.x + 3, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width - 3, box.y + box.height / 2, { steps: 5 });
    await page.mouse.up();
  };
  await drag();
  await monitor.dispatchEvent("contextmenu");
  await choose("text-copy");
  await expect.poll(() => get("copiedText")).toBe("\x04");

  // The right-click menu's Paste, and a paste with the selected text's
  // focus: to the board, byte for byte.
  await page.evaluate(() => ((window as unknown as { __fake: Fake }).__fake.clipboard = "one\x04"));
  await choose("text-paste");
  await expect.poll(sent).toBe("one\x04");
  await drag();
  // The system's copy and paste, as the keys and the menu bar's items do:
  // the box is one byte there too, and goes back to the board as one.
  const events = await monitor.evaluate((el) => {
    const data = new DataTransfer();
    el.dispatchEvent(new ClipboardEvent("copy", { clipboardData: data, bubbles: true, cancelable: true }));
    const accepts = !el.dispatchEvent(new Event("beforepaste", { bubbles: true, cancelable: true }));
    const text = data.getData("text/plain");
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    return { accepts, text };
  });
  expect(events).toEqual({ accepts: true, text: "\x04" });
  await expect.poll(sent).toBe("one\x04\x04");

  // Ctrl keys no shortcut uses, and Escape.
  await monitor.click({ position: { x: 300, y: 5 } });
  for (const k of ["Control+g", "Control+l", "Escape"]) await page.keyboard.press(k);
  await expect.poll(sent).toBe("one\x04\x04\x07\x0c\x1b");

  // With Line buffer, no Paste in the output's menu: the bar takes it.
  await page.getByRole("checkbox", { name: "Line buffer" }).check();
  await monitor.click({ button: "right" });
  expect((await get("textMenus")).at(-1)?.paste).toBe(null);
  await page.keyboard.press("Control+g");
  expect(await sent()).toBe("one\x04\x04\x07\x0c\x1b");
});

test("the Serial Monitor's message bar takes control characters as part of the line", async ({ page }) => {
  type Fake = { serialSent: string[]; menu: (id: string) => void };
  const sent = () => page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.serialSent);
  await start(page);
  await menu(page, "serial-monitor");
  await page.getByRole("checkbox", { name: "Line buffer" }).check();
  const input = page.getByRole("textbox", { name: "Message to send" });
  const boxes = input.locator(".control");
  await expect(input).toBeFocused();

  // Each key's box is in the line, and nothing is sent before Enter.
  await page.keyboard.type("a");
  for (const k of ["Control+d", "Control+c", "Control+k", "Control+l", "Escape"]) await page.keyboard.press(k);
  await page.keyboard.type("b");
  await expect(boxes).toHaveText(["^D", "^C", "^K", "^L", "^["]);
  await expect(boxes.first()).toHaveAttribute("title", "Ctrl+D, byte 4 (0x04): end of transmission");
  expect(await sent()).toEqual([]);
  // A box is one character to the cursor and Backspace.
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Backspace");
  await expect(boxes).toHaveText(["^D", "^C", "^K", "^["]);
  await page.keyboard.type("x");
  await page.keyboard.press("Enter");
  await expect.poll(sent).toEqual(["a\x04\x03\x0bx\x1bb\n"]);
  await expect(boxes).toHaveCount(0);
  await expect(input).toBeFocused();
  // Up brings the whole line back, control characters included.
  await page.keyboard.press("ArrowUp");
  await expect(boxes).toHaveText(["^D", "^C", "^K", "^["]);
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await sent()).length).toBe(2);
  expect((await sent())[1]).toBe((await sent())[0]);

  // Pasted ones show too; a pasted line break sends its line, and the rest
  // stays. The board gets what the line showed.
  const paste = (text: string) =>
    input.evaluate((el, text) => {
      const data = new DataTransfer();
      data.setData("text/plain", text);
      el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    }, text);
  await paste("p\x07\tq");
  await expect(boxes).toHaveText(["^G", "^I"]);
  expect((await sent()).length).toBe(2);
  await paste("1\r\n2\x04\n3");
  await expect.poll(async () => (await sent()).slice(2)).toEqual(["p\x07\tq1\n", "2\x04\n"]);
  await expect(input).toHaveText("3");
  await expect(input).toBeFocused();

  // Edit > Select All is the line's, and what's typed takes its place.
  await page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.menu("select-all"));
  await paste("m\x04n");
  // A triple click on a box selects the line, as on its text.
  await boxes.first().click({ clickCount: 3 });
  // A line feed (Ctrl+J) is part of the line as well.
  await paste("z");
  if (/^Mac/.test(await page.evaluate(() => navigator.platform))) {
    await page.keyboard.press("Control+j");
    await page.keyboard.type("y");
    await page.getByRole("button", { name: "Send" }).click();
    await expect.poll(async () => (await sent()).at(-1)).toBe("z\ny\n");
  } else {
    await page.getByRole("button", { name: "Send" }).click();
    await expect.poll(async () => (await sent()).at(-1)).toBe("z\n");
  }
  // The cursor is drawn, and a long line stays one line high.
  await input.click();
  await page.keyboard.type("long ".repeat(60));
  expect((await input.boundingBox())!.height).toBeLessThan(40);
});

test("the Serial Monitor shows bytes in hex, and sends bytes typed in hex", async ({ page }) => {
  type Fake = { serialReceiveBytes: (b: number[]) => void; serialSentBytes: number[][] };
  const receive = (b: number[]) =>
    page.evaluate((b) => (window as unknown as { __fake: Fake }).__fake.serialReceiveBytes(b), b);
  const sent = () => page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.serialSentBytes);
  await start(page);
  await menu(page, "serial-monitor");
  const monitor = page.getByRole("log", { name: "Serial Monitor output" });
  await expect(monitor).toContainText("Opened");
  // What came before is there in both views.
  await receive([0x48, 0x69, 0x0d, 0x0a, 0xff]);
  const text = page.getByRole("button", { name: "Text", exact: true });
  const hex = page.getByRole("button", { name: "Hex", exact: true });
  await expect(text).toHaveAttribute("aria-pressed", "true");
  await hex.click();
  // The choices left are at the right, next to the help button.
  const right = async (l: Locator) => {
    const b = (await l.boundingBox())!;
    return b.x + b.width;
  };
  const last = await right(page.locator(".monitor .check", { hasText: "Timestamps" }));
  const help = (await page.locator(".monitor").getByRole("button", { name: "Help", exact: true }).boundingBox())!;
  expect(help.x - last).toBeLessThan(20);
  expect((await right(page.locator(".monitor .bar"))) - help.x - help.width).toBeLessThan(20);
  await expect(monitor).toContainText("Opened");
  const lines = monitor.locator(".line.hex");
  await expect(lines).toHaveText([/^48 69 0D 0A FF {36,}Hi\.\.\.$/]);

  // Bytes are typed in the bar; the line's ending and Line buffer don't apply.
  const bar = page.getByRole("textbox", { name: "Bytes to send, in hex" });
  await expect(bar).toBeFocused();
  await expect(page.getByLabel("Line ending")).toBeHidden();
  await expect(page.getByText("Line buffer")).toBeHidden();
  await page.getByRole("checkbox", { name: "Local echo" }).check();
  await bar.click();
  await page.keyboard.type("41 d");
  const error = page.locator(".hex-error");
  await expect(error).toHaveCount(0);
  await page.keyboard.type("FF");
  await expect(error).toHaveText('"dFF" isn\'t a byte in hex. Type bytes such as 41 0D FF, with spaces between them.');
  await expect(page.getByRole("button", { name: "Send", exact: true })).toBeDisabled();
  await page.keyboard.press("Enter");
  expect(await sent()).toEqual([]);
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await expect(error).toHaveCount(0);
  await page.keyboard.type(" ff");
  await page.keyboard.press("Enter");
  await expect(bar).toHaveText(/^(Type bytes.*)?$/);
  expect(await sent()).toEqual([[0x41, 0x0d, 0xff]]);
  await expect(monitor.locator(".line.sent")).toHaveText([/^41 0D FF/]);
  await expect(lines).toHaveCount(3);
  await page.keyboard.press("ArrowUp");
  await expect(bar).toHaveText("41 d ff");

  // Back to text: the same data, and the keys go to the output again.
  await text.click();
  await expect(monitor).toContainText("Hi");
  await expect(page.getByRole("textbox", { name: "Keys to send" })).toBeFocused();
  await expect(page.getByLabel("Line ending")).toBeVisible();
  // Clear empties both.
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await hex.click();
  await expect(monitor.locator(".line")).toHaveCount(0);
});

test("the Serial Monitor asks for the port when it can't tell, once", async ({ page }) => {
  type Fake = { useAlhambra: () => void; serialOpened: { port: string }[] };
  const fake = () => page.evaluate(() => (window as unknown as { __fake: Fake }).__fake);
  page.on("console", (m) => console.log("PAGE", m.text()));
  await start(page);
  // The Alhambra II's two ports, while the toolbar's board is the iCESugar
  // v1.5: neither is the board's UART, so none opens by itself.
  await page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.useAlhambra());
  await menu(page, "serial-monitor");
  const pick = page.getByRole("combobox", { name: "Serial port" });
  await expect(pick).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Choose the board's serial port." })).toBeVisible();
  await expect(page.getByRole("switch", { name: "Connection" })).toHaveText("Disconnected");
  // The port shows once: the menu, no name beside it.
  await expect(page.locator(".monitor .port")).not.toContainText("/dev/cu.usbserial-FTATANKC1No port");
  expect((await fake()).serialOpened).toEqual([]);
  // Choosing one opens it.
  await pick.selectOption("/dev/cu.usbserial-FTATANKC1");
  await expect(page.getByRole("log", { name: "Serial Monitor output" })).toContainText(
    "Opened /dev/cu.usbserial-FTATANKC1",
  );
  expect((await fake()).serialOpened.map((o) => o.port)).toEqual(["/dev/cu.usbserial-FTATANKC1"]);
});

test("the Serial Monitor offers the ports Logix Engine tied to no device, and remembers the one chosen", async ({ page }) => {
  type Fake = {
    otherPorts: { port: string; interface: number | null; description: string; device_name: string }[];
    serialOpened: { port: string; baud: number; device: string | null }[];
  };
  const fake = () => page.evaluate(() => (window as unknown as { __fake: Fake }).__fake);
  // An external USB to serial adapter the engine couldn't tie to a device
  // (such as one of two lookalike CH340s), beside the iCESugar v1.5.
  const addAdapter = () =>
    page.evaluate(() => {
      (window as unknown as { __fake: Fake }).__fake.otherPorts = [
        { port: "/dev/cu.wchusbserial-1", interface: 0, description: "A serial port of USB Serial (1a86:7523)",
          device_name: "USB Serial (1a86:7523)" },
      ];
    });
  await start(page);
  await addAdapter();
  await menu(page, "serial-monitor");
  const log = page.getByRole("log", { name: "Serial Monitor output" });
  // The board's UART opens by itself, as before.
  await expect(log).toContainText("Opened /dev/cu.usbmodem114202");
  // The adapter is in the menu, under Other serial ports.
  const pick = page.getByRole("combobox", { name: "Serial port" });
  await expect(pick.locator('optgroup[label="Other serial ports"] option')).toHaveText(["/dev/cu.wchusbserial-1"]);
  await expect(pick.locator("optgroup option")).toHaveAttribute(
    "title",
    "A serial port of USB Serial (1a86:7523)\n/dev/cu.wchusbserial-1\nDevice: USB Serial (1a86:7523)\nUSB interface 0",
  );
  // Choosing it opens it, without a device.
  await pick.selectOption("/dev/cu.wchusbserial-1");
  await expect(log).toContainText("Opened /dev/cu.wchusbserial-1");
  expect((await fake()).serialOpened.at(-1)).toEqual({ port: "/dev/cu.wchusbserial-1", baud: 115200, device: null });
  // Next time, for this board, the adapter opens by itself.
  await start(page);
  await addAdapter();
  await menu(page, "serial-monitor");
  await expect(log).toContainText("Opened /dev/cu.wchusbserial-1");
  expect((await fake()).serialOpened.map((o) => o.port)).toEqual(["/dev/cu.wchusbserial-1"]);
  // Choosing the board's UART again forgets it.
  await pick.selectOption("/dev/cu.usbmodem114202");
  await expect(log).toContainText("Opened /dev/cu.usbmodem114202");
  await start(page);
  await addAdapter();
  await menu(page, "serial-monitor");
  await expect(log).toContainText("Opened /dev/cu.usbmodem114202");
});

test("the Serial Monitor never opens another board's port, and waits for the one chosen", async ({ page }) => {
  type Port = { port: string; interface: number | null; description: string; device_name: string };
  type Fake = { usb: unknown; otherPorts: Port[]; serialOpened: { port: string }[] };
  const plugIn = (ports: Port[]) =>
    page.evaluate((ports) => {
      const fake = (window as unknown as { __fake: Fake }).__fake;
      fake.usb = [];
      fake.otherPorts = ports;
    }, ports);
  const opened = () =>
    page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.serialOpened.map((o) => o.port));
  const named = (port: string, device_name: string): Port => ({
    port, interface: 0, description: `A serial port of ${device_name}`, device_name });
  const other = named("/dev/ttyUSB0", "FT232H (0403:6014)");
  const design = named("/dev/ttyACM0", "USB serial (1209:0002)");
  const connection = page.getByRole("switch", { name: "Connection" });
  const pick = page.getByRole("combobox", { name: "Serial port" });
  const status = (text: string) => page.getByRole("status").filter({ hasText: text });

  await start(page);
  // The only port is another board's: it's offered, not opened.
  await plugIn([other]);
  await menu(page, "serial-monitor");
  await expect(status("Choose the board's serial port.")).toBeVisible();
  await expect(connection).toHaveText("Disconnected");
  // The board's design starts: its port joins the menu by itself.
  await plugIn([other, design]);
  await expect(pick.locator("optgroup option")).toHaveText(["/dev/ttyUSB0", "/dev/ttyACM0"]);
  expect(await opened()).toEqual([]);
  await pick.selectOption("/dev/ttyACM0");
  await expect(connection).toHaveText("Connected");
  expect(await opened()).toEqual(["/dev/ttyACM0"]);

  // Next time the design isn't running: the monitor waits for its port,
  // though another one is there, even under the port's old name.
  await start(page);
  await plugIn([{ ...other, port: "/dev/ttyACM0" }]);
  await menu(page, "serial-monitor");
  await expect(connection).toHaveText("Waiting…");
  await expect(status("Or choose another port.")).toBeVisible();
  await expect(pick.locator("option:checked")).toHaveText("/dev/ttyACM0 (not there)");
  await page.waitForTimeout(1500);
  expect(await opened()).toEqual([]);
  // It's back, under another name.
  await plugIn([{ ...other, port: "/dev/ttyACM0" }, { ...design, port: "/dev/ttyACM1" }]);
  await expect(connection).toHaveText("Connected");
  expect(await opened()).toEqual(["/dev/ttyACM1"]);
});

test("the Serial Monitor's port is always a menu of the ports there now, and another board gets its own", async ({ page }) => {
  // The user's reports, 2026-12-22: with one port it was plain text, kept
  // after the port was gone; and a second board's monitor stayed on the
  // first one's port.
  type Port = { port: string; interface: number | null; description: string; device_name: string };
  type Fake = {
    usb: unknown;
    useAlhambra: () => void;
    otherPorts: Port[];
    serialOpened: { port: string }[];
    serialReceive: (text: string, events?: string[]) => void;
  };
  const opened = () =>
    page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.serialOpened.map((o) => o.port));
  const connection = page.getByRole("switch", { name: "Connection" });
  const pick = page.getByRole("combobox", { name: "Serial port" });
  await start(page);
  await menu(page, "serial-monitor");
  await expect(connection).toHaveText("Connected");
  await expect(pick.locator("option")).toHaveText(["/dev/cu.usbmodem114202"]);
  // Another device is plugged in while the port is open: it's listed.
  await page.evaluate(() => {
    (window as unknown as { __fake: Fake }).__fake.otherPorts = [
      { port: "/dev/ttyUSB7", interface: 0, description: "A serial port of USB Serial", device_name: "USB Serial" },
    ];
  });
  await expect(pick.locator("optgroup option")).toHaveText(["/dev/ttyUSB7"]);
  // The board is unplugged: the menu says so, and the other can be chosen.
  await page.evaluate(() => {
    const f = (window as unknown as { __fake: Fake }).__fake;
    f.usb = [];
    f.serialReceive("", ["The serial port went away: it's reopened when the board is back."]);
  });
  await expect(pick.locator("option:checked")).toHaveText("/dev/cu.usbmodem114202 (not there)");
  await pick.selectOption("/dev/ttyUSB7");
  await expect(connection).toHaveText("Connected");
  // That choice is kept for this board, but once it's gone the board's own
  // port opens.
  await start(page);
  await menu(page, "serial-monitor");
  await expect(connection).toHaveText("Connected");
  expect(await opened()).toEqual(["/dev/cu.usbmodem114202"]);
  // The Alhambra II in its place, with a project of its own.
  await page.evaluate(() => {
    const f = (window as unknown as { __fake: Fake }).__fake;
    f.useAlhambra();
    f.serialReceive("", ["The serial port went away: it's reopened when the board is back."]);
  });
  await chooseBoard(page, "Alhambra II");
  await expect(pick.locator("option:checked")).toHaveText("/dev/cu.usbserial-FTATANKC1");
  await expect(connection).toHaveText("Connected");
  expect((await opened()).at(-1)).toBe("/dev/cu.usbserial-FTATANKC1");
});

test("an error in the status bar can be dismissed, also from the Serial Monitor", async ({ page }) => {
  // The user's report, 2026-12-22: Clear empties only the tab shown, so the
  // error stayed; and Clear and Hide were red too, as if part of it.
  await start(page);
  await chooseBoard(page);
  await typeAtStart(page, "oops\n");
  await page.getByTitle(/^Verify/).click();
  await expect(status(page)).toContainText("Build failed");
  await menu(page, "serial-monitor");
  const color = (l: Locator) => l.evaluate((el) => getComputedStyle(el).color);
  const clear = page.getByRole("button", { name: "Clear", exact: true });
  expect(await color(clear)).not.toBe(await color(page.locator(".status-message")));
  await page.getByRole("button", { name: "Dismiss" }).click();
  await expect(page.locator(".status-text")).toHaveText("Ready.");
  await expect(page.getByRole("button", { name: "Dismiss" })).toHaveCount(0);
});

test("many files: the tabs scroll by themselves, and All files and Go to File list them, recent first", async ({ page }) => {
  // Making 24 files one by one takes 3 s on a Mac but ran past the 30 s
  // limit once on GitHub's Ubuntu 22.04 runner (2026-11-22).
  test.slow();
  await start(page);
  // A small project: no All files button, as before.
  await expect(page.getByRole("button", { name: "All files" })).toHaveCount(0);
  // Many files, made with File > New File: the + button moves as each new
  // tab scrolls the strip, and a click waits for it to hold still, which
  // timed out on GitHub's Windows runner (2026-11-22). The + button has its
  // own test.
  for (let i = 1; i <= 24; i++) {
    await menu(page, "new-file");
    const name = `stage_${String(i).padStart(2, "0")}.v`;
    await page.locator(".tab-input").fill(name);
    await page.keyboard.press("Enter");
    // The tab exists before the next one is made.
    await expect(page.locator(".tab-input")).toHaveCount(0);
  }
  // The window doesn't widen: nothing scrolls sideways but the tabs.
  const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(wide).toBe(false);
  const all = page.getByRole("button", { name: "All files" });
  await expect(all).toBeVisible();
  // The last file added is shown, so its tab scrolled into view.
  await expect(tab(page, "stage_24.v")).toBeInViewport();
  // Switch to two files, then open the list: they're under Recent.
  await all.click();
  let list = page.getByRole("listbox", { name: "Files" });
  await page.getByLabel("Search files").fill("stage_03");
  await page.keyboard.press("Enter");
  await expect(tab(page, "stage_03.v")).toBeInViewport();
  await expect(list).toHaveCount(0);
  await all.click();
  list = page.getByRole("listbox", { name: "Files" });
  const options = list.getByRole("option");
  await expect(options.first()).toHaveText("stage_24.v");
  await page.keyboard.press("Escape");
  await expect(list).toHaveCount(0);
  // Go to File (the menu, ⌘P): the same list; Up, Down and Enter.
  await menu(page, "go-to-file");
  await expect(page.getByLabel("Search files")).toBeFocused();
  await page.keyboard.type("main");
  await page.keyboard.press("Enter");
  await expect(tab(page, "main.v").first()).toHaveClass(/active/);
});

test("Find in the project finds and replaces in every file, and undoes it", async ({ page }) => {
  await start(page);
  for (const [name, text] of [
    ["one.v", "wire abc; wire abc_out;"],
    ["two.v", "wire ABC;"],
  ]) {
    await page.getByTitle(/^New file/).click();
    await page.locator(".tab-input").fill(name);
    await page.keyboard.press("Enter");
    await expect(tab(page, name)).toHaveClass(/active/);
    await page.locator(".cm-content").click();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type(text);
  }
  const editor = page.locator(".cm-content");
  const found = page.getByRole("region", { name: "Matches" });
  const findTab = page.getByRole("tab", { name: "Find", exact: true });
  const field = page.getByLabel("Text to find");
  await expect(findTab).toHaveCount(0);

  // ⇧⌘F: in the project.
  await page.keyboard.press("ControlOrMeta+Shift+F");
  await expect(page.getByRole("button", { name: "Project", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(findTab).toHaveAttribute("aria-selected", "true");
  await expect(field).toBeFocused();
  await page.keyboard.type("abc");
  await expect(found.locator(".file")).toHaveText([/^one\.v\s*2/, /^two\.v\s*1/]);
  await expect(page.getByText("3 found in 2 files")).toBeVisible();
  // Whole word leaves out abc_out, Match case ABC.
  await page.getByRole("button", { name: "Whole word" }).click();
  await expect(found.locator(".row")).toHaveCount(2);
  await page.getByRole("button", { name: "Match case" }).click();
  await expect(found.locator(".row")).toHaveCount(1);
  await page.getByRole("button", { name: "Match case" }).click();

  // Enter goes through the matches and stays in the field; a click moves to
  // the editor, on the match.
  await field.focus();
  await page.keyboard.press("Enter");
  await expect(tab(page, "one.v")).toHaveClass(/active/);
  await page.keyboard.press("Enter");
  await expect(tab(page, "two.v")).toHaveClass(/active/);
  await expect(field).toBeFocused();
  await found.getByTitle("Go to one.v line 1").click();
  await expect(tab(page, "one.v")).toHaveClass(/active/);
  await expect(editor).toBeFocused();

  // Replace shows the new text first, and changes the files not shown too.
  const all = page.getByRole("button", { name: "Replace All" });
  await expect(all).toHaveCount(0);
  // It only finds until the arrow is open: nothing to replace or delete with.
  await expect(page.getByLabel("Replace with")).toHaveCount(0);
  await expect(found.getByRole("button", { name: /^(Replace|Delete)/ })).toHaveCount(0);
  await expect(found.locator("del")).toHaveCount(0);
  await page.getByRole("button", { name: "Toggle Replace" }).click();
  await expect(page.getByLabel("Replace with")).toBeFocused();
  await page.getByLabel("Replace with").fill("xyz");
  await expect(found.locator("ins").first()).toHaveText("xyz");
  await all.click();
  await expect(page.locator(".status-text")).toHaveText("Replaced 2 matches in 2 files.");
  await expect(page.locator(".search .count")).toHaveText("Not found");
  await expect(editor).toHaveText("wire xyz; wire abc_out;");
  await tab(page, "two.v").click();
  await expect(editor).toHaveText("wire xyz;");
  // Undo in the editor takes back this file's.
  await page.keyboard.press("ControlOrMeta+Z");
  await expect(editor).toHaveText("wire ABC;");
  // The pane's Undo is for the whole replacement, as it was made: off now.
  const undo = page.getByRole("button", { name: "Undo" });
  await expect(undo).toBeDisabled();
  await found.locator(".row").hover();
  await found.getByRole("button", { name: "Replace", exact: true }).click();
  await expect(editor).toHaveText("wire xyz;");
  await undo.click();
  await expect(editor).toHaveText("wire ABC;");

  // Two matches on a line are two rows, each with a Replace of its own, right
  // after the line's text.
  await tab(page, "one.v").click();
  await field.fill("wire");
  await page.getByRole("button", { name: "Whole word" }).click();
  const rows = found.locator(".row").filter({ has: page.getByTitle("Go to one.v line 1") });
  await expect(rows).toHaveCount(2);
  await page.getByLabel("Replace with").fill("reg");
  await rows.nth(1).hover();
  const text = (await rows.nth(1).locator(".text").boundingBox())!;
  const one = rows.nth(1).getByRole("button", { name: "Replace", exact: true });
  expect((await one.boundingBox())!.x - (text.x + text.width)).toBeLessThan(20);
  await one.click();
  await expect(editor).toHaveText("wire xyz; reg abc_out;");
  await expect(rows).toHaveCount(1);
  await undo.click();
  await expect(editor).toHaveText("wire xyz; wire abc_out;");
  // The rest of the row goes to the match too.
  await rows.first().click({ position: { x: 700, y: 8 } });
  await expect(editor).toBeFocused();

  // It opens for the selected text, and a command's output takes its place.
  await tab(page, "one.v").click();
  await editor.dblclick({ position: { x: 60, y: 10 } });
  await menu(page, "find");
  await expect(field).toHaveValue("xyz");
  await menu(page, "verify");
  await expect(output(page)).toBeVisible();
  await expect(findTab).toHaveAttribute("aria-selected", "false");
  // Escape closes it, and closing the project does too.
  await findTab.click();
  await field.focus();
  await page.keyboard.press("Escape");
  await expect(findTab).toHaveCount(0);
  await expect(output(page)).toBeVisible();
  await expect(editor).toBeFocused();
});

test("Find looks in this file or in the project", async ({ page }) => {
  await start(page);
  for (const [name, text] of [
    ["one.v", "wire a1; wire b1; wire a2;"],
    ["two.v", "wire a3;"],
  ]) {
    await page.getByTitle(/^New file/).click();
    await page.locator(".tab-input").fill(name);
    await page.keyboard.press("Enter");
    await expect(tab(page, name)).toHaveClass(/active/);
    await page.locator(".cm-content").click();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type(text);
  }
  const editor = page.locator(".cm-content");
  const field = page.getByLabel("Text to find");
  const rows = page.getByRole("region", { name: "Matches" }).locator(".row");
  const count = page.locator(".search .count");
  const marks = page.locator(".cm-found");
  const scope = (name: string) => page.getByRole("button", { name, exact: true });
  const findTab = page.getByRole("tab", { name: "Find", exact: true });

  // ⌘F: this file, from the Serial Monitor, and the editor has no bar of its own.
  await page.getByRole("tab", { name: "Serial Monitor" }).click();
  await tab(page, "one.v").click();
  await editor.click();
  await page.keyboard.press("ControlOrMeta+Home");
  await page.keyboard.press("ControlOrMeta+F");
  await expect(field).toBeFocused();
  await expect(page.locator(".cm-panel")).toHaveCount(0);
  await expect(scope("This file")).toHaveAttribute("aria-pressed", "true");
  // Typing marks every match and goes to the first; Enter to the next, around.
  await page.keyboard.type("wire");
  await expect(marks).toHaveCount(3);
  await expect(count).toHaveText("1 of 3");
  // In one color, but for the one it's at, which moves with it.
  const colors = () => marks.evaluateAll((all) => all.map((e) => getComputedStyle(e).backgroundColor));
  const [at, other, last] = await colors();
  expect(other).toBe(last);
  expect(at).not.toBe(other);
  // Nothing inside a match covers it: the other places of the selected text.
  const inside = page.locator(".cm-selectionMatch");
  await expect(inside).toHaveCount(2);
  for (const c of await inside.evaluateAll((all) => all.map((e) => getComputedStyle(e).backgroundColor)))
    expect(c).toBe("rgba(0, 0, 0, 0)");
  await page.keyboard.press("Enter");
  await expect(count).toHaveText("2 of 3");
  expect(await colors()).toEqual([other, at, other]);
  await page.keyboard.press("F3");
  await expect(count).toHaveText("3 of 3");
  await page.keyboard.press("Enter");
  await expect(count).toHaveText("1 of 3");
  await page.keyboard.press("Shift+Enter");
  await expect(count).toHaveText("3 of 3");
  await expect(field).toBeFocused();
  // The buttons do the same.
  await page.getByRole("button", { name: "Find Previous" }).click();
  await expect(count).toHaveText("2 of 3");
  await page.getByRole("button", { name: "Find Next" }).click();
  await expect(count).toHaveText("3 of 3");
  // From the cursor, once it has moved.
  await editor.click();
  await page.keyboard.press("ControlOrMeta+Home");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("F3");
  await expect(count).toHaveText("2 of 3");

  // The project, with the same text, and back; this file is the one shown.
  await scope("Project").click();
  await expect(count).toHaveText("8 found in 4 files");
  await scope("This file").click();
  await tab(page, "two.v").click();
  await expect(rows).toHaveCount(1);
  await expect(marks).toHaveCount(1);
  await tab(page, "one.v").click();
  await expect(marks).toHaveCount(3);

  // Only what matches is marked, not the selected text's other places: b1
  // matches here, and the selected "1" in it is in a1 too.
  await field.fill("b1");
  await expect(marks).toHaveCount(1);
  await editor.click();
  await page.keyboard.press("ControlOrMeta+Home");
  for (let i = 0; i < 6; i++) await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Shift+ArrowRight");
  const others = page.locator(".cm-selectionMatch");
  await expect(others.first()).toBeAttached();
  for (const c of await others.evaluateAll((all) => all.map((e) => getComputedStyle(e).backgroundColor)))
    expect(c).toBe("rgba(0, 0, 0, 0)");

  // Replaced with nothing, a match is deleted, and Undo brings it back.
  await page.getByRole("button", { name: "Toggle Replace" }).click();
  await expect(rows.first().locator("mark")).toHaveText("b1");
  await rows.first().hover();
  await rows.first().getByRole("button", { name: "Replace", exact: true }).click();
  await expect(editor).toHaveText("wire a1; wire ; wire a2;");
  await expect(count).toHaveText("Not found");
  await expect(page.locator(".status-text")).toContainText("Replaced 1 match in ");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(editor).toHaveText("wire a1; wire b1; wire a2;");
  await field.fill("wire ");
  await page.getByRole("button", { name: "Replace All" }).click();
  await expect(editor).toHaveText("a1; b1; a2;");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(editor).toHaveText("wire a1; wire b1; wire a2;");

  // Regular expressions, with groups in the replacement, in this file only.
  await page.getByRole("button", { name: "Regular expression" }).click();
  await field.fill("a(");
  await expect(count).toHaveText("Not a valid regular expression");
  await field.fill("a(\\d)");
  await expect(rows).toHaveCount(2);
  await page.getByLabel("Replace with").fill("net_$1");
  await expect(rows.first().locator("ins")).toHaveText("net_1");
  await page.getByRole("button", { name: "Replace All" }).click();
  await expect(editor).toHaveText("wire net_1; wire b1; wire net_2;");
  await tab(page, "two.v").click();
  await expect(editor).toHaveText("wire a3;");

  // Escape goes back to the Serial Monitor and takes the marks away; the text
  // to find is there the next time, but not the replacement.
  await field.focus();
  await page.keyboard.press("Escape");
  await expect(findTab).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Serial Monitor" })).toHaveAttribute("aria-selected", "true");
  await expect(editor).toBeFocused();
  await expect(marks).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+F");
  await expect(field).toHaveValue("a(\\d)");
  await expect(page.getByLabel("Replace with")).toHaveCount(0);
  await page.getByRole("button", { name: "Toggle Replace" }).click();
  await expect(page.getByLabel("Replace with")).toHaveValue("");
  await page.getByRole("button", { name: "Toggle Replace" }).click();
  await expect(field).toBeFocused();
  // From a hidden pane, closing hides it again.
  await page.keyboard.press("Escape");
  await menu(page, "toggle-output");
  await expect(page.locator(".pane-tabs")).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+F");
  await expect(field).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator(".pane-tabs")).toHaveCount(0);

  // Edit > Find and Replace, which opens the Replace row, on the
  // field still to fill in.
  await menu(page, "find");
  await expect(field).toBeFocused();
  await expect(page.getByLabel("Replace with")).toHaveCount(0);
  await menu(page, "replace");
  await expect(page.getByLabel("Replace with")).toBeFocused();
  const scopeOf = (name: string) => page.getByRole("button", { name, exact: true });
  await expect(scopeOf("This file")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await menu(page, "find-in-files");
  await expect(scopeOf("Project")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("Replace with")).toHaveCount(0);
  await menu(page, "replace-in-files");
  await expect(scopeOf("Project")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("Replace with")).toBeFocused();
  // Finding hides the Replace row again; the next match leaves it.
  for (const [replace, find] of [["replace-in-files", "find-in-files"], ["replace", "find"]]) {
    await menu(page, replace);
    await expect(page.getByLabel("Replace with")).toBeVisible();
    await page.keyboard.press("F3");
    await expect(page.getByLabel("Replace with")).toBeVisible();
    await menu(page, find);
    await expect(page.getByLabel("Replace with")).toHaveCount(0);
    await expect(field).toBeFocused();
  }
  await page.keyboard.press("Escape");
  await expect(findTab).toHaveCount(0);

  // A dialog that is filled in keeps the keys.
  await menu(page, "settings");
  await page.keyboard.press("ControlOrMeta+F");
  await expect(findTab).toHaveCount(0);
});

test("Find: Replace Next goes from match to match, and a double-click replaces", async ({ page }) => {
  await start(page);
  for (const [name, text] of [
    ["one.v", "wire abc; wire abc_x;"],
    ["two.v", "wire abc; wire abc;"],
  ]) {
    await page.getByTitle(/^New file/).click();
    await page.locator(".tab-input").fill(name);
    await page.keyboard.press("Enter");
    await expect(tab(page, name)).toHaveClass(/active/);
    await page.locator(".cm-content").click();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type(text);
  }
  const editor = page.locator(".cm-content");
  const field = page.getByLabel("Text to find");
  const replacement = page.getByLabel("Replace with");
  const found = page.getByRole("region", { name: "Matches" });
  const count = page.locator(".search .count");
  const next = page.getByRole("button", { name: "Replace Next" });

  // In this file: the first match is selected by typing. The new text has the
  // old one in it, and isn't found again.
  await tab(page, "one.v").click();
  await editor.click();
  await page.keyboard.press("ControlOrMeta+Home");
  await page.keyboard.press("ControlOrMeta+F");
  await page.keyboard.type("abc");
  await page.getByRole("button", { name: "Toggle Replace" }).click();
  await replacement.fill("my_abc");
  await next.click();
  await expect(editor).toHaveText("wire my_abc; wire abc_x;");
  await expect(count).toHaveText("2 of 2");
  const status = page.locator(".status-text");
  await expect(status).toHaveText("Replaced 1 match in one.v.");
  await next.click();
  await expect(editor).toHaveText("wire my_abc; wire my_abc_x;");
  await expect(count).toHaveText("2 found");
  await expect(status).toHaveText("Replaced 1 match in one.v. That was the last one.");

  // In the project, from file to file; with none selected, it only goes there.
  await page.getByRole("button", { name: "Project", exact: true }).click();
  await field.fill("wire abc");
  await replacement.fill("reg abc");
  await expect(count).toHaveText("2 found in 1 file");
  await next.click();
  await expect(tab(page, "two.v")).toHaveClass(/active/);
  await expect(editor).toHaveText("wire abc; wire abc;");
  await next.click();
  await expect(editor).toHaveText("reg abc; wire abc;");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(editor).toHaveText("wire abc; wire abc;");

  // A double-click on a match replaces it, and on a file's name all of its.
  await found.locator(".match").nth(1).dblclick();
  await expect(editor).toHaveText("wire abc; reg abc;");
  await field.fill("abc");
  await replacement.fill("n");
  await found.locator(".file", { hasText: "two.v" }).locator("span").dblclick();
  await expect(editor).toHaveText("wire n; reg n;");
  await tab(page, "one.v").click();
  await expect(editor).toHaveText("wire my_abc; wire my_abc_x;");
  // With nothing to replace it with too, which deletes it; but not while only
  // finding.
  await replacement.fill("");
  await found.locator(".match").first().dblclick();
  await expect(editor).toHaveText("wire my_; wire my_abc_x;");
  await page.getByRole("button", { name: "Undo" }).click();
  await found.locator(".file").first().locator("span").dblclick();
  await expect(editor).toHaveText("wire my_; wire my__x;");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(editor).toHaveText("wire my_abc; wire my_abc_x;");
  await found.locator(".match").first().click();
  await next.click();
  await expect(editor).toHaveText("wire my_; wire my_abc_x;");
  await page.getByRole("button", { name: "Undo" }).click();
  await page.getByRole("button", { name: "Toggle Replace" }).click();
  await found.locator(".match").first().dblclick();
  await found.locator(".file").first().locator("span").dblclick();
  await expect(editor).toHaveText("wire my_abc; wire my_abc_x;");
});

test("Find: Undo takes back one replacement after another, in all their files", async ({ page }) => {
  await start(page);
  for (const name of ["one.v", "two.v"]) {
    await page.getByTitle(/^New file/).click();
    await page.locator(".tab-input").fill(name);
    await page.keyboard.press("Enter");
    await expect(tab(page, name)).toHaveClass(/active/);
    await page.locator(".cm-content").click();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type("qqabc qqabc");
  }
  const editor = page.locator(".cm-content");
  const field = page.getByLabel("Text to find");
  const replacement = page.getByLabel("Replace with");
  const status = page.locator(".status-text");
  const all = page.getByRole("button", { name: "Replace All" });
  const undo = page.getByRole("button", { name: "Undo" });
  const both = async (one: string, two: string) => {
    await tab(page, "one.v").click();
    await expect(editor).toHaveText(one);
    await tab(page, "two.v").click();
    await expect(editor).toHaveText(two);
  };

  // Three replacements: in both files, in one match, and in both files.
  await page.keyboard.press("ControlOrMeta+Shift+F");
  await field.fill("qqabc");
  await page.getByRole("button", { name: "Toggle Replace" }).click();
  await expect(undo).toBeDisabled();
  await replacement.fill("qqx");
  await all.click();
  await field.fill("qqx");
  await replacement.fill("qqy");
  await page.getByRole("region", { name: "Matches" }).locator(".match").first().dblclick();
  await field.fill("qqx");
  await replacement.fill("qqz");
  await all.click();
  await both("qqy qqz", "qqz qqz");
  await undo.click();
  await expect(status).toHaveText("Undid the replacement in 2 files.");
  await both("qqy qqx", "qqx qqx");
  await undo.click();
  await expect(status).toHaveText("Undid the replacement in one.v.");
  await both("qqx qqx", "qqx qqx");
  await undo.click();
  await both("qqabc qqabc", "qqabc qqabc");
  await expect(undo).toBeDisabled();

  // One the editor's own undo has taken back is passed over.
  await field.fill("qqabc");
  await replacement.fill("qqx");
  await all.click();
  await field.fill("qqx qqx");
  await replacement.fill("qqy");
  await page.getByRole("region", { name: "Matches" }).locator(".match").nth(1).dblclick();
  await both("qqx qqx", "qqy");
  await editor.click();
  await page.keyboard.press("ControlOrMeta+Z");
  await expect(editor).toHaveText("qqx qqx");
  await undo.click();
  await both("qqabc qqabc", "qqabc qqabc");
  await expect(undo).toBeDisabled();

  // And a file changed since stops it.
  await field.fill("qqabc");
  await replacement.fill("qqx");
  await all.click();
  await expect(undo).toBeEnabled();
  await editor.click();
  await page.keyboard.type("k");
  await expect(undo).toBeDisabled();
});

test("Find in the project finds Wizard code but never replaces it", async ({ page }) => {
  await start(page);
  await menu(page, "wizard:pll");
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /^Add to wizards.sv/ }).click();
  await expect(tab(page, "wizards.sv")).toHaveClass(/active/);
  await tab(page, "main.v").first().click();
  await page.keyboard.press("ControlOrMeta+Shift+F");
  await page.getByLabel("Text to find").fill("Begin Open Logix Wizard");
  await page.getByRole("button", { name: "Toggle Replace" }).click();
  await page.getByLabel("Replace with").fill("x");
  const found = page.getByRole("region", { name: "Matches" });
  await expect(found.locator(".file")).toContainText("never replaced here");
  await expect(found.locator("ins")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Replace All" })).toBeDisabled();
  await expect(found.getByRole("button", { name: /^Replace/ })).toHaveCount(0);
  await found.locator(".match").click();
  await expect(tab(page, "wizards.sv")).toHaveClass(/active/);
});

test("renaming a design file offers to rename its testbench too", async ({ page }) => {
  await start(page);
  for (const name of ["adder.v", "adder_tb.v", "shift.v", "shift_tb.v"]) {
    await page.getByTitle(/^New file/).click();
    await page.locator(".tab-input").fill(name);
    await page.keyboard.press("Enter");
  }
  // Rename Both.
  await tab(page, "adder.v").dblclick();
  await page.locator(".tab-input").fill("add.v");
  await page.keyboard.press("Enter");
  let dialog = page.getByRole("alertdialog", { name: "Rename its testbench too?" });
  await expect(dialog).toContainText("adder_tb.v tests adder.v");
  await dialog.getByRole("button", { name: "Rename Both" }).click();
  await expect(tab(page, "add.v")).toBeVisible();
  await expect(tab(page, "add_tb.v")).toBeVisible();
  await expect(tab(page, "adder_tb.v")).toHaveCount(0);
  // Just This File.
  await tab(page, "shift.v").dblclick();
  await page.locator(".tab-input").fill("shifter.v");
  await page.keyboard.press("Enter");
  dialog = page.getByRole("alertdialog", { name: "Rename its testbench too?" });
  await dialog.getByRole("button", { name: "Just This File" }).click();
  await expect(tab(page, "shifter.v")).toBeVisible();
  await expect(tab(page, "shift_tb.v")).toBeVisible();
  // A file without a testbench is renamed without a question.
  await tab(page, "shifter.v").dblclick();
  await page.locator(".tab-input").fill("sh.v");
  await page.keyboard.press("Enter");
  await expect(tab(page, "sh.v")).toBeVisible();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
});

test("auto save: a saved project's changes are saved after typing stops and on leaving the window", async ({ page }) => {
  type Fake = { saves: { files: string[]; removed: string[] }[]; confirms: unknown[] };
  const saves = () => page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.saves);
  await start(page);
  // A project not saved yet isn't saved by itself.
  await typeAtStart(page, "// a\n");
  await page.waitForTimeout(1500);
  expect(await saves()).toEqual([]);
  // Saved once (Save As), it is.
  await menu(page, "save-as");
  await expect(status(page)).toContainText("Saved");
  await typeAtStart(page, "// b\n");
  // Only the file that changed is written, a second after typing stops.
  await expect.poll(saves).toEqual([{ files: ["main.v"], removed: [] }]);
  await expect(tab(page, "main.v").first().locator(".dot")).toHaveCount(0);
  // Leaving the window saves at once.
  await typeAtStart(page, "// c\n");
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await expect.poll(async () => (await saves()).length, { timeout: 500 }).toBe(2);
  // A rename is saved too: the new name written, the old one deleted.
  await page.getByTitle(/^New file/).click();
  await page.locator(".tab-input").fill("adder.v");
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await saves()).at(-1)).toEqual({ files: ["adder.v"], removed: [] });
  await tab(page, "adder.v").dblclick();
  await page.locator(".tab-input").fill("add.v");
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await saves()).at(-1)).toEqual({ files: ["add.v"], removed: ["adder.v"] });
});

test("with auto save, the unsaved mark shows only when a save failed", async ({ page }) => {
  type Fake = { saves: unknown[]; saveError: unknown };
  const setSaveError = (error: unknown) =>
    page.evaluate((error) => {
      (window as unknown as { __fake: Fake }).__fake.saveError = error;
    }, error);
  const saves = () => page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.saves.length);
  const dot = tab(page, "main.v").first().locator(".dot");
  await start(page);
  // A project not saved yet shows it at once.
  await typeAtStart(page, "// a\n");
  await expect(dot).toBeVisible();
  await menu(page, "save-as");
  await expect(status(page)).toContainText("Saved");
  // Saved: typing shows no mark, before and after the auto save.
  await typeAtStart(page, "// b\n");
  await expect(dot).toHaveCount(0);
  await expect.poll(saves).toBe(1);
  await expect(dot).toHaveCount(0);
  // The save fails: the mark shows, with the reason.
  await setSaveError({ message: "Couldn't save the project.", details: "Couldn't save the project.: disk full" });
  await typeAtStart(page, "// c\n");
  await expect(dot).toHaveCount(0);
  await expect(page.getByRole("alert")).toContainText("Disk full");
  await expect(dot).toBeVisible();
  // The next save works: the mark goes.
  await setSaveError(null);
  await typeAtStart(page, "// d\n");
  await expect.poll(saves).toBe(2);
  await expect(dot).toHaveCount(0);
});

test("with auto save, a project whose folder is gone can still be closed", async ({ page }) => {
  type Fake = {
    saveError: unknown;
    saveChangesAsked: string[];
    saveChangesAnswer: string;
    saved: unknown;
  };
  const set = (values: Partial<Fake>) =>
    page.evaluate((values) => Object.assign((window as unknown as { __fake: Fake }).__fake, values), values);
  const asked = () => page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.saveChangesAsked.length);
  await start(page);
  await menu(page, "save-as");
  await expect(status(page)).toContainText("Saved");
  // The folder is deleted: every save into it fails.
  const gone = { message: "Couldn't save the project.", details: "The project folder /Users/you/blinky no longer exists." };
  await set({ saveError: gone });
  await typeAtStart(page, "// a\n");
  // Close asks, after the save fails, instead of staying put; Cancel stays.
  await set({ saveChangesAnswer: "cancel" });
  await menu(page, "close-project");
  await expect.poll(asked).toBe(1);
  await expect(tab(page, "main.v").first()).toBeVisible();
  // Save is Save As, into another folder, and then it closes.
  await set({ saveChangesAnswer: "save", saved: null });
  await menu(page, "close-project");
  await expect.poll(asked).toBe(2);
  await expect(output(page)).toContainText("Closed the project.");
  expect(await page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.saved)).not.toBeNull();
});

test("changes other programs make in the project folder show up, without asking", async ({ page }) => {
  type Change = { name: string; text: string | null };
  type Fake = {
    watchedDir: string | null;
    diskChange: (files: Change[], settings?: unknown) => void;
  };
  const disk = (files: Change[], settings: unknown = null) =>
    page.evaluate(
      ([files, settings]) => (window as unknown as { __fake: Fake }).__fake.diskChange(files as Change[], settings),
      [files, settings] as const,
    );
  await start(page);
  // Only a saved project is watched.
  expect(await page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.watchedDir)).toBeNull();
  await menu(page, "save-as");
  await expect(status(page)).toContainText("Saved");
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.watchedDir))
    .toMatch(/^\/fake\/projects\//);
  // An agent changes main.v, adds a file and changes the board: no question.
  await disk([
    { name: "main.v", text: "// Written by the agent.\nmodule main;\nendmodule\n" },
    { name: "adder.v", text: "module adder;\nendmodule\n" },
  ]);
  await expect(page.locator(".cm-content")).toContainText("Written by the agent.");
  await expect(tab(page, "adder.v")).toBeVisible();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(tab(page, "main.v").first().locator(".dot")).toHaveCount(0);
  // It deletes adder.v: the tab goes.
  await tab(page, "adder.v").click();
  await disk([{ name: "adder.v", text: null }]);
  await expect(tab(page, "adder.v")).toHaveCount(0);
  await expect(page.locator(".cm-content")).toContainText("Written by the agent.");
  // While the user types in main.v (before auto save), the agent changes
  // it too: the disk wins, and Undo brings the typing back.
  await typeAtStart(page, "// mine\n");
  await disk([{ name: "main.v", text: "// The agent again.\nmodule main;\nendmodule\n" }]);
  await expect(page.locator(".cm-content")).toContainText("The agent again.");
  await expect(status(page)).toContainText("main.v was changed on disk");
  await page.locator(".cm-content").click();
  // Undo: ⌘Z on macOS, Ctrl+Z on Windows and Linux.
  await page.keyboard.press("ControlOrMeta+z");
  await expect(page.locator(".cm-content")).toContainText("// mine");
  // It chooses another board in logix-ide.toml: the toolbar follows.
  await disk([], { board: "icesugar-1-5", variant: {}, serialBaud: null, build: { checkClocks: false, clocks: {}, dsp: null, warningsAsErrors: false, verboseSynthesis: false, verbosePnr: false, disableXilinxCompression: false, indentation: null, lineLength: null, macros: [], problem: null } });
  await expect(boardButton(page)).toContainText("iCESugar v1.5");
});

test("a broken debug.toml doesn't block Debug: the net picker offers to fix it or start over", async ({ page }) => {
  type Change = { name: string; text: string | null };
  type Fake = { diskChange: (files: Change[], settings?: unknown) => void; debugUpdates: { watch: string[] }[] };
  const disk = (text: string) =>
    page.evaluate((t) => (window as unknown as { __fake: Fake }).__fake.diskChange([{ name: "debug.toml", text: t }]), text);
  await start(page);
  await menu(page, "save-as");
  await expect(status(page)).toContainText("Saved");
  const picker = page.getByRole("dialog", { name: "Choose the Nets to Debug" });
  const all = picker.getByRole("region", { name: "All nets" });
  const go = picker.getByRole("button", { name: "Debug", exact: true });
  // A line that isn't TOML: Logix Engine takes it out and the picker keeps
  // the rest (the nets), listing the line under Problems with Drop.
  await disk('clock =\nuplink = { kind = "uart" }\n\n[[watch]]\nnet = "main.led"\n');
  await menu(page, "debug");
  const problems = picker.getByRole("region", { name: "Problems in debug.toml" });
  await expect(problems).toContainText("line 1, `clock =`, which isn't valid TOML");
  await expect(picker.getByRole("alert")).toHaveCount(0);
  await expect(picker.getByRole("region", { name: "Chosen nets" })).toContainText("main.led");
  await expect(go).toBeDisabled();
  await problems.getByRole("button", { name: /^Drop debug\.toml has line 1/ }).click();
  await expect(problems).toHaveCount(0);
  await picker.getByLabel("Clock", { exact: true }).selectOption("clk");
  await go.click();
  await expect(status(page)).toContainText("Debugger ready");
  expect((await page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.debugUpdates)).at(-1)?.watch).toEqual(["main.led"]);
  await page.getByTitle("Stop: stop debugging").click();
  // Not valid TOML at all, from an engine older than 2026-12-07 (which
  // didn't keep the lines that read): the picker says so, and Debug waits
  // for a choice.
  await disk('clock = "clk"\nspeed = =\n');
  await menu(page, "debug");
  await expect(picker.getByRole("alert")).toContainText("debug.toml isn't valid TOML");
  await all.getByLabel("Watch main.led").check();
  await expect(go).toBeDisabled();
  // Starting over: Debug writes a new debug.toml from the choice.
  await picker.getByRole("button", { name: "Start over" }).click();
  await expect(picker.getByRole("alert")).toHaveCount(0);
  await go.click();
  await expect(status(page)).toContainText("Debugger ready");
  await page.getByTitle("Stop: stop debugging").click();
  // Valid TOML that Logix Engine would refuse: a deleted net and an unknown
  // setting. Each is listed with a Drop button; Debug waits until they're gone.
  await disk('clock = "clk"\nspeed = 3\n\n[[watch]]\nnet = "main.led"\n\n[[watch]]\nnet = "main.gone"\n');
  await menu(page, "debug");
  const issues = picker.getByRole("region", { name: "Problems in debug.toml" });
  await expect(issues).toContainText("main.gone isn't in the design");
  await expect(issues).toContainText("the unknown setting `speed`");
  await expect(go).toBeDisabled();
  await issues.getByRole("button", { name: /^Drop \[\[watch\]\] main\.gone/ }).click();
  await expect(issues).not.toContainText("main.gone");
  await expect(go).toBeDisabled();
  await issues.getByRole("button", { name: /^Drop debug\.toml has/ }).click();
  await expect(issues).toHaveCount(0);
  await go.click();
  await expect(status(page)).toContainText("Debugger ready");
  expect((await page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.debugUpdates)).at(-1)?.watch).toEqual(["main.led"]);
});

test("Debug asks for the nets first, keeps them in debug.toml, and Stop, Upload or closing its window end it", async ({ page }) => {
  type Fake = {
    debugUpdates: { clock: string; watch: string[]; drive: string[]; testPoints: { net: string; pins: string[] }[] }[];
    documentState?: { dirty: boolean };
    debugSession: string | null;
    debugStops: number;
    debugEnded: () => void;
  };
  const fake = () => page.evaluate(() => {
    const f = (window as unknown as { __fake: Fake }).__fake;
    return { updates: f.debugUpdates, session: f.debugSession, stops: f.debugStops, dirty: f.documentState?.dirty };
  });
  await start(page);
  // debug.toml is an in-memory project file, so an unsaved project can
  // debug too. No nets chosen yet: the net picker, from list_nets.
  await page.getByTitle(/^Debug: build with the debugger/).click();
  const picker = page.getByRole("dialog", { name: "Choose the Nets to Debug" });
  // The Chosen section lists the choice; All nets, every net.
  const picked = picker.getByRole("region", { name: "Chosen nets" });
  const all = picker.getByRole("region", { name: "All nets" });
  await expect(picker.getByLabel("Clock")).toHaveValue("clk");
  // The filter box has the focus, to find a net among many.
  const filter = picker.getByLabel("Filter nets");
  await expect(filter).toBeFocused();
  // The clock isn't offered as a net, and inputs can't be driven.
  await expect(picker).not.toContainText("main.clk");
  await expect(picked).toContainText("No nets chosen yet.");
  await expect(all.getByLabel("Drive main.count")).toBeVisible();
  // Nor the top module's outputs: the engine drives internal nets only.
  // What can't be chosen is grayed out, and its cell says why.
  await expect(all.getByLabel("Drive main.led")).toBeDisabled();
  await expect(all.getByTitle(/^It is a port of the top module/)).toHaveCount(1);
  // A net only the FPGA's pin may take can be neither watched nor driven.
  await expect(all.getByLabel("Watch main.rgb")).toBeDisabled();
  await expect(all.getByLabel("Drive main.rgb")).toBeDisabled();
  await expect(all.getByTitle(/RGB0PWM \(main\.count\)/)).toHaveCount(3);
  const go = picker.getByRole("button", { name: "Debug", exact: true });
  await expect(go).toBeDisabled();
  await all.getByLabel("Watch main.led").check();
  await all.getByLabel("Drive main.count").check();
  // The Chosen section lists them; the footer counts them.
  await expect(picked.getByLabel("Watch main.led")).toBeChecked();
  await expect(picked.getByLabel("Drive main.count")).toBeChecked();
  await expect(picked.getByLabel("Watch main.rgb")).toHaveCount(0);
  await expect(picker).toContainText("1 watched, 1 driven · 3 nets");
  // Finding nets: the filter keeps the nets whose path has every word, in
  // any case; the Chosen section stays as it is.
  await filter.fill("COU");
  await expect(all.getByLabel("Watch main.count")).toBeVisible();
  await expect(all.getByLabel("Watch main.led")).toHaveCount(0);
  await expect(picked.getByLabel("Watch main.led")).toBeChecked();
  await expect(picker).toContainText("1 of 3 nets match");
  await filter.fill("main nothing");
  await expect(all).toContainText("No nets match.");
  // Escape clears the filter before it closes the picker.
  await filter.press("Escape");
  await expect(filter).toHaveValue("");
  await expect(picker).toBeVisible();
  await go.click();
  await expect(picker).toBeHidden();
  await expect(output(page)).toContainText("Opened the debug session");
  await expect(status(page)).toContainText("Debugger ready");
  expect((await fake()).updates).toEqual([{ clock: "clk", watch: ["main.led"], drive: ["main.count"], testPoints: [] }]);
  // It's an unsaved change of the project, and no tab.
  expect((await fake()).dirty).toBe(true);
  await expect(tab(page, "debug.toml")).toHaveCount(0);
  expect((await fake()).session).toBe("fake-session");
  // Stop ends the session.
  await page.getByTitle("Stop: stop debugging").click();
  await expect(status(page)).toContainText("Stopped debugging");
  expect((await fake()).stops).toBe(1);
  await expect(page.getByTitle(/^Stop:/)).toBeDisabled();
  // Every Debug opens the picker, with the choice read back from the
  // in-memory debug.toml ticked; Enter in the filter box debugs with it as
  // it is. Closing its window ends it.
  await menu(page, "debug");
  await expect(picked.getByLabel("Watch main.led")).toBeChecked();
  await expect(picked.getByLabel("Drive main.count")).toBeChecked();
  await expect(filter).toBeFocused();
  await filter.press("Enter");
  await expect(picker).toBeHidden();
  await expect(status(page)).toContainText("Debugger ready");
  expect((await fake()).updates.at(-1)).toEqual({ clock: "clk", watch: ["main.led"], drive: ["main.count"], testPoints: [] });
  await page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.debugEnded());
  await expect(status(page)).toContainText("the Debugger window was closed");
  // Upload ends an open session too.
  await menu(page, "debug");
  await go.click();
  await expect(status(page)).toContainText("Debugger ready");
  await expect(page.getByTitle("Stop: stop debugging")).toBeEnabled();
  await menu(page, "upload");
  await expect(status(page)).toContainText("Upload succeeded");
  expect((await fake()).session).toBeNull();
  await expect(page.getByTitle(/^Stop:/)).toBeDisabled();
  // Changing the choice: the new one goes into debug.toml and Debug runs.
  await menu(page, "debug");
  await expect(picker).toBeVisible();
  // With a clock in debug.toml, the settings are folded to one line.
  await expect(picker.getByLabel("Clock")).toHaveCount(0);
  await expect(picker.getByRole("region", { name: "Debugger settings" })).toContainText("clock clk (12 MHz) · uart · 115200 baud");
  await expect(picked.getByLabel("Watch main.led")).toBeChecked();
  await expect(picked.getByLabel("Drive main.count")).toBeChecked();
  // Unchecking a net in the Chosen section keeps its row there, unticked,
  // until the picker closes, so a stray click loses nothing.
  await picked.getByLabel("Drive main.count").click();
  await expect(picked.getByLabel("Drive main.count")).not.toBeChecked();
  await expect(all.getByLabel("Drive main.count")).not.toBeChecked();
  await all.getByLabel("Watch main.count").check();
  await go.click();
  await expect(picker).toBeHidden();
  await expect(status(page)).toContainText("Debugger ready");
  expect((await fake()).updates.at(-1)).toEqual({ clock: "clk", watch: ["main.count", "main.led"], drive: [], testPoints: [] });
  // The Debugger window's layout (rows dragged, formats, colors, read rate,
  // chart span) goes into debug.toml; another project's is ignored.
  type Layout = {
    watch: string[];
    drive: string[];
    refreshMs: number | null;
    windowS: number | null;
    formats?: Record<string, string>;
    colors?: Record<string, string>;
  };
  const layout = {
    watch: ["main.led", "main.count"],
    drive: [],
    refreshMs: 500,
    windowS: 30,
    formats: { "main.led": "bin" },
    colors: { "main.led": "magenta" },
  };
  const send = (key: string | null) =>
    page.evaluate(
      ([key, layout]) => {
        const f = (window as unknown as {
          __fake: { lastRun: { key: string }; debugLayout: (e: { key: string; layout: Layout }) => void };
        }).__fake;
        f.debugLayout({ key: (key as string | null) ?? f.lastRun.key, layout: layout as Layout });
      },
      [key, layout] as const,
    );
  const layouts = () => page.evaluate(() => (window as unknown as { __fake: { debugLayouts: Layout[] } }).__fake.debugLayouts);
  await send("another project");
  await send(null);
  await expect.poll(layouts).toEqual([layout]);
  // Its "Choose nets…": the picker, in the main window.
  await page.evaluate(() => {
    const f = (window as unknown as { __fake: { lastRun: { key: string }; debugChooseNets: (key: string) => void } }).__fake;
    f.debugChooseNets(f.lastRun.key);
  });
  await expect(picker).toBeVisible();
  await expect(picked.getByLabel("Watch main.count")).toBeChecked();
});

test("The net picker's Test point column wires a net to any free FPGA pin, header and PMOD pins first, chosen in a popover with one pin field per bit, none filled in, and bits may stay untapped", async ({ page }) => {
  type Update = { testPoints: { net: string; pins: string[] }[] };
  const last = () =>
    page.evaluate(() => (window as unknown as { __fake: { debugUpdates: Update[] } }).__fake.debugUpdates.at(-1)?.testPoints);
  await start(page);
  // A pin no board resource names, as list_nets gives them: after the
  // header pins, before the resources' pins.
  await page.evaluate(() => {
    const pins = (window as unknown as { __fake: { boardPins: unknown[] } }).__fake.boardPins;
    pins.splice(28, 0, { pin: "5", on: [], function: "IOB_X" });
  });
  await page.getByTitle(/^Debug: build with the debugger/).click();
  const picker = page.getByRole("dialog", { name: "Choose the Nets to Debug" });
  const picked = picker.getByRole("region", { name: "Chosen nets" });
  const all = picker.getByRole("region", { name: "All nets" });
  // A net that can't be watched can't be a test point either, and says why.
  await expect(all.getByLabel("Test point main.rgb")).toBeDisabled();
  // Ticked, a test point has no pin yet, and its pins' popover opens.
  await all.getByLabel("Test point main.led", { exact: true }).check();
  const button = picked.getByLabel("Test point main.led pins");
  await expect(button).toHaveText("Choose a pin");
  await expect(button).toHaveAttribute("aria-expanded", "true");
  const menu1 = picked.getByLabel("Test point main.led bit 0 pin", { exact: true });
  await expect(menu1).toHaveValue("");
  await expect(picker).toContainText("0 watched, 0 driven, 1 test point");
  // The menu (the TX and RX pins' field) offers every free pin, in
  // list_nets' order: the headers' pins, then the pins no resource names,
  // then the resources' pins.
  await menu1.click();
  const list1 = picker.getByRole("listbox", { name: "Test point main.led bit 0 pins" });
  await expect(list1.getByRole("option", { name: /^(6|35|40)( |$)/ })).toHaveCount(0);
  await expect(list1.getByRole("option", { name: "21 pmod4[7], switches[4]" })).toHaveCount(1);
  await expect(list1.getByRole("option", { name: "5 IOB_X" })).toHaveCount(1);
  const order = await list1
    .getByRole("option")
    .evaluateAll((els) => els.map((e) => e.querySelector(".name")?.textContent ?? ""));
  expect(order.indexOf("21")).toBeLessThan(order.indexOf("5"));
  expect(order.indexOf("5")).toBeLessThan(order.indexOf("39"));
  // The same menu as the TX and RX pins': placed in the picker, not over the
  // window, so it scrolls with its field and no scroll closes it.
  await expect(list1).toHaveCSS("position", "absolute");
  // A scroll moves the menu with its field, as the TX and RX pins' menus.
  // A shorter window makes the picker's body scroll.
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: size.width, height: 420 });
  // A menu opening at the bottom of the picker's body scrolls into view
  // whole, not cut off.
  await menu1.press("Escape");
  await expect(list1).toHaveCount(0);
  await menu1.evaluate((e) => e.scrollIntoView({ block: "end" }));
  await menu1.click();
  await expect(list1).toBeVisible();
  await expect
    .poll(async () => {
      const box = (await list1.boundingBox())!;
      const body = (await picker.locator(".body").boundingBox())!;
      return box.y + box.height <= body.y + body.height + 1;
    })
    .toBe(true);
  // It doesn't stick out past the picker's right edge either (it opens to
  // the field's left), so its scrollbar shows, and always does, even on
  // macOS, which hides scrollbars until they're scrolled.
  const right = await list1.evaluate((ul) => {
    const body = ul.closest(".body")!;
    return [ul.getBoundingClientRect().right, body.getBoundingClientRect().right, body.scrollWidth - body.clientWidth];
  });
  expect(right[0]).toBeLessThanOrEqual(right[1]);
  expect(right[2]).toBe(0);
  expect(await list1.evaluate((ul) => ul.scrollHeight > ul.clientHeight)).toBe(true);
  expect(await list1.evaluate((ul) => getComputedStyle(ul, "::-webkit-scrollbar").width)).toBe("8px");
  const fieldY = (await menu1.boundingBox())!.y;
  await menu1.hover();
  await page.mouse.wheel(0, -40);
  await expect.poll(async () => (await menu1.boundingBox())!.y).toBeGreaterThan(fieldY);
  await expect(list1).toBeVisible();
  await expect
    .poll(async () => {
      const f = (await menu1.boundingBox())!;
      return Math.round((await list1.boundingBox())!.y - (f.y + f.height));
    })
    .toBe(2);
  // A sideways scroll (a trackpad's) leaves it open too.
  await page.mouse.wheel(40, 0);
  await page.mouse.wheel(-40, 0);
  await expect(list1).toBeVisible();
  await page.setViewportSize(size);
  // A bit without a pin is a problem that keeps Debug off.
  const go = picker.getByRole("button", { name: "Debug", exact: true });
  await expect(picker.getByRole("alert")).toContainText("Choose a pin for main.led's test point.");
  await expect(go).toBeDisabled();
  await list1.getByRole("option", { name: /^3( |$)/ }).click();
  await expect(list1).toHaveCount(0);
  await expect(menu1).toHaveValue("3");
  await expect(go).toBeEnabled();
  await expect(button).toHaveText("3");
  // Escape closes the popover (and not the picker); the button opens it.
  await page.keyboard.press("Escape");
  await expect(menu1).toHaveCount(0);
  await expect(picker).toBeVisible();
  await button.click();
  await expect(menu1).toHaveValue("3");
  await button.click();
  await expect(menu1).toHaveCount(0);
  await go.click();
  await expect(picker).toBeHidden();
  expect(await last()).toEqual([{ net: "main.led", pins: ["3"] }]);
  // Debug again: read back from debug.toml.
  await page.getByTitle("Stop: stop debugging").click();
  await page.getByTitle(/^Debug: build with the debugger/).click();
  await expect(picked.getByLabel("Test point main.led", { exact: true })).toBeChecked();
  await expect(picked.getByLabel("Test point main.led pins")).toHaveText("3");
  await picked.getByLabel("Test point main.led pins").click();
  await expect(picked.getByLabel("Test point main.led bit 0 pin", { exact: true })).toHaveValue("3");
  // Unticked, it leaves debug.toml.
  await all.getByLabel("Watch main.count").check();
  await all.getByLabel("Test point main.led", { exact: true }).uncheck();
  await expect(picked.getByLabel("Test point main.led pins")).toHaveCount(0);
  // A wide net's popover has a menu per bit, most significant first,
  // titled with the bit, all empty at first.
  await all.getByLabel("Test point main.count", { exact: true }).check();
  const msb = picked.getByLabel("Test point main.count bit 23 pin", { exact: true });
  await expect(msb).toHaveValue("");
  await expect(picked.locator(".tp-pin .tp-label").first()).toHaveText("[23]");
  // Only the field opens its menu: a click on the bit's label does nothing.
  await picked.locator(".tp-pin .tp-label").first().click();
  await expect(msb).not.toBeFocused();
  // ↓ and ↑ move in the field's menu, as in the TX and RX pins', and the
  // focus stays in the field (the picker's rows don't take the keys).
  await msb.click();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowUp");
  await expect(msb).toBeFocused();
  await expect(picked.getByRole("listbox").getByRole("option", { selected: true })).toHaveCount(1);
  await msb.press("Escape");
  await expect(msb).toBeFocused();
  await expect(picked.locator(".tp-pin")).toHaveCount(24);
  await expect(picker.getByRole("alert")).toContainText("Choose a pin for at least one bit of main.count's test point.");
  await expect(go).toBeDisabled();
  // One bit is enough: the others may stay untapped. A pin may be typed.
  await msb.fill("10");
  // Tab, not Escape: Escape closes the popover too when the pin's menu has
  // already closed (a scroll anywhere closes it), which made this flaky.
  await msb.press("Tab");
  await expect(go).toBeEnabled();
  await expect(picked.getByLabel("Test point main.count pins")).toHaveText("10");
  await expect(picked.getByLabel("Test point main.count pins")).toHaveAttribute("title", /^\[23\]: pin 10\n\[22\]:\n/);
  // A bit's ✕ clears its pin, and only a bit with a pin has one.
  await expect(picked.getByLabel("Remove the pin of main.count[22]")).toBeHidden();
  await picked.getByLabel("Remove the pin of main.count[23]").click();
  await expect(msb).toHaveValue("");
  await expect(go).toBeDisabled();
  await msb.fill("10");
  // The same pin on two bits marks both bits and the test point's button.
  const bit22 = picked.getByLabel("Test point main.count bit 22 pin", { exact: true });
  await bit22.fill("10");
  await bit22.press("Tab");
  await expect(picker.getByRole("alert")).toContainText("Pin 10 is on two bits of main.count's test point.");
  await expect(bit22).toHaveAttribute("aria-invalid", "true");
  await expect(msb).toHaveAttribute("aria-invalid", "true");
  await expect(picked.getByLabel("Test point main.count pins")).toHaveClass(/invalid/);
  await expect(go).toBeDisabled();
  await picked.getByLabel("Remove the pin of main.count[22]").click();
  await expect(picked.getByLabel("Test point main.count pins")).not.toHaveClass(/invalid/);
  await expect(go).toBeEnabled();
  // A click outside the dialog closes only the popover, never the picker:
  // only Cancel, ✕ or Escape does, so the choice isn't lost.
  await page.mouse.click(4, 4);
  await expect(picked.locator(".tp-pop")).toHaveCount(0);
  await expect(picker).toBeVisible();
  await expect(picked.getByLabel("Test point main.count pins")).toHaveText("10");
  // Unticked in Chosen Nets, its row stays, and ticked again, it gets its
  // pins back.
  await picked.getByLabel("Test point main.count", { exact: true }).uncheck();
  await expect(picked.getByLabel("Test point main.count", { exact: true })).not.toBeChecked();
  await picked.getByLabel("Test point main.count", { exact: true }).check();
  await expect(picked.getByLabel("Test point main.count bit 23 pin", { exact: true })).toHaveValue("10");
  await page.mouse.click(4, 4);
  await expect(picked.getByLabel("Test point main.count pins")).toHaveText("10");
  // A pin another test point has is offered, named, and a problem.
  await all.getByLabel("Test point main.led", { exact: true }).check();
  await expect(picked.getByLabel("Test point main.count bit 23 pin", { exact: true })).toHaveCount(0);
  const led = picked.getByLabel("Test point main.led bit 0 pin", { exact: true });
  await led.fill("10");
  await expect(
    picker.getByRole("listbox", { name: "Test point main.led bit 0 pins" }).getByRole("option", { name: /^10 / }),
  ).toContainText("in main.count");
  await expect(picker.getByRole("alert")).toContainText("Pin 10 is in two test points");
  await expect(go).toBeDisabled();
  await all.getByLabel("Test point main.led", { exact: true }).uncheck();
  await expect(go).toBeEnabled();
  await go.click();
  await expect(picker).toBeHidden();
  expect(await last()).toEqual([{ net: "main.count", pins: ["10", ...Array(23).fill("")] }]);
});

test("The net picker's Debugger settings: a clock that isn't the board's needs its MHz, user-specified UART pins their pins, from a menu of the FPGA's, whose port Logix Engine guesses, and each field shows its own problem", async ({ page }) => {
  await start(page);
  const net = (path: string, width = 1) => ({ path, width, kind: "internal", can_watch: true, can_drive: true });
  await page.evaluate(
    (nets) => {
      const f = (window as unknown as { __fake: { debugNets: unknown[] } }).__fake;
      f.debugNets = nets;
    },
    [
      { path: "main.clk", width: 1, kind: "input", can_watch: true, can_drive: false, pin: "35", clock_mhz: 12 },
      net("main.pll_clk"),
      net("main.slow_clk"),
      net("main.count", 8),
    ],
  );
  await menu(page, "debug");
  const picker = page.getByRole("dialog", { name: "Choose the Nets to Debug" });
  const settings = picker.getByRole("region", { name: "Debugger settings" });
  const all = picker.getByRole("region", { name: "All nets" });
  const go = picker.getByRole("button", { name: "Debug", exact: true });
  // No debug.toml yet: the settings are open, with the top-level clock and
  // the board's UART.
  await expect(picker.getByLabel("Clock", { exact: true })).toHaveValue("clk");
  await expect(picker.getByLabel("UART pins")).toHaveValue("uart");
  // Clocks by name only, the board's UARTs as resources.
  await expect(picker.getByLabel("Clock", { exact: true }).locator("option")).toHaveText(["clk", "main.pll_clk", "main.slow_clk"]);
  await expect(picker.getByLabel("UART pins").locator("option")).toHaveText(["Resource: uart", "User specified"]);
  // The board's clock: its frequency is the placeholder, which a typed one
  // overrides (no clock pin: the clock is a net).
  await expect(picker.getByLabel("Frequency")).toBeEditable();
  await expect(picker.getByLabel("Frequency")).toHaveValue("");
  await expect(picker.getByLabel("Frequency")).toHaveAttribute("placeholder", "12");
  await expect(picker.getByLabel("Clock pin")).toHaveCount(0);
  await picker.getByLabel("Frequency").fill("24");
  await settings.getByRole("button", { name: "Debugger settings" }).click();
  await expect(settings).toContainText("clock clk (24 MHz)");
  await settings.getByRole("button", { name: "Debugger settings" }).click();
  await picker.getByLabel("Frequency").fill("");
  // The board's UART: its pins shown, grayed, since the board fixes them.
  await expect(picker.getByLabel("Board TX pin")).toBeDisabled();
  await expect(picker.getByLabel("Board TX pin")).toHaveValue("6");
  await expect(picker.getByLabel("Board RX pin")).toHaveValue("4");
  await all.getByLabel("Watch main.count").check();
  await expect(go).toBeEnabled();
  // An internal net as the clock: it's no longer offered as a net, and it
  // needs its frequency.
  await picker.getByLabel("Clock", { exact: true }).selectOption("main.pll_clk");
  await expect(all.getByLabel("Watch main.pll_clk")).toHaveCount(0);
  // The problem is next to its field, not in the footer.
  await expect(picker.locator("#dbg-mhz-err")).toHaveText("Required");
  await expect(picker.getByLabel("Frequency")).toHaveAttribute("aria-invalid", "true");
  await expect(picker.locator("footer")).not.toContainText("Required");
  await expect(go).toBeDisabled();
  // Folded, the settings say they need a fix.
  await settings.getByRole("button", { name: "Debugger settings" }).click();
  await expect(settings).toContainText("needs a fix");
  await settings.getByRole("button", { name: "Debugger settings" }).click();
  await picker.getByLabel("Frequency").fill("0");
  await expect(picker.locator("#dbg-mhz-err")).toHaveText("Must be a number above 0.");
  await picker.getByLabel("Frequency").fill("48");
  await expect(go).toBeEnabled();
  // Another clock: the frequency is cleared, not carried over.
  await picker.getByLabel("Clock", { exact: true }).selectOption("main.slow_clk");
  await expect(picker.getByLabel("Frequency")).toHaveValue("");
  await expect(picker.locator("#dbg-mhz-err")).toBeVisible();
  await picker.getByLabel("Clock", { exact: true }).selectOption("main.pll_clk");
  await picker.getByLabel("Frequency").fill("48");
  await expect(picker.locator("#dbg-mhz-err")).toHaveCount(0);
  await expect(go).toBeEnabled();
  // The uplink on pins: TX and RX. No serial port here: the Debugger
  // window's Port menu has it.
  await picker.getByLabel("UART pins").selectOption({ label: "User specified" });
  await expect(picker.locator("#dbg-uart-err")).toHaveText("Enter the TX and RX pins.");
  await expect(go).toBeDisabled();
  // The TX pin's menu: the FPGA's pins, with the board's resources on them,
  // filtered by what's typed.
  await picker.getByLabel("TX pin", { exact: true }).click();
  const txMenu = picker.getByRole("listbox", { name: "TX pins" });
  await expect(txMenu.getByRole("option", { name: "6 uart.tx, pmod1[2]" })).toBeVisible();
  await picker.getByLabel("TX pin", { exact: true }).fill("4");
  await expect(txMenu.getByRole("option")).toHaveCount(10);
  await expect(txMenu.getByRole("option").first()).toHaveText("4 uart.rx, pmod1[6]");
  await expect(txMenu.getByRole("option").nth(1)).toHaveText("40 rgb_led.red");
  // One highlight: the mouse moves it, and ↓ goes on from there.
  await expect(txMenu.locator("li.active")).toHaveCount(1);
  await txMenu.getByRole("option").nth(2).hover();
  await expect(txMenu.locator("li.active")).toHaveCount(1);
  await expect(txMenu.getByRole("option").nth(2)).toHaveAttribute("aria-selected", "true");
  await picker.getByLabel("TX pin", { exact: true }).press("ArrowDown");
  await expect(txMenu.locator("li.active")).toHaveCount(1);
  await expect(txMenu.getByRole("option").nth(3)).toHaveAttribute("aria-selected", "true");
  await picker.getByLabel("TX pin", { exact: true }).fill("pmod3");
  await expect(txMenu.getByRole("option").first()).toHaveText(/^\d+ pmod3\[/);
  // Typing highlights the first match, which Enter picks; ↓ moves on.
  await picker.getByLabel("TX pin", { exact: true }).fill("4");
  await picker.getByLabel("TX pin", { exact: true }).press("ArrowDown");
  await picker.getByLabel("TX pin", { exact: true }).press("Enter");
  await expect(picker.getByLabel("TX pin", { exact: true })).toHaveValue("40");
  await expect(txMenu).toHaveCount(0);
  await picker.getByLabel("TX pin", { exact: true }).fill("2");
  await picker.getByLabel("TX pin", { exact: true }).press("Enter");
  await expect(picker.getByLabel("TX pin", { exact: true })).toHaveValue("2");
  await expect(txMenu).toHaveCount(0);
  // Only RX missing: the message names it alone.
  await expect(picker.locator("#dbg-uart-err")).toHaveText("Enter the RX pin.");
  await expect(picker.getByLabel("RX pin", { exact: true })).toHaveAttribute("aria-invalid", "true");
  await expect(picker.getByLabel("TX pin", { exact: true })).toHaveAttribute("aria-invalid", "false");
  // Escape closes the menu, not the dialog.
  await picker.getByLabel("RX pin", { exact: true }).fill("9");
  await picker.getByLabel("RX pin", { exact: true }).press("Escape");
  await expect(picker.getByRole("listbox", { name: "RX pins" })).toHaveCount(0);
  await expect(picker).toBeVisible();
  // A pin the FPGA doesn't have.
  await picker.getByLabel("RX pin", { exact: true }).fill("99");
  await expect(picker.locator("#dbg-uart-err")).toHaveText("99 isn't one of the FPGA's pins.");
  await expect(picker.getByLabel("RX pin", { exact: true })).toHaveAttribute("aria-invalid", "true");
  await expect(picker.getByLabel("TX pin", { exact: true })).toHaveAttribute("aria-invalid", "false");
  await expect(go).toBeDisabled();
  // A click picks too.
  await picker.getByLabel("RX pin", { exact: true }).fill("3");
  await picker.getByRole("listbox", { name: "RX pins" }).getByRole("option").first().click();
  await expect(picker.getByLabel("RX pin", { exact: true })).toHaveValue("3");
  await expect(picker.getByLabel("Serial port")).toHaveCount(0);
  // The baud rate: the standard rates as suggestions, any other typed.
  await picker.getByLabel("Baud rate", { exact: true }).click();
  const bauds = picker.getByRole("listbox", { name: "Baud rates" });
  await expect(bauds.getByRole("option")).toHaveCount(9);
  await picker.getByLabel("Baud rate", { exact: true }).fill("1");
  await expect(bauds.getByRole("option")).toHaveText(["19200", "115200", "1000000"]);
  await bauds.getByRole("option", { name: "1000000" }).click();
  await expect(picker.getByLabel("Baud rate", { exact: true })).toHaveValue("1000000");
  await picker.getByLabel("Baud rate", { exact: true }).fill("abc");
  await expect(picker.locator("#dbg-baud-err")).toHaveText("Must be a whole number above 0.");
  await expect(go).toBeDisabled();
  await picker.getByLabel("Baud rate", { exact: true }).fill("921600");
  await expect(go).toBeEnabled();
  // Folding: each section keeps a one-line note.
  await settings.getByRole("button", { name: "Debugger settings" }).click();
  await expect(picker.getByLabel("Clock")).toHaveCount(0);
  await expect(settings).toContainText("clock main.pll_clk (48 MHz) · TX 2, RX 3 · 921600 baud");
  await all.getByRole("button", { name: "All Nets" }).click();
  await expect(all.getByLabel("Watch main.count")).toHaveCount(0);
  // main.clk is offered now that it isn't the clock.
  await expect(all).toContainText("3 nets");
  await go.click();
  await expect(picker).toBeHidden();
  await expect(status(page)).toContainText("Debugger ready");
  const f = await page.evaluate(() => {
    const f = (window as unknown as { __fake: { debugSettings: unknown[]; debugPort: string | null } }).__fake;
    return { settings: f.debugSettings, port: f.debugPort };
  });
  expect(f.settings).toEqual([{ clock: "main.pll_clk", clockMhz: 48, uart: null, tx: "2", rx: "3", baud: 921600 }]);
  // The port isn't in debug.toml: it goes with the run, none at first, and
  // Logix Engine's open_debug guesses it.
  expect(f.port).toBeNull();
  // Another port chosen in the Debugger window: the next Debug starts there.
  await page.evaluate(() => {
    const f = (window as unknown as {
      __fake: { lastRun: { key: string }; debugPortChosen: (e: { key: string; port: string }) => void };
    }).__fake;
    f.debugPortChosen({ key: f.lastRun.key, port: "/dev/cu.usbserial-B2" });
  });
  await menu(page, "debug");
  await go.click();
  await expect(picker).toBeHidden();
  await expect(status(page)).toContainText("Debugger ready");
  const port = await page.evaluate(() => (window as unknown as { __fake: { debugPort: string | null } }).__fake.debugPort);
  expect(port).toBe("/dev/cu.usbserial-B2");
});

test("Debug on a design that uses the debugger's UART: its settings open again, naming the ports", async ({ page }) => {
  await start(page);
  await page.evaluate(() => {
    (window as unknown as { __fake: { debugUartPorts: unknown[] } }).__fake.debugUartPorts = [
      { port: "uart_tx", pin: "6", role: "TX" },
      { port: "uart_rx", pin: "4", role: "RX" },
    ];
  });
  await menu(page, "debug");
  const picker = page.getByRole("dialog", { name: "Choose the Nets to Debug" });
  await picker.getByRole("region", { name: "All nets" }).getByLabel("Watch main.led").check();
  await picker.getByRole("button", { name: "Debug", exact: true }).click();
  // The engine's error stays in the status bar; the picker opens again with
  // the settings open and the notice.
  await expect(status(page)).toContainText("The debugger's UART pins are already used by the design");
  await expect(picker).toBeVisible();
  await expect(picker.getByRole("alert")).toHaveText(
    "The debugger's UART pins are already used by the design: TX pin 6 (uart_tx) and RX pin 4 (uart_rx). Remove these ports from the design, or choose another UART below.",
  );
  await expect(picker.getByLabel("UART pins")).toBeVisible();
  // Another UART: Debug goes on.
  await picker.getByLabel("UART pins").selectOption({ label: "User specified" });
  await picker.getByLabel("TX pin", { exact: true }).fill("2");
  await picker.getByLabel("RX pin", { exact: true }).fill("3");
  await picker.getByRole("button", { name: "Debug", exact: true }).click();
  await expect(picker).toBeHidden();
  await expect(status(page)).toContainText("Debugger ready");
});

test("The net picker shows at once that the design uses the debugger's UART pins, and Debug waits for another UART", async ({ page }) => {
  await start(page);
  await page.evaluate(() => {
    const f = (window as unknown as { __fake: { boardPins: { pin: string; port?: string }[] } }).__fake;
    f.boardPins = f.boardPins.map((b) => (b.pin === "6" ? { ...b, port: "uart_tx" } : b.pin === "4" ? { ...b, port: "uart_rx" } : b));
  });
  await menu(page, "debug");
  const picker = page.getByRole("dialog", { name: "Choose the Nets to Debug" });
  // The settings open with the problem, before any net is chosen.
  await expect(picker.getByLabel("UART pins")).toBeVisible();
  await expect(picker.locator("#dbg-uart-err")).toHaveText(
    "The design uses TX pin 6 (uart_tx) and RX pin 4 (uart_rx): choose another UART, or take them out of the design.",
  );
  await expect(picker.getByLabel("Board TX pin")).toHaveAttribute("aria-invalid", "true");
  await picker.getByRole("region", { name: "All nets" }).getByLabel("Watch main.count").check();
  const debug = picker.getByRole("button", { name: "Debug", exact: true });
  await expect(debug).toBeDisabled();
  // User-specified pins: one the design uses is refused too.
  await picker.getByLabel("UART pins").selectOption({ label: "User specified" });
  await picker.getByLabel("TX pin", { exact: true }).fill("40");
  await picker.getByLabel("RX pin", { exact: true }).fill("3");
  await expect(picker.locator("#dbg-uart-err")).toHaveText(
    "The design uses TX pin 40 (led): choose another UART, or take it out of the design.",
  );
  await expect(debug).toBeDisabled();
  // Free pins: Debug goes on.
  await picker.getByLabel("TX pin", { exact: true }).fill("2");
  await expect(picker.locator("#dbg-uart-err")).toBeHidden();
  await expect(debug).toBeEnabled();
  await debug.click();
  await expect(picker).toBeHidden();
  await expect(status(page)).toContainText("Debugger ready");
});

test("The net picker shows the design's hierarchy, and the filter opens the branches with matches", async ({ page }) => {
  await start(page);
  const net = (path: string, width = 1) => ({ path, width, kind: "internal", can_watch: true, can_drive: true });
  await page.evaluate(
    (nets) => ((window as unknown as { __fake: { debugNets: unknown[] } }).__fake.debugNets = nets),
    [
      { path: "main.clk", width: 1, kind: "input", can_watch: true, can_drive: false, pin: "35", clock_mhz: 12 },
      net("main.bram_array[0].bram_inst.addr", 8),
      net("main.bram_array[0].bram_inst.data", 8),
      net("main.bram_array[1].bram_inst.addr", 8),
      net("main.bram_array[1].bram_inst.data", 8),
      net("main.led"),
      net("main.uart.baud.tick"),
      net("main.uart.tx_busy"),
    ],
  );
  await menu(page, "debug");
  const picker = page.getByRole("dialog", { name: "Choose the Nets to Debug" });
  const picked = picker.getByRole("region", { name: "Chosen nets" });
  const all = picker.getByRole("region", { name: "All nets" });
  const branch = (name: string) => all.getByRole("button", { name, exact: true });
  const row = (name: string) =>
    all.locator("tr", { has: page.getByRole("button", { name, exact: true }) });
  const filter = picker.getByLabel("Filter nets");
  // The top module's nets first, then its instances, closed, with counts;
  // a generate array is one branch.
  await expect(all.getByLabel("Watch main.led")).toBeVisible();
  await expect(branch("bram_array[0..1]")).toHaveAttribute("aria-expanded", "false");
  await expect(row("bram_array[0..1]")).toContainText("4 nets");
  await expect(all.getByLabel("Watch main.uart.tx_busy")).toHaveCount(0);
  await branch("uart").click();
  await expect(branch("uart")).toHaveAttribute("aria-expanded", "true");
  await expect(all.getByLabel("Watch main.uart.tx_busy")).toBeVisible();
  await expect(row("baud")).toContainText("1 net");
  // Enter on a branch opens it too.
  await branch("bram_array[0..1]").press("Enter");
  await expect(branch("[1]")).toBeVisible();
  await branch("bram_array[0..1]").press("Enter");
  await expect(branch("[1]")).toHaveCount(0);
  // The filter keeps only the branches with matches, opened.
  await filter.fill("bram 1 ADDR");
  await expect(all.getByLabel("Watch main.bram_array[1].bram_inst.addr")).toBeVisible();
  await expect(all.getByLabel("Watch main.bram_array[0].bram_inst.addr")).toHaveCount(0);
  await expect(branch("uart")).toHaveCount(0);
  await expect(picker).toContainText("1 of 7 nets match");
  // A branch closed while filtering stays closed, with its matches counted.
  await branch("bram_array[0..1]").click();
  await expect(row("bram_array[0..1]")).toContainText("1 match");
  // A branch whose own name matches stays closed, with its nets counted.
  await filter.fill("uart");
  await expect(branch("uart")).toHaveAttribute("aria-expanded", "false");
  await expect(row("uart")).toContainText("2 nets");
  await expect(all.getByLabel("Watch main.led")).toHaveCount(0);
  // Clearing the filter brings back the branches as the user left them.
  await filter.fill("");
  await expect(branch("uart")).toHaveAttribute("aria-expanded", "true");
  await expect(branch("bram_array[0..1]")).toHaveAttribute("aria-expanded", "false");
  // A chosen net is in the Chosen section, and its closed branch counts it.
  await all.getByLabel("Watch main.uart.tx_busy").check();
  await expect(picked.getByLabel("Watch main.uart.tx_busy")).toBeChecked();
  await branch("uart").click();
  await expect(row("uart")).toContainText("2 nets · 1 chosen");
  await picker.getByRole("button", { name: "Debug", exact: true }).click();
  await expect(picker).toBeHidden();
});

test("The Wizard dialog's symbol draws the groups of ports as sections, their names on top", async ({ page }) => {
  await start(page, "?wizards=real");
  await menu(page, "wizard:uart");
  const symbol = page.getByRole("dialog", { name: /UART Wizard/ }).locator("svg.symbol");
  await expect(symbol.locator(".group")).toHaveText(["Send", "Receive"]);
  await expect(symbol.locator(".divider")).toHaveCount(2);
  // Each name is above its group's ports and below the ports before it.
  const top = async (text: string) => (await symbol.getByText(text, { exact: true }).boundingBox())!.y;
  const order = ["clk", "reset", "Send", "tx_data[7:0]", "tx_valid", "Receive", "rx"];
  const tops = await Promise.all(order.map(top));
  expect(tops).toEqual([...tops].sort((a, b) => a - b));
});

test("The Wizard dialog shows a group's name above its first field", async ({ page }) => {
  await start(page);
  await page.evaluate(() => {
    (window as unknown as { __fake: { wizardModes: boolean } }).__fake.wizardModes = true;
  });
  // Another board and back, so the Wizards are read again, with the group.
  await chooseBoard(page, "iCEBreaker");
  await chooseBoard(page);
  await menu(page, "wizard:pll");
  const dialog = page.getByRole("dialog", { name: /PLL Wizard/ });
  const heading = dialog.getByRole("heading", { name: "Timing", exact: true });
  // The dialog grows, and moves, when its results come: measure after that.
  await expect(dialog.getByRole("table", { name: "Results" })).toBeVisible();
  await expect(dialog.locator(".fields .field-group")).toHaveText(["Timing"]);
  const top = async (l: ReturnType<typeof dialog.locator>) => (await l.boundingBox())!.y;
  expect(await top(heading)).toBeGreaterThan(await top(dialog.getByLabel("Taps:", { exact: true })));
  expect(await top(heading)).toBeLessThan(await top(dialog.getByLabel("Settle:", { exact: true })));
});

test("The Wizard dialog shows the module's timing as a table, for a Wizard that gives it", async ({ page }) => {
  await start(page);
  await menu(page, "wizard:pll");
  const dialog = page.getByRole("dialog", { name: /PLL Wizard/ });
  const table = dialog.getByRole("table", { name: "Timing" });
  await expect(dialog.getByRole("table", { name: "Results" })).toBeVisible();
  await expect(table).toHaveCount(0);
  await page.evaluate(() => {
    (window as unknown as { __fake: { wizardTiming: boolean } }).__fake.wizardTiming = true;
  });
  await dialog.locator("#wizard-output_mhz").fill("50");
  await expect(table.getByRole("row")).toHaveText([/^clock\s*1\s*2\s*3$/, /^enable\s*1\s*0\s*0$/, /^a, b\s*#1$/]);
  // What's there stands out: a 1 and a mark, not a 0 or an empty cell.
  await expect(table.locator("td.on")).toHaveText(["1", "#1"]);

  // With cycles skipped, the clock row has the cycles' own numbers.
  await page.evaluate(() => {
    (window as unknown as { __fake: { wizardTiming: string } }).__fake.wizardTiming = "skips";
  });
  await dialog.locator("#wizard-output_mhz").fill("51");
  await expect(table.getByRole("row")).toHaveText([/^clock\s*1\s*2\s*…\s*16\s*17$/, /^reset\s*0\s*1\s*…\s*1\s*0$/]);
  await expect(table.locator("td.on")).toHaveText(["1", "1"]);

  // The numbers are at their slots' right ends, where the clock edge is.
  await expect(table.getByRole("columnheader", { name: "17" })).toHaveCSS("text-align", "right");
  await expect(table.getByRole("columnheader", { name: "…" })).toHaveCSS("text-align", "center");
  await expect(table.getByText("clock", { exact: true })).toHaveAttribute("title", /ends with a rising clock edge/);
});

test("The Wizard dialog has a timing table for each part of the module", async ({ page }) => {
  await start(page);
  await page.evaluate(() => {
    (window as unknown as { __fake: { wizardTiming: string } }).__fake.wizardTiming = "groups";
  });
  await menu(page, "wizard:pll");
  const dialog = page.getByRole("dialog", { name: /PLL Wizard/ });
  // Each under its name, with its own cycles.
  await expect(dialog.locator(".part h4")).toHaveText(["Send", "Receive"]);
  await expect(dialog.getByRole("table", { name: "Timing: Send" }).getByRole("row")).toHaveText([
    /^clock\s*1\s*…\s*9$/,
    /^tx\s*start\s*…\s*1$/,
  ]);
  await expect(dialog.getByRole("table", { name: "Timing: Receive" }).getByRole("row")).toHaveText([
    /^clock\s*1\s*2$/,
    /^rx\s*start\s*bit 0$/,
  ]);
});

test("The Wizard dialog's header says there's an error or a warning, and a click goes to it", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 420 });
  await start(page);
  await chooseBoard(page);
  await menu(page, "wizard:pll");
  const dialog = page.getByRole("dialog", { name: /PLL Wizard/ });
  await expect(dialog.getByRole("table", { name: "Results" })).toBeVisible();
  const badge = dialog.locator("header .problem-badge");
  await expect(badge).toHaveCount(0);
  const setWarnings = (warnings: string[]) =>
    page.evaluate((w) => {
      (window as unknown as { __fake: { wizardWarnings: string[] } }).__fake.wizardWarnings = w;
    }, warnings);
  const headerHeight = async () => (await dialog.locator("header").boundingBox())!.height;
  const height = await headerHeight();

  await setWarnings(["No DSP blocks."]);
  await dialog.locator("#wizard-output_mhz").fill("50");
  await expect(badge).toHaveText("⚠ 1 warning");
  await expect(badge).toHaveAttribute("title", "No DSP blocks.");
  expect(await headerHeight()).toBe(height);
  const warning = dialog.locator(".body").getByText("No DSP blocks.");
  await expect(warning).not.toBeInViewport();
  await badge.click();
  await expect(warning).toBeInViewport();

  await setWarnings(["No DSP blocks.", "Slow."]);
  await dialog.locator("#wizard-output_mhz").fill("51");
  await expect(badge).toHaveText("⚠ 2 warnings");

  // A refused value: the error, not the warnings of the last answer.
  await dialog.locator("#wizard-output_mhz").fill("0");
  await expect(badge).toHaveText("⚠ Error");
  await expect(badge).toHaveAttribute("title", /more than 0 MHz/);
  await badge.click();
  await expect(dialog.getByRole("alert")).toBeInViewport();

  await setWarnings([]);
  await dialog.locator("#wizard-output_mhz").fill("50");
  await expect(badge).toHaveCount(0);
});

test("The Wizard dialog's symbol is midway along the form, with the results across the dialog under both", async ({ page }) => {
  await start(page);
  await page.evaluate(() => {
    (window as unknown as { __fake: { wizardModes: boolean } }).__fake.wizardModes = true;
  });
  await chooseBoard(page, "iCEBreaker");
  await chooseBoard(page);
  await menu(page, "wizard:pll");
  const dialog = page.getByRole("dialog", { name: /PLL Wizard/ });
  await expect(dialog.getByRole("table", { name: "Results" })).toBeVisible();
  // One frame for all four: the dialog grows when its results come.
  const gaps = () =>
    page.evaluate(() => {
      const box = (q: string) => document.querySelector(q)!.getBoundingClientRect();
      const [pane, symbol, fields, form] = [".symbol-pane", "svg.symbol", ".fields", ".dialog .rows"].map(box);
      const middle = (b: DOMRect) => (b.top + b.bottom) / 2;
      return Math.max(Math.abs(middle(symbol) - middle(fields)), Math.abs(pane.bottom - form.bottom));
    });
  await expect.poll(gaps).toBeLessThan(2);
  // The results start at the symbol's side, below the line between the two.
  const [results, pane] = await page.evaluate(() =>
    [".results", ".symbol-pane"].map((q) => {
      const b = document.querySelector(q)!.getBoundingClientRect();
      return { left: b.left, top: b.top, bottom: b.bottom };
    }),
  );
  expect(Math.abs(results.left - pane.left)).toBeLessThan(1);
  expect(results.top).toBeGreaterThan(pane.bottom);
});

test("The Wizard dialog's module name follows the Wizard's suggestion until it's typed", async ({ page }) => {
  await start(page);
  await page.evaluate(() => {
    (window as unknown as { __fake: { wizardSuggestsNames: boolean } }).__fake.wizardSuggestsNames = true;
  });
  await chooseBoard(page);
  await menu(page, "wizard:pll");
  const dialog = page.getByRole("dialog", { name: "PLL Wizard" });
  const name = dialog.getByLabel("Module name:", { exact: true });
  // The suggestion for the values replaces the default name, and the code has it.
  await expect(name).toHaveValue("pll_48mhz");
  await expect(dialog.getByLabel("Generated code")).toContainText("module pll_48mhz (");
  await dialog.getByLabel("Output:", { exact: true }).fill("36");
  await expect(name).toHaveValue("pll_36mhz");
  // A name typed by hand stays, whatever the values.
  await name.fill("my_pll");
  await dialog.getByLabel("Output:", { exact: true }).fill("24");
  await expect(dialog.getByLabel("Generated code")).toContainText("12 MHz to 24 MHz");
  await expect(name).toHaveValue("my_pll");
  await expect(dialog.getByLabel("Generated code")).toContainText("module my_pll (");
  // The code's right-click menu (native, with its shortcuts): Copy, greyed
  // out when nothing in the code is selected, copies the selected part;
  // Select All, or its shortcut after a click in the code, selects the code
  // alone; no Clear Output.
  type Menus = { textMenus: { copy: boolean; clear: boolean }[]; menu: (id: string) => void };
  const generated = dialog.getByLabel("Generated code");
  const selection = () => page.evaluate(() => window.getSelection()!.toString());
  const code = (await generated.textContent())!;
  // Opened by its event, since a real right-click on a word selects it (macOS).
  const openMenu = async () => {
    await generated.dispatchEvent("contextmenu", { clientX: 300, clientY: 300 });
    return page.evaluate(() => (window as unknown as { __fake: Menus }).__fake.textMenus.at(-1));
  };
  await page.evaluate(() => window.getSelection()!.removeAllRanges());
  expect(await openMenu()).toEqual({ copy: false, clear: false, paste: null });
  // Text selected elsewhere in the dialog doesn't count.
  await dialog.getByRole("heading").first().evaluate((el) => window.getSelection()!.selectAllChildren(el));
  expect(await openMenu()).toEqual({ copy: false, clear: false, paste: null });
  await generated.evaluate((el) => {
    const range = document.createRange();
    const at = el.textContent!.indexOf("module my_pll");
    range.setStart(el.firstChild!, at);
    range.setEnd(el.firstChild!, at + "module my_pll".length);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
  });
  expect(await openMenu()).toEqual({ copy: true, clear: false, paste: null });
  expect(await selection()).toBe("module my_pll");
  // Copy puts it on the clipboard itself, not by a made-up key press.
  await page.evaluate(() => (window as unknown as { __fake: Menus }).__fake.menu("text-copy"));
  expect(await page.evaluate(() => (window as unknown as { __fake: { copiedText: string } }).__fake.copiedText)).toBe(
    "module my_pll",
  );
  // A selection that goes past the code is cut to it.
  await generated.evaluate((el) => {
    const range = document.createRange();
    range.setStart(el.closest("[role=dialog]")!.querySelector("h2")!, 0);
    range.setEnd(el.firstChild!, 10);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
  });
  expect(await openMenu()).toEqual({ copy: true, clear: false, paste: null });
  expect(await selection()).toBe(code.slice(0, 10));
  await page.evaluate(() => (window as unknown as { __fake: Menus }).__fake.menu("text-select-all"));
  expect(await selection()).toBe(code);
  await page.evaluate(() => window.getSelection()!.removeAllRanges());
  await generated.click();
  await page.keyboard.press("Meta+a");
  expect(await selection()).toBe(code);
  await expect(dialog).toBeVisible();
});

test("The Wizard dialog shows a number's mode as a menu in its row, and Required param hides the number but not its unit", async ({ page }) => {
  type Fake = { wizardModes: boolean; wizardRuns: { parameters: Record<string, unknown> }[] };
  await start(page);
  await page.evaluate(() => {
    (window as unknown as { __fake: Fake }).__fake.wizardModes = true;
  });
  // Another board and back, so the Wizards are read again, with the mode.
  await chooseBoard(page, "iCEBreaker");
  await chooseBoard(page);
  await menu(page, "wizard:pll");
  const dialog = page.getByRole("dialog", { name: "PLL Wizard" });
  const mode = dialog.getByRole("combobox", { name: "Output as" });
  const output = dialog.locator("#wizard-output_mhz");
  // No row of its own: the menu sits before the number, in the number's row.
  await expect(dialog.getByText("Output as:")).toHaveCount(0);
  await expect(mode).toHaveValue("hard_coded");
  await expect(mode).toHaveAttribute("title", /^Hard-coded: built into the module\./);
  // Both boxes in one frame: the dialog is centered and grows when its
  // results come, so two separate reads can see it at two heights (it did
  // on Windows, 38.5 pixels apart).
  const [m, o] = await page.evaluate(() =>
    ["wizard-output_mode", "wizard-output_mhz"].map((id) => {
      const r = document.getElementById(id)!.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    }),
  );
  expect(Math.abs(m!.y - o!.y)).toBeLessThan(2);
  expect(m!.x).toBeLessThan(o!.x);
  // The menu and the number are as wide, and every value without a menu
  // starts where the menu does.
  expect(Math.abs(m!.width - o!.width)).toBeLessThan(1);
  const input = await dialog.getByRole("combobox", { name: "Input" }).boundingBox();
  expect(Math.abs(input!.x - m!.x)).toBeLessThan(1);
  const unitX = (await dialog.locator("#wizard-output_mhz ~ .muted").boundingBox())!.x;
  // Required param: the number is hidden and not sent; the row stays, with
  // the label, at its height.
  const rowHeight = m!.height;
  await mode.selectOption("required");
  await expect(output).toHaveCount(0);
  await expect(dialog.getByText("Output:", { exact: true })).toBeVisible();
  expect((await mode.boundingBox())!.height).toBe(rowHeight);
  // Its unit stays, where it was, after an empty slot as wide as the number.
  const unit = dialog.locator("#wizard-output_mode ~ .muted");
  await expect(unit).toHaveText("MHz");
  expect(Math.abs((await unit.boundingBox())!.x - unitX)).toBeLessThan(1);
  await expect
    .poll(async () => {
      const runs = (await page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.wizardRuns)).at(-1);
      return runs?.parameters;
    })
    .toMatchObject({ output_mode: "required" });
  const last = await page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.wizardRuns.at(-1));
  expect(last!.parameters).not.toHaveProperty("output_mhz");
  // Back to Optional param: the number is back with its value.
  await mode.selectOption("optional");
  await expect(output).toHaveValue("48");
  // A unit by another value (unit_when): kHz while the input is 10.
  const input10 = dialog.getByRole("combobox", { name: "Input" });
  await input10.fill("10");
  await expect(dialog.locator("#wizard-output_mhz ~ .muted")).toHaveText("kHz");
  await input10.fill("12");
  await expect(dialog.locator("#wizard-output_mhz ~ .muted")).toHaveText("MHz");
  // The run for Input 12 lands first (it waits a moment after typing), so
  // the count below starts after it: on a slow machine it came later.
  await expect
    .poll(async () =>
      (await page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.wizardRuns)).at(-1)?.parameters.input_mhz,
    )
    .toBe(12);
  await page.waitForTimeout(400);
  // An empty number is the form's problem, never its default: no run, and
  // no Add.
  const runsBefore = (await page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.wizardRuns)).length;
  await output.fill("");
  await expect(dialog.getByRole("alert")).toHaveText("Output needs a value.");
  await expect(dialog.getByRole("button", { name: "Add to wizards.sv" })).toHaveCount(0);
  await page.waitForTimeout(400);
  expect((await page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.wizardRuns)).length).toBe(runsBefore);
  await output.fill("50");
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Add to wizards.sv" })).toBeVisible();
  // The arrows go to the next valid value: the next whole number, within
  // min (1) and max (500), and stop there.
  await output.press("ArrowUp");
  await expect(output).toHaveValue("51");
  await output.fill("50.5");
  await output.press("ArrowDown");
  await expect(output).toHaveValue("50");
  await output.fill("499");
  await output.press("ArrowUp");
  await output.press("ArrowUp");
  await expect(output).toHaveValue("500");
  await output.fill("0");
  await output.press("ArrowUp");
  await expect(output).toHaveValue("1");
  await output.press("ArrowDown");
  await expect(output).toHaveValue("1");
  // A power of 2 (power_of_2): Up and Down go to the next power of 2 and
  // stop at min (4) and max (64); a typed value stays as typed.
  const taps = dialog.getByLabel("Taps:", { exact: true });
  await expect(taps).toHaveValue("16");
  await taps.press("ArrowUp");
  await expect(taps).toHaveValue("32");
  await taps.press("ArrowUp");
  await taps.press("ArrowUp");
  await expect(taps).toHaveValue("64");
  await taps.press("ArrowDown");
  await expect(taps).toHaveValue("32");
  for (let i = 0; i < 4; i++) await taps.press("ArrowDown");
  await expect(taps).toHaveValue("4");
  await taps.fill("20");
  await expect(taps).toHaveValue("20");
  await taps.press("ArrowUp");
  await expect(taps).toHaveValue("32");
  // The field's own arrows: a step of 1 that isn't typing, as the browser
  // fires it, goes to the next power too.
  await taps.evaluate((el: HTMLInputElement) => {
    el.value = String(el.valueAsNumber + 1);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(taps).toHaveValue("64");
  await taps.evaluate((el: HTMLInputElement) => {
    el.value = String(el.valueAsNumber - 1);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(taps).toHaveValue("32");
  await expect
    .poll(async () => (await page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.wizardRuns)).at(-1)?.parameters)
    .toMatchObject({ taps: 32 });
  // Arrows and suggestions: the usual values in a menu next to the field.
  await dialog.getByLabel("Taps: usual values").selectOption("8");
  await expect(taps).toHaveValue("8");
  await taps.press("ArrowUp");
  await expect(taps).toHaveValue("16");
  // Suggestions without arrows (the board's clocks): a field like the
  // debugger's baud rate, its menu with every value at first (the numbers alone), the current
  // one included; any value can be typed, kept as typed.
  const clock = dialog.getByRole("combobox", { name: "Input" });
  await clock.click();
  const options = dialog.locator("#wizard-input_mhz-list").getByRole("option");
  // The numbers alone: no unit (it's next to the field) and no label (a
  // board clock's name).
  await expect(options).toHaveText(["12", "25"]);
  await options.nth(1).click();
  await expect(clock).toHaveValue("25");
  await clock.press("ArrowUp");
  await clock.press("Escape");
  await expect(clock).toHaveValue("25");
  await clock.fill("25.");
  await expect(clock).toHaveValue("25.");
  await clock.fill("25.175");
  await expect
    .poll(async () => (await page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.wizardRuns)).at(-1)?.parameters)
    .toMatchObject({ input_mhz: 25.175 });
  // No arrows (a time): Up and Down leave it as it is.
  const settle = dialog.getByLabel("Settle:", { exact: true });
  await expect(settle).toHaveClass(/no-arrows/);
  await settle.press("ArrowUp");
  await expect(settle).toHaveValue("2.5");
});

test("Project > Add Wizard Module: the PLL Wizard adds its module to wizards.sv", async ({ page }) => {
  type Fake = {
    menuState: { wizardMenus: { label: string; items: { id: string; label: string; enabled: boolean }[] }[] } | null;
    wizardRuns: { wizard: string; board: string; parameters: Record<string, unknown> }[];
    wizardsEdits: { operation: string; index?: number; on?: boolean }[];
  };
  const fake = () => page.evaluate(() => (window as unknown as { __fake: Fake }).__fake);
  await start(page);
  await chooseBoard(page);
  await expect
    .poll(async () => (await fake()).menuState?.wizardMenus)
    .toEqual([{ label: "Clocks", items: [{ id: "pll", label: "PLL", enabled: true }] }]);
  // The toolbar's Wizards button opens the Wizards page's menu under it,
  // with no Show wizards.sv while the project has none; Escape closes it.
  const wizardsButton = page.getByRole("button", { name: "Add a Wizard module" });
  await expect(wizardsButton).toBeEnabled();
  await wizardsButton.click();
  const toolbarMenu = page.locator(".toolbar .add-menu");
  // A group's Wizards open to its side, as in the Project menu.
  await expect(toolbarMenu.first().getByRole("menuitem")).toHaveText(["Clocks▸"]);
  await toolbarMenu.first().getByRole("menuitem", { name: "Clocks" }).hover();
  await expect(page.getByRole("menu", { name: "Clocks" }).getByRole("menuitem")).toHaveText(["PLL…"]);
  const buttonBox = await wizardsButton.boundingBox();
  const menuBox = await toolbarMenu.boundingBox();
  expect(menuBox!.y).toBeGreaterThanOrEqual(buttonBox!.y + buttonBox!.height);
  await page.keyboard.press("Escape");
  await expect(toolbarMenu).toHaveCount(0);

  await menu(page, "wizard:pll");
  const dialog = page.getByRole("dialog", { name: "PLL Wizard" });
  await expect(dialog).not.toContainText("Board:");
  // A click outside the dialog leaves it open: only Close, ✕ or Escape
  // close it, so a stray click doesn't lose its values.
  await page.mouse.click(5, 5);
  await expect(dialog).toBeVisible();
  // Results and the code come as soon as it opens, and follow the values.
  // A row per result: its label, then its value with its unit right after it.
  const results = dialog.getByRole("table", { name: "Results" }).getByRole("row");
  await expect(results).toHaveText([/^Frequency\s*48\s*MHz$/, /^Error\s*0\s*%$/]);
  // Every value starts at the same place, whatever its length.
  const starts = await dialog
    .locator(".result .whole")
    .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().left)));
  expect(new Set(starts).size).toBe(1);
  await expect(dialog.getByLabel("Generated code")).toContainText("12 MHz to 48 MHz");
  await expect(dialog.locator(".result .whole.emphasize")).toHaveCount(0);
  // A port's hover text: its direction, a space, its name (2026-12: the space was lost).
  const tips = await dialog.getByRole("img", { name: "The module's ports" }).locator("title").allTextContents();
  expect(tips.length).toBeGreaterThan(0);
  for (const t of tips) expect(t).toMatch(/^(input|output|inout) [A-Za-z_]/);
  // A frequency other than the one asked for stands out.
  await dialog.getByLabel("Output:", { exact: true }).fill("100");
  await expect(results).toHaveText([
    /^Frequency\s*100\.5\s*MHz$/,
    /^Error\s*0\.5\s*%$/,
    /^Exact nearby\s*99\s*·\s*100\.5\s*·\s*102\s*MHz$/,
  ]);
  await expect(dialog.locator(".result .whole.emphasize")).toHaveCount(2);
  // A suggested frequency is a click away: it goes in the field, and the
  // suggestions go, with the code where it was.
  const top = async () => (await dialog.getByLabel("Generated code").boundingBox())!.y;
  const before = await top();
  await dialog.getByRole("button", { name: "102", exact: true }).click();
  await expect(dialog.getByLabel("Output:", { exact: true })).toHaveValue("102");
  // The focus stays in the dialog, but not in the field, whose menu would
  // cover the results.
  await expect(dialog.getByRole("table", { name: "Results" })).toBeFocused();
  await expect(dialog.getByLabel("Generated code")).toContainText("12 MHz to 102 MHz");
  await expect(results).toHaveText([/^Frequency\s*102\s*MHz$/, /^Error\s*0\s*%$/]);
  await expect(dialog.getByRole("button", { name: "102", exact: true })).toHaveCount(0);
  expect(await top()).toBe(before);
  await dialog.getByLabel("Output:", { exact: true }).fill("36");
  await expect(dialog.getByLabel("Generated code")).toContainText("12 MHz to 36 MHz");
  expect((await fake()).wizardRuns.at(-1)).toMatchObject({
    wizard: "pll",
    board: "icesugar-1-5",
    parameters: { output_mhz: 36, module_name: "pll" },
  });
  // A refused value shows the engine's message; the code pane stays, empty.
  await dialog.getByLabel("Output:", { exact: true }).fill("0");
  await expect(dialog.getByRole("alert")).toHaveText("The output frequency must be more than 0 MHz.");
  await expect(dialog.getByLabel("Generated code")).toBeVisible();
  expect(await dialog.getByLabel("Generated code").innerText()).toBe("");
  await dialog.getByLabel("Output:", { exact: true }).fill("36");
  await expect(dialog.getByLabel("Output:", { exact: true })).toHaveAttribute("title", "The frequency you want.");

  // Add: the module goes into wizards.sv (made now), whose tab shows the
  // Wizards page, and the dialog closes.
  await dialog.getByRole("button", { name: "Add to wizards.sv" }).click();
  await expect(dialog).toBeHidden();
  await expect(tab(page, "wizards.sv")).toBeVisible();
  const wizardsPage = page.getByLabel("Code Wizards", { exact: true });
  await expect(wizardsPage).toContainText("wizards.sv · 1 module, 1 on · iCESugar v1.5");
  // One list, with no headings for the groups.
  await expect(wizardsPage.getByRole("heading")).toHaveText(["Code Wizards"]);
  const rows = wizardsPage.locator(".row");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("pll");
  await expect(rows.first()).toContainText("12 MHz → 36 MHz");
  await expect(rows.first()).toContainText("OK");
  await expect(rows.first().locator(".pill")).toHaveAttribute(
    "title",
    "Up to date: no need to regenerate this code.",
  );
  await expect(rows.first().getByRole("button", { name: "Duplicate" })).toHaveAttribute(
    "title",
    "Add a copy of this module, turned off, to wizards.sv",
  );
  // The module just added is highlighted, and in view.
  await expect(rows.first()).toHaveClass(/selected/);
  await expect(rows.first()).toBeInViewport();
  // Now the toolbar's menu has Show wizards.sv, which goes back to its tab;
  // a click outside closes the menu.
  await tab(page, "main.v").click();
  await expect(wizardsPage).toBeHidden();
  await wizardsButton.click();
  await toolbarMenu.getByRole("menuitem", { name: "Show wizards.sv" }).click();
  await expect(toolbarMenu).toHaveCount(0);
  await expect(wizardsPage).toBeVisible();
  await wizardsButton.click();
  await expect(toolbarMenu).toBeVisible();
  await page.mouse.click(5, 300);
  await expect(toolbarMenu).toHaveCount(0);

  // The Alhambra II's FPGA has no PLL (in the fake engine): grayed out.
  await chooseBoard(page, "Alhambra II");
  await expect
    .poll(async () => (await fake()).menuState?.wizardMenus[0].items[0].enabled)
    .toBe(false);
});

// Split from the test above, which ran past the 30 s limit on GitHub's Ubuntu
// runners in WebKit (2026-12-14).
test("Wizards page: switches, Duplicate and Delete", async ({ page }) => {
  type Fake = { wizardsEdits: { operation: string; index?: number; on?: boolean }[] };
  const fake = () => page.evaluate(() => (window as unknown as { __fake: Fake }).__fake);
  await start(page);
  await chooseBoard(page);
  const dialog = page.getByRole("dialog", { name: "PLL Wizard" });
  const wizardsPage = page.getByLabel("Code Wizards", { exact: true });
  const rows = wizardsPage.locator(".row");
  await menu(page, "wizard:pll");
  await dialog.getByLabel("Output:", { exact: true }).fill("36");
  await expect(dialog.getByLabel("Generated code")).toContainText("12 MHz to 36 MHz");
  await dialog.getByRole("button", { name: "Add to wizards.sv" }).click();
  await expect(wizardsPage).toContainText("1 module, 1 on");

  // Another module of the same name: added on, the first one turned off.
  await menu(page, "wizard:pll");
  await dialog.getByLabel("Output:", { exact: true }).fill("60");
  await expect(dialog.getByLabel("Generated code")).toContainText("12 MHz to 60 MHz");
  await dialog.getByRole("button", { name: "Add to wizards.sv" }).click();
  await expect(page.locator(".status-text")).toContainText("off now");
  await expect(wizardsPage).toContainText("2 modules, 1 on");
  // The new one is highlighted, not the first.
  await expect(rows.nth(1)).toHaveClass(/selected/);
  await expect(rows.nth(0)).not.toHaveClass(/selected/);
  await expect(page.getByRole("switch", { name: "pll on" }).first()).not.toBeChecked();
  await expect(page.getByRole("switch", { name: "pll on" }).nth(1)).toBeChecked();
  // The switch turns the first back on, and the second off.
  await page.getByRole("switch", { name: "pll on" }).first().check();
  await expect(page.getByRole("switch", { name: "pll on" }).nth(1)).not.toBeChecked();
  expect((await fake()).wizardsEdits.at(-1)).toMatchObject({ operation: "set_on", index: 0, on: true });

  // The tab never shows the file's text (an external viewer does).
  await expect(wizardsPage.getByRole("button", { name: "Show text" })).toHaveCount(0);
  await expect(page.locator(".cm-content")).toBeHidden();

  // Duplicate adds an off copy; Delete removes a module, after asking.
  await rows.first().getByRole("button", { name: "Duplicate" }).click();
  await expect(wizardsPage).toContainText("3 modules, 1 on");
  await rows.nth(1).getByRole("button", { name: "Delete" }).click();
  await expect(wizardsPage).toContainText("2 modules, 1 on");
  // Edit > Undo brings it back, as the question says, and so do its keys.
  await menu(page, "undo");
  await expect(wizardsPage).toContainText("3 modules, 1 on");
  await menu(page, "redo");
  await expect(wizardsPage).toContainText("2 modules, 1 on");
  await page.keyboard.press("ControlOrMeta+Z");
  await expect(wizardsPage).toContainText("3 modules, 1 on");
});

test("A scrolled editor stays where it is when it's clicked, and when the project is saved", async ({ page }) => {
  await start(page);
  const editor = page.locator(".cm-content");
  await editor.click();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.insertText(Array.from({ length: 300 }, (_, i) => `  wire w${i};`).join("\n"));
  await page.keyboard.press("ControlOrMeta+Home");
  const top = () => page.evaluate(() => Math.round(document.querySelector(".cm-scroller")!.scrollTop));
  const scroll = (to: number) =>
    page.evaluate((to) => void (document.querySelector(".cm-scroller")!.scrollTop = to), to);
  await expect(page.locator(".cm-activeLine")).toHaveText("  wire w0;");
  await expect.poll(top).toBe(0);
  // The project's first save gives it a folder, which the language server's
  // addresses have.
  await scroll(3000);
  await expect(page.locator(".cm-line", { hasText: "wire w170;" })).toBeVisible();
  await menu(page, "save");
  await expect(page.locator(".status-text")).toContainText("Saved");
  await page.waitForTimeout(300);
  expect(await top()).toBe(3000);
  // The cursor is out of view, and the focus elsewhere.
  for (const button of ["left", "right"] as const) {
    await page.getByTitle(/^Verify/).focus();
    await scroll(button === "left" ? 2000 : 4000);
    await page.waitForTimeout(300);
    const before = await top();
    const box = (await page.locator(".cm-scroller").boundingBox())!;
    await page.mouse.click(box.x + 200, box.y + 100, { button });
    await page.waitForTimeout(300);
    expect(await top()).toBe(before);
  }
});

test("Edit > Undo and Redo act on what has the focus, a rename in every file", async ({ page }) => {
  await start(page);
  await pinsAsText(page);
  const code = page.locator(".cm-line");
  const status = page.locator(".status-text");
  const write = async (file: string, text: string) => {
    await tab(page, file).click();
    await page.locator(".cm-content").click();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.insertText(text);
  };
  await write("pinout.pcf", "set_io clk 35");
  await write("main_tb.v", "main dut(.clk(clk));");
  await write("main.v", "module main(input clk, output led);\n  assign led = clk;\nendmodule");
  // On the clk of set_io clk 35, as in the rename test.
  await tab(page, "pinout.pcf").click();
  await code.nth(0).click({ position: { x: 70, y: 5 } });
  await menu(page, "rename");
  await page.getByLabel("New name").fill("osc");
  await page.keyboard.press("Enter");
  await expect(status).toContainText("Renamed clk to osc");
  // Another command's message takes the status line's Undo away, not this one.
  await page.getByTitle(/^Verify/).click();
  await expect(page.getByTitle("Undo the rename, in every file")).toHaveCount(0);
  await tab(page, "main.v").click();
  await menu(page, "undo");
  await expect(status).toHaveText("Undid the rename of clk to osc.");
  await expect(code.nth(1)).toHaveText("  assign led = clk;");
  await menu(page, "redo");
  await expect(status).toHaveText("Renamed clk to osc again.");
  await tab(page, "pinout.pcf").click();
  await expect(code.nth(0)).toHaveText("set_io osc 35");

  // The pin file's form, where the editor is hidden.
  await page.getByRole("button", { name: "Form", exact: true }).click();
  await menu(page, "undo");
  await expect(status).toHaveText("Undid the rename of clk to osc.");

  // A text field's own typing, not the code behind it.
  await tab(page, "main.v").click();
  await menu(page, "find");
  const field = page.getByRole("textbox", { name: "Find" });
  await field.pressSequentially("led");
  await menu(page, "undo");
  await expect(field).not.toHaveValue("led");
  await expect(code.nth(1)).toHaveText("  assign led = clk;");

  // Nothing behind a dialog.
  await menu(page, "settings");
  await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "OK" }).focus();
  await menu(page, "undo");
  await expect(code.nth(1)).toHaveText("  assign led = clk;");
});

test("The Wizards page's Edit opens the Wizard with the module's values and replaces it", async ({ page }) => {
  // A long test (the Wizard, View and the row menus, opened several times):
  // past 30 seconds on busy CI runners (Ubuntu and Windows, 2026-12), 4 on a Mac.
  test.slow();
  type Fake = {
    copiedText: string | null;
    wizardsEdits: { operation: string; index?: number }[];
  };
  const fake = () => page.evaluate(() => (window as unknown as { __fake: Fake }).__fake);
  // Closes the Wizard dialog once the Wizard's code is in: the dialog grows
  // when it comes (about 200 ms after it opens), and a click while it grew
  // missed the moving Close on a busy runner, leaving the dialog open.
  const closeWizard = async () => {
    const dialog = page.getByRole("dialog", { name: "PLL Wizard" });
    await expect(dialog.getByLabel("Generated code")).toContainText("module pll");
    await dialog.getByRole("button", { name: "Close", exact: true }).click();
    await expect(dialog).toHaveCount(0);
  };
  await start(page);
  await chooseBoard(page);
  await menu(page, "wizard:pll");
  let dialog = page.getByRole("dialog", { name: "PLL Wizard" });
  // The module's name comes first, and the code pane shows the module alone.
  await expect(dialog.locator("input").first()).toHaveValue("pll");
  await dialog.getByLabel("Output:", { exact: true }).fill("36");
  await expect(dialog.getByLabel("Generated code")).toContainText("12 MHz to 36 MHz");
  await expect(dialog.getByLabel("Generated code")).not.toContainText("Open Logix Wizard");
  await dialog.getByRole("button", { name: "Add to wizards.sv" }).click();
  const row = page.getByLabel("Code Wizards", { exact: true }).locator(".row").first();
  await expect(row.locator(".summary")).toHaveText("12 MHz → 36 MHz");
  await expect(row.getByRole("button", { name: "Copy instantiation" })).toHaveCount(0);

  // Details: the Wizard and its values, no ports (View has the code).
  await row.getByRole("button", { name: "Show details" }).click();
  await expect(row.locator(".details")).toContainText("Clocks > PLL Wizard");
  await expect(row.locator(".details")).not.toContainText("clock_out");

  // View: the instantiation (the Wizard run again) and the module without its marks, each with Copy.
  await row.getByRole("button", { name: "View code", exact: true }).click();
  const code = page.getByRole("dialog", { name: "pll's code" });
  await expect(code.getByLabel("Instantiation")).toHaveText("pll pll(.clock_in(clk), .clock_out(), .locked());");
  await expect(code.getByLabel("Module")).toContainText("module pll (");
  await expect(code.getByLabel("Module")).not.toContainText("Begin Open Logix Wizard");
  // The × is at the top right, on the name's line.
  const nameBox = (await code.getByRole("heading", { name: "pll" }).boundingBox())!;
  const xBox = (await code.getByTitle("Close", { exact: true }).boundingBox())!;
  expect(Math.abs(nameBox.y + nameBox.height / 2 - (xBox.y + xBox.height / 2))).toBeLessThan(6);
  expect(xBox.x).toBeGreaterThan(nameBox.x + 500);
  // Both parts scroll as one, with one scroll bar (the user's request,
  // 2026-12-23): the instantiation's title and Copy stay at the top, then
  // the module's take their place.
  const scroll = await code.evaluate((el) => {
    const parts = el.querySelector<HTMLElement>(".parts")!;
    const pres = [...parts.querySelectorAll("pre")];
    const added = pres.map((p, i) => p.appendChild(document.createTextNode("\nline".repeat(i ? 200 : 40))));
    const heads = [...parts.querySelectorAll(".part")];
    const top = (e: Element) => Math.round(e.getBoundingClientRect().top - parts.getBoundingClientRect().top);
    const r: Record<string, unknown> = {
      one: parts.scrollHeight > parts.clientHeight && pres.every((p) => p.scrollHeight <= p.clientHeight),
      inside: el.getBoundingClientRect().bottom <= window.innerHeight,
    };
    parts.scrollTop = 200;
    r.first = [top(heads[0]), top(heads[1]) > 100];
    parts.scrollTop = parts.scrollHeight;
    const b = heads[1].getBoundingClientRect();
    r.second = [top(heads[1]), heads[1].contains(document.elementFromPoint(b.left + 10, b.top + b.height / 2))];
    r.end = Math.round(pres[1].getBoundingClientRect().bottom) <= Math.round(parts.getBoundingClientRect().bottom);
    parts.scrollTop = 0;
    added.forEach((t) => t.remove());
    return r;
  });
  expect(scroll).toEqual({ one: true, inside: true, first: [0, true], second: [0, true], end: true });
  // An 80-column line, the longest Wizards write, shows with no horizontal
  // scroll bar, at any editor font size that fits the window, even with
  // a scroll bar that takes room (as on a Mac set to always show them),
  // here wider than any system's, for a margin: 80 columns' width is
  // fractional, and a box that just fits overflowed on a Mac.
  await page.addStyleTag({ content: ".parts::-webkit-scrollbar { width: 24px; height: 24px; }" });
  const fits = () =>
    code.getByLabel("Module").evaluate((el) => {
      // Enough lines for a vertical scroll bar too.
      const line = el.appendChild(document.createTextNode(("\n" + "0".repeat(80)).repeat(100)));
      const parts = el.parentElement!;
      const fit = parts.scrollWidth <= parts.clientWidth;
      line.remove();
      return fit;
    });
  expect(await fits()).toBe(true);
  await page.evaluate(() => document.documentElement.style.setProperty("--editor-font-size", "16px"));
  expect(await fits()).toBe(true);
  await page.evaluate(() => document.documentElement.style.removeProperty("--editor-font-size"));
  await code.getByRole("button", { name: "Copy" }).first().click();
  await expect.poll(async () => (await fake()).copiedText).toContain("pll pll(.clock_in(clk)");
  // Each Copy says it copied, next to it, for a moment.
  await expect(code.getByRole("status")).toHaveText("Copied.");
  await code.getByRole("button", { name: "Copy" }).nth(1).click();
  await expect.poll(async () => (await fake()).copiedText).toContain("module pll (");
  await expect(code.getByRole("status")).toHaveCount(1);
  await expect(code.locator(".part").nth(1).getByRole("status")).toHaveText("Copied.");
  await expect(code.getByRole("status")).toHaveCount(0, { timeout: 4000 });
  // Right-click > Select All selects one part's code alone.
  for (const part of ["Module", "Instantiation"]) {
    await code.getByLabel(part, { exact: true }).click({ button: "right" });
    await page.evaluate(() =>
      (window as unknown as { __fake: { menu: (id: string) => void } }).__fake.menu("text-select-all"),
    );
    expect(await page.evaluate(() => window.getSelection()!.toString())).toBe(
      await code.getByLabel(part, { exact: true }).textContent(),
    );
  }
  await page.evaluate(() => window.getSelection()!.removeAllRanges());
  // Selecting a word highlights it everywhere in both parts, ignoring case,
  // inside longer names too; an empty selection clears it.
  const highlighted = () => page.evaluate(() => CSS.highlights.get("wizard-word")?.size ?? 0);
  const expected = await code.locator("pre").evaluateAll((els) =>
    els.reduce((n, el) => n + (el.textContent!.match(/pll/gi) ?? []).length, 0),
  );
  expect(expected).toBeGreaterThan(2);
  await code.getByLabel("Instantiation").evaluate((el) => {
    const r = document.createRange();
    r.setStart(el.firstChild!, 0);
    r.setEnd(el.firstChild!, 3);
    document.getSelection()!.removeAllRanges();
    document.getSelection()!.addRange(r);
  });
  await expect.poll(highlighted).toBe(expected);
  await page.evaluate(() => document.getSelection()!.removeAllRanges());
  await expect.poll(highlighted).toBe(0);
  await code.getByRole("button", { name: "Close", exact: true }).click();

  // One click on a row highlights it, open or not; a double click opens its
  // Wizard, as Edit does, but not on the row's controls.
  await row.locator(".summary").click();
  await expect(row).toHaveClass(/selected/);
  await row.getByRole("button", { name: "Hide details" }).dblclick();
  await expect(page.getByRole("dialog", { name: "PLL Wizard" })).toHaveCount(0);
  await row.locator(".name").dblclick();
  dialog = page.getByRole("dialog", { name: "PLL Wizard" });
  await expect(dialog.getByLabel("Output:", { exact: true })).toHaveValue("36");
  await closeWizard();

  // A right-click on a row opens its menu, with the row's operations.
  await row.locator(".summary").click({ button: "right" });
  const rowMenu = page.getByRole("menu", { name: "pll menu" });
  await expect(rowMenu.getByRole("menuitem")).toHaveText(["Edit", "View code", "Diagram", "Duplicate", "Delete"]);
  await page.keyboard.press("Escape");
  await expect(rowMenu).toHaveCount(0);
  await row.locator(".name").click({ button: "right" });
  await rowMenu.getByRole("menuitem", { name: "Edit" }).click();
  dialog = page.getByRole("dialog", { name: "PLL Wizard" });
  await expect(dialog.getByLabel("Output:", { exact: true })).toHaveValue("36");
  await closeWizard();

  // Edit starts from the module's values; Update puts the new code in place
  // and closes the dialog.
  await row.getByRole("button", { name: "Edit" }).click();
  dialog = page.getByRole("dialog", { name: "PLL Wizard" });
  await expect(dialog.getByLabel("Output:", { exact: true })).toHaveValue("36");
  await expect(dialog.getByRole("button", { name: /^Add / })).toHaveCount(0);
  // Update is off until a value changes.
  await expect(dialog.getByRole("button", { name: "Update" })).toBeDisabled();
  await dialog.getByLabel("Output:", { exact: true }).fill("60");
  await expect(dialog.getByLabel("Generated code")).toContainText("12 MHz to 60 MHz");
  await dialog.getByRole("button", { name: "Update" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator(".status-text")).toHaveText("Updated pll in wizards.sv.");
  expect((await fake()).wizardsEdits.at(-1)).toMatchObject({ operation: "replace", index: 0 });
  await expect(row).toContainText("12 MHz → 60 MHz");
  // The module just updated is highlighted.
  await expect(row).toHaveClass(/selected/);
});

test("Search in a Wizard's code: in its dialog, and in both parts of View code", async ({ page }) => {
  const marked = () =>
    page.evaluate(() => {
      const css = CSS.highlights as unknown as Map<string, Set<Range>>;
      const now = css.get("code-match-current");
      const at = now && [...now][0];
      return {
        all: css.get("code-match")?.size ?? 0,
        now: at?.toString() ?? null,
        part: at?.startContainer.parentElement?.closest("pre")?.getAttribute("aria-label") ?? null,
      };
    });
  const matches = (scope: Locator, text: string) =>
    scope.locator("pre").evaluateAll(
      (els, t) => els.reduce((n, el) => n + el.textContent!.toLowerCase().split(t).length - 1, 0),
      text,
    );
  await start(page);
  await chooseBoard(page);
  await menu(page, "wizard:pll");
  const dialog = page.getByRole("dialog", { name: "PLL Wizard" });
  await expect(dialog.getByLabel("Generated code")).toContainText("module pll");

  // By the page's own platform: the test browser may say Mac on another system.
  const mac = /^Mac/.test(await page.evaluate(() => navigator.platform));
  const searchKeys = mac ? "Meta+f" : "Control+f";
  // In the Wizard's dialog, opened by Edit > Find, which gets the keys first
  // on Windows and Linux: its code, not its fields.
  await menu(page, "find");
  const field = dialog.getByRole("textbox", { name: "Search the code" });
  const count = dialog.locator(".count");
  await expect(field).toBeFocused();
  await field.fill("no such text");
  await expect(count).toHaveText("No matches");
  await expect(dialog.getByRole("button", { name: "Next match" })).toBeDisabled();
  await field.fill("MHZ");
  const mhz = await matches(dialog, "mhz");
  expect(mhz).toBeGreaterThan(1);
  await expect(count).toHaveText(`1 of ${mhz}`);
  // The matches follow the code when a value changes, the field's focus kept.
  await field.fill("36 mhz");
  await expect(count).toHaveText("No matches");
  const output = dialog.getByLabel("Output:", { exact: true });
  await output.fill("36");
  await expect(count).toHaveText(/^1 of \d+$/);
  await expect(output).toBeFocused();
  // Escape closes the search, and only then the dialog.
  await page.keyboard.press("Escape");
  await expect(field).toHaveCount(0);
  expect(await marked()).toEqual({ all: 0, now: null, part: null });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Add to wizards.sv" }).click();

  // View code: one search for both parts, around at the ends.
  await page.getByRole("button", { name: "View code", exact: true }).click();
  const code = page.getByRole("dialog", { name: "pll's code" });
  await expect(code.getByLabel("Instantiation")).toContainText("pll pll(");
  const header = (await code.locator("header").boundingBox())!.height;
  await code.getByRole("button", { name: "Search", exact: true }).click();
  expect((await code.locator("header").boundingBox())!.height).toBe(header);
  const search = code.getByRole("textbox", { name: "Search the code" });
  // Away from the window's ×, with an × of its own.
  const own = code.getByRole("button", { name: "Close the search" });
  const windowX = (await code.getByTitle("Close", { exact: true }).boundingBox())!;
  const ownX = (await own.boundingBox())!;
  expect(windowX.x - (ownX.x + ownX.width)).toBeGreaterThan(80);
  await own.click();
  await expect(search).toHaveCount(0);
  await expect(code).toBeVisible();
  await code.getByRole("button", { name: "Search", exact: true }).click();
  await search.fill("pll");
  const all = await matches(code, "pll");
  const at = code.locator(".count");
  await expect(at).toHaveText(`1 of ${all}`);
  expect(await marked()).toEqual({ all, now: "pll", part: "Instantiation" });
  await search.press("Shift+Enter");
  await expect(at).toHaveText(`${all} of ${all}`);
  expect((await marked()).part).toBe("Module");
  await search.press("Enter");
  await expect(at).toHaveText(`1 of ${all}`);
  await code.getByRole("button", { name: "Next match" }).click();
  await expect(at).toHaveText(`2 of ${all}`);
  // A match far down is scrolled into view, below the part's title.
  await code.getByLabel("Module").evaluate((el) => {
    el.appendChild(document.createTextNode("\nline".repeat(200) + "\nfar_away"));
  });
  await search.fill("far_away");
  await expect(at).toHaveText("1 of 1");
  const inView = await page.evaluate(() => {
    const r = [...(CSS.highlights as unknown as Map<string, Set<Range>>).get("code-match-current")!][0];
    const m = r.getBoundingClientRect();
    const box = document.querySelector(".parts")!.getBoundingClientRect();
    return m.top > box.top + 30 && m.bottom <= box.bottom;
  });
  expect(inView).toBe(true);
  // Selected text is what the keys search for.
  await search.press("Escape");
  await expect(search).toHaveCount(0);
  await code.getByLabel("Module").evaluate((el) => {
    const r = document.createRange();
    r.setStart(el.firstChild!, 0);
    r.setEnd(el.firstChild!, 6);
    document.getSelection()!.removeAllRanges();
    document.getSelection()!.addRange(r);
  });
  const selected = await page.evaluate(() => document.getSelection()!.toString());
  await page.keyboard.press(searchKeys);
  await expect(search).toHaveValue(selected);
  await page.keyboard.press("Escape");
  await expect(code).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(code).toHaveCount(0);
  // Escape works as soon as the window opens, too.
  await page.getByRole("button", { name: "View code", exact: true }).click();
  await expect(code).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(code).toHaveCount(0);
});

/** A word's middle in a piece of read-only code: its n-th appearance. */
const wordPlace = (code: Locator, word: string, nth = 0) =>
  code.evaluate(
    (el, [word, nth]) => {
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let left = nth as number;
      while (walk.nextNode()) {
        const t = walk.currentNode as Text;
        for (const m of t.data.matchAll(new RegExp(`\\b${word}\\b`, "g"))) {
          if (left--) continue;
          const r = document.createRange();
          r.setStart(t, m.index);
          r.setEnd(t, m.index + m[0].length);
          t.parentElement!.scrollIntoView({ block: "nearest" });
          const b = r.getBoundingClientRect();
          return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
        }
      }
      throw new Error(`no ${word}`);
    },
    [word, nth] as [string, number],
  );

test("Hovering a name in a Code Wizard's code shows its declaration", async ({ page }) => {
  await start(page);
  await chooseBoard(page);
  await menu(page, "wizard:pll");
  const box = page.locator(".code-hover");
  const link = box.getByRole("button");
  let dialog = page.getByRole("dialog", { name: "PLL Wizard" });
  const made = dialog.getByLabel("Generated code");
  await expect(made).toContainText("module pll");
  // On its own declaration: the box, with no link; it goes with the mouse.
  let at = await wordPlace(made, "clock_in");
  await page.mouse.move(at.x, at.y);
  await expect(box.locator("pre")).toHaveText("input clock_in");
  await expect(box.locator("p")).toHaveText("The board's clock.");
  await expect(link).toHaveCount(0);
  await page.mouse.move(5, 5);
  await expect(box).toHaveCount(0);
  await dialog.getByRole("button", { name: "Add to wizards.sv" }).click();
  await expect(dialog).toHaveCount(0);

  const row = page.getByLabel("Code Wizards", { exact: true }).locator(".row").first();
  await row.getByRole("button", { name: "View code", exact: true }).click();
  dialog = page.getByRole("dialog", { name: "pll's code" });
  const use = dialog.getByLabel("Instantiation");
  const code = dialog.getByLabel("Module");
  await expect(use).toContainText("clock_in");
  // From the instantiation, the name leads to the module's code below.
  at = await wordPlace(use, "clock_out");
  await page.mouse.move(at.x, at.y);
  await expect(box.locator("pre")).toHaveText("output clock_out");
  // The mouse can go to the box, and the dialog's search doesn't see it.
  const b = (await link.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 5 });
  await expect(box).toHaveCount(1);
  await link.click();
  await expect(box).toHaveCount(0);
  await expect(dialog.locator(".at-line")).toHaveText(/^\s*output clock_out,/);
  await expect(code.locator(".at-line")).toBeInViewport();
  // In the module's own code, with a line above still marked.
  at = await wordPlace(code, "clock_in");
  await page.mouse.move(at.x, at.y);
  await expect(box.locator("pre")).toHaveText("input clock_in");
  await page.mouse.move(5, 5);
  await expect(box).toHaveCount(0);
  // The dialog still has the keys.
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);

  // In the dark theme, with its syntax colors.
  await menu(page, "settings");
  await page.getByLabel("Theme").selectOption("dark");
  await page.getByRole("button", { name: "OK", exact: true }).click();
  await row.getByRole("button", { name: "View code", exact: true }).click();
  at = await wordPlace(code, "clock_in");
  await page.mouse.move(at.x, at.y);
  await expect(box.locator("pre span").first()).toHaveCSS("color", "rgb(198, 120, 221)");
  await page.mouse.move(5, 5);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);

  // Off in Settings: nothing.
  await menu(page, "settings");
  await page.getByLabel("Show info when hovering").uncheck();
  await page.getByRole("button", { name: "OK", exact: true }).click();
  await row.getByRole("button", { name: "View code", exact: true }).click();
  at = await wordPlace(code, "clock_out");
  await page.mouse.move(at.x, at.y);
  await page.waitForTimeout(800);
  await expect(box).toHaveCount(0);
});

test("Diagram on the Code Wizards page draws a module alone, off too, with example values", async ({ page }) => {
  type Fake = {
    wizardModes: boolean;
    wizardParameters: Record<string, string> | null;
    diagramShown: { key: string; module: string | null } | null;
    diagramClick: (key: string, file: string, line: number) => void;
    lastFiles: { name: string; text: string }[];
  };
  const fake = () => page.evaluate(() => {
    const { wizardParameters, diagramShown, lastFiles } = (window as unknown as { __fake: Fake }).__fake;
    return { wizardParameters, diagramShown, lastFiles };
  });
  await start(page);
  await page.evaluate(() => ((window as unknown as { __fake: Fake }).__fake.wizardModes = true));
  await chooseBoard(page, "iCEBreaker");
  await chooseBoard(page);
  const add = async (name: string, required: boolean) => {
    await menu(page, "wizard:pll");
    const dialog = page.getByRole("dialog", { name: "PLL Wizard" });
    await dialog.locator("input").first().fill(name);
    if (required) await dialog.locator("#wizard-output_mode").selectOption("required");
    await expect(dialog.getByLabel("Generated code")).toContainText(`module ${name} (`);
    await dialog.getByRole("button", { name: "Add to wizards.sv" }).click();
    await expect(dialog).toHaveCount(0);
  };
  await add("pll", false);
  await add("pll_b", true);
  const row = page.getByLabel("Code Wizards", { exact: true }).locator(".row").nth(1);
  await expect(row.locator(".name")).toHaveText("pll_b");
  await row.getByRole("switch").uncheck({ force: true });
  await expect(row.getByRole("switch")).not.toBeChecked();
  await row.getByRole("button", { name: "Diagram" }).click();
  await expect(status(page)).toContainText("Diagram ready");
  let f = await fake();
  expect(f.diagramShown!.module).toBe("pll_b");
  expect(f.wizardParameters).toEqual({ OUTPUT_MHZ: "48" });
  // Every file, as for other tasks (Rust leaves the other design files out
  // of the drawing), and of wizards.sv only this module, on its lines.
  expect(f.lastFiles.map((x) => x.name)).toContain("main.v");
  const text = f.lastFiles.find((x) => x.name === "wizards.sv")!.text;
  expect(text).toContain("module pll_b (");
  expect(text).not.toContain("module pll (");
  expect(text).not.toContain("`ifdef OPEN_LOGIX_WIZARD_OFF");
  const line = text.split("\n").findIndex((l) => l.startsWith("module pll_b (")) + 1;
  await page.evaluate(
    ([key, line]) => (window as unknown as { __fake: Fake }).__fake.diagramClick(key as string, "wizards.sv", line as number),
    [f.diagramShown!.key, line],
  );
  const code = page.getByRole("dialog", { name: "pll_b's code" });
  await expect(code.locator(".at-line")).toContainText("module pll_b (");
  await code.getByRole("button", { name: "Close", exact: true }).click();

  // One whose values are all set needs none, and the row's menu does the same.
  const first = page.getByLabel("Code Wizards", { exact: true }).locator(".row").first();
  await first.locator(".name").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Diagram" }).click();
  await expect.poll(async () => (await fake()).diagramShown!.module).toBe("pll");
  f = await fake();
  expect(f.wizardParameters).toEqual({});
});

test("Go to source on a Code Wizard's module marks it and opens its code at the line", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 420 });
  await start(page);
  await chooseBoard(page);
  const wizardsPage = page.getByLabel("Code Wizards", { exact: true });
  // Two modules: pll, then pll_b.
  for (const name of ["pll", "pll_b"]) {
    await menu(page, "wizard:pll");
    const dialog = page.getByRole("dialog", { name: "PLL Wizard" });
    await dialog.locator("input").first().fill(name);
    await expect(dialog.getByLabel("Generated code")).toContainText(`module ${name} (`);
    await dialog.getByRole("button", { name: "Add to wizards.sv" }).click();
    await expect(dialog).toHaveCount(0);
  }
  await menu(page, "show-diagram");
  type Fake = {
    diagramShown: { key: string } | null;
    diagramClick: (key: string, file: string, line: number) => void;
    lastFiles: { name: string; text: string }[];
  };
  await expect.poll(() => page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.diagramShown?.key)).toBeTruthy();
  const goTo = (text: string) =>
    page.evaluate((text) => {
      const f = (window as unknown as { __fake: Fake }).__fake;
      const lines = f.lastFiles.find((x) => x.name === "wizards.sv")!.text.split("\n");
      f.diagramClick(f.diagramShown!.key, "wizards.sv", lines.findIndex((l) => l.startsWith(text)) + 1);
    }, text);
  await tab(page, "main.v").click();
  await expect(wizardsPage).toBeHidden();

  await goTo("module pll_b (");
  const code = page.getByRole("dialog", { name: "pll_b's code" });
  const line = code.locator(".at-line");
  await expect(line).toHaveText(/^module pll_b \(\s*$/);
  await expect(code.locator("header")).toContainText("wizards.sv");
  await expect(code.getByLabel("Instantiation")).toContainText("pll_b");
  await expect(line).toBeInViewport({ ratio: 1 });
  await expect(wizardsPage.locator(".row.selected .name")).toHaveText("pll_b");
  // Another one, with this one still open, takes its place.
  await goTo("module pll (");
  await expect(page.getByRole("dialog", { name: "pll's code" }).locator(".at-line")).toHaveText(/^module pll \(\s*$/);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // It opens once: not when the tab is shown again. View code marks no line.
  await tab(page, "main.v").click();
  await tab(page, "wizards.sv").click();
  await expect(wizardsPage.locator(".row.selected .name")).toHaveText("pll");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await wizardsPage.locator(".row").first().getByRole("button", { name: "View code", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "pll's code" }).getByLabel("Module")).toContainText("module pll (");
  await expect(line).toHaveCount(0);
});

test("The Wizard dialog's title has the module name, and it warns of a rename and of a module it turns off", async ({ page }) => {
  await start(page);
  await chooseBoard(page);
  const wizardsPage = page.getByLabel("Code Wizards", { exact: true });
  const rows = wizardsPage.locator(".row");
  // Two modules: pll, then pll_b.
  await menu(page, "wizard:pll");
  let dialog = page.getByRole("dialog", { name: "PLL Wizard" });
  await expect(dialog.getByRole("heading", { level: 2 })).toHaveText("Clocks > PLL Wizard: pll");
  await expect(dialog.getByRole("status")).toHaveText("");
  await dialog.getByRole("button", { name: /^Add / }).click();
  await menu(page, "wizard:pll");
  dialog = page.getByRole("dialog", { name: "PLL Wizard" });
  // Adding a second pll would turn the first off: the dialog says so.
  await expect(dialog.getByRole("status")).toHaveText(
    "wizards.sv already has a module named pll, on: Add turns it off.",
  );
  // The title follows the name field.
  await dialog.getByLabel("Module name:", { exact: true }).fill("pll_b");
  await expect(dialog.getByRole("heading", { level: 2 })).toHaveText("Clocks > PLL Wizard: pll_b");
  await expect(dialog.getByRole("status")).toHaveText("");
  await dialog.getByRole("button", { name: /^Add / }).click();
  await expect(rows).toHaveCount(2);

  // Editing pll: the title says what it was once the name changes.
  await rows.nth(0).getByRole("button", { name: "Edit" }).click();
  dialog = page.getByRole("dialog", { name: "PLL Wizard" });
  await expect(dialog.getByRole("heading", { level: 2 })).toHaveText("Clocks > PLL Wizard: pll");
  await expect(dialog.getByRole("status")).toHaveText("");
  const name = dialog.getByLabel("Module name:", { exact: true });
  await name.fill("pll_c");
  await expect(dialog.getByRole("heading", { level: 2 })).toHaveText("Clocks > PLL Wizard: pll_c (was pll)");
  await expect(dialog.getByRole("status")).toHaveText(
    "Update renames pll to pll_c: code that uses pll needs the new name.",
  );
  // Renamed onto pll_b, which is on: Update would turn it off.
  await name.fill("pll_b");
  await expect(dialog.getByRole("heading", { level: 2 })).toHaveText("Clocks > PLL Wizard: pll_b (was pll)");
  await expect(dialog.getByRole("status")).toHaveText(
    "Update renames pll to pll_b: code that uses pll needs the new name. " +
      "wizards.sv already has a module named pll_b, on: Update turns it off.",
  );
  // Back to its own name: nothing to warn of.
  await name.fill("pll");
  await expect(dialog.getByRole("heading", { level: 2 })).toHaveText("Clocks > PLL Wizard: pll");
  await expect(dialog.getByRole("status")).toHaveText("");
});

test("Wizards page: Update available, Update and Update all", async ({ page }) => {
  type Fake = {
    wizardUpdates: number[][];
    wizardExtraLines: string[];
    confirms: { title: string }[];
    confirmAnswer: boolean;
  };
  const fake = () => page.evaluate(() => (window as unknown as { __fake: Fake }).__fake);
  const set = (f: Partial<Fake>) =>
    page.evaluate((f) => Object.assign((window as unknown as { __fake: Fake }).__fake, f), f);
  await start(page);
  await chooseBoard(page);
  const dialog = page.getByRole("dialog", { name: "PLL Wizard" });
  const wizardsPage = page.getByLabel("Code Wizards", { exact: true });
  const rows = wizardsPage.locator(".row");
  // Two modules made by an older Wizard (the fake's "old code" line), the
  // second also changed by hand, and one made by the Wizard as it is now.
  const add = async (mhz: string, extra: string[]) => {
    await set({ wizardExtraLines: extra });
    await menu(page, "wizard:pll");
    await dialog.getByLabel("Output:", { exact: true }).fill(mhz);
    await expect(dialog.getByLabel("Generated code")).toContainText(`12 MHz to ${mhz} MHz`);
    await dialog.getByRole("button", { name: "Add to wizards.sv" }).click();
    await expect(dialog).toHaveCount(0);
  };
  await add("36", ["// old code"]);
  await add("60", ["// old code", "// edited by hand"]);
  await add("48", []);
  await expect(wizardsPage).toContainText("3 modules, 1 on");
  await expect(rows.nth(0).locator(".pill")).toHaveText("Update available");
  await expect(rows.nth(1).locator(".pill")).toHaveText("Update available");
  for (const [n, status] of [
    "Update available, click Update to regenerate",
    "Update available, but it replaces your changes by hand",
    "Up to date, no need to regenerate",
  ].entries()) {
    await rows.nth(n).getByRole("button", { name: "Show details" }).click();
    await expect(rows.nth(n).locator("dd.status")).toHaveText(status);
    await rows.nth(n).getByRole("button", { name: "Hide details" }).click();
  }
  await expect(rows.nth(2).locator(".pill")).toHaveText("OK");
  await expect(rows.nth(2).getByRole("button", { name: "Update", exact: true })).toHaveCount(0);
  await expect(wizardsPage.getByRole("button", { name: "Update all (2)" })).toBeVisible();

  // Update: that module alone, made again.
  await rows.nth(0).getByRole("button", { name: "Update", exact: true }).click();
  await expect(page.locator(".status-text")).toHaveText("Updated pll with its Wizard's current code.");
  await expect(rows.nth(0)).toHaveClass(/selected/);
  expect((await fake()).wizardUpdates.filter((u) => u.length)).toEqual([[0]]);
  await expect(rows.nth(0).locator(".pill")).toHaveText("OK");

  // Update all asks first, since the other was changed by hand; No changes nothing.
  await set({ confirmAnswer: false });
  await wizardsPage.getByRole("button", { name: "Update all (1)" }).click();
  await expect.poll(async () => (await fake()).confirms.at(-1)?.title).toBe("Replace changes made by hand?");
  await expect(rows.nth(1).locator(".pill")).toHaveText("Update available");
  await set({ confirmAnswer: true });
  await wizardsPage.getByRole("button", { name: "Update all (1)" }).click();
  await expect(rows.nth(1).locator(".pill")).toHaveText("OK");
  await expect(wizardsPage.getByRole("button", { name: /^Update/ })).toHaveCount(0);
});

test("a menu opening or its command closes an open list, and so does leaving the window", async ({ page }) => {
  await start(page);
  const list = page.getByRole("listbox", { name: "Boards" });
  const search = page.getByPlaceholder("Search boards", { exact: true });
  // Select All is for the list's search field: the list stays.
  await boardButton(page).click();
  await search.fill("ice");
  await menu(page, "select-all");
  await expect(list).toBeVisible();
  // Opening a menu closes it, before anything is chosen.
  await page.evaluate(() =>
    (window as unknown as { __fake: { menuOpened: () => void } }).__fake.menuOpened(),
  );
  await expect(list).toHaveCount(0);
  await boardButton(page).click();
  await expect(list).toBeVisible();
  // File > Examples: the list no longer covers the dialog.
  await menu(page, "examples");
  await expect(page.getByPlaceholder("Search boards and examples")).toBeVisible();
  await expect(list).toHaveCount(0);
  await page.keyboard.press("Escape");
  // The variant panel too.
  await page.locator(".variant .summary").click();
  const panel = page.locator(".variant").getByRole("dialog");
  await expect(panel).toBeVisible();
  await menu(page, "save");
  await expect(panel).toHaveCount(0);
  // A click in another window.
  await boardButton(page).click();
  await expect(list).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await expect(list).toHaveCount(0);
});

test("a menu command that opens something closes the dialog that's open, but not one being filled in", async ({
  page,
}) => {
  await start(page);
  const dialog = page.getByRole("dialog");
  const examples = page.getByPlaceholder("Search boards and examples");
  // Each dialog gives way to the next.
  await menu(page, "devices");
  await expect(dialog).toHaveCount(1);
  await expect(dialog).toContainText("Connected Devices");
  // A command that opens nothing leaves it.
  await menu(page, "save");
  await expect(dialog).toContainText("Connected Devices");
  for (const id of ["board-explorer", "system-info", "devices", "examples"]) {
    await menu(page, id);
    await expect(dialog).toHaveCount(1);
  }
  await expect(examples).toBeVisible();
  // Another project closes it.
  await menu(page, "new");
  await expect(dialog).toHaveCount(0);
  await expect(output(page)).toContainText("New project.");
  // Settings stays, and nothing opens over it.
  await menu(page, "settings");
  await expect(dialog).toHaveCount(1);
  await menu(page, "examples");
  await menu(page, "devices");
  await expect(dialog).toHaveCount(1);
  await expect(examples).toHaveCount(0);
  await expect(dialog).toContainText("Settings");
});

test("disable_xilinx_compression in logix-ide.toml: a note, and Project Settings keeps it", async ({ page }) => {
  type Build = { disableXilinxCompression: boolean; verbosePnr: boolean };
  type Fake = { taskSettings: Build; diskChange: (files: unknown[], settings: unknown) => void };
  const taskSettings = () =>
    page.evaluate(() => (window as unknown as { __fake: Fake }).__fake.taskSettings);
  // Someone writes the project file by hand.
  const writeToml = (board: string, on: boolean) =>
    page.evaluate(
      ([board, on]) =>
        (window as unknown as { __fake: Fake }).__fake.diskChange([], {
          board,
          variant: {},
          serialBaud: null,
          build: { checkClocks: false, clocks: {}, dsp: null, warningsAsErrors: false, verboseSynthesis: false, verbosePnr: false, disableXilinxCompression: on, indentation: null, lineLength: null, macros: [], problem: null },
        }),
      [board, on] as const,
    );
  const verify = async () => {
    await page.getByTitle(/^Verify/).click();
    await expect(output(page)).toContainText("Build succeeded");
  };
  await start(page);
  await menu(page, "save-as");
  await expect(status(page)).toContainText("Saved");
  await writeToml("arty-a7-35t", true);
  await expect(boardButton(page)).toContainText("Arty A7-35T");

  // Project Settings doesn't show it, and keeps it when others change.
  const dialog = page.getByRole("dialog", { name: "Project Settings" });
  await menu(page, "project-settings");
  await dialog.getByLabel("Verbose place and route").check();
  await expect(dialog).not.toContainText(/compress/i);
  await dialog.getByRole("button", { name: "OK" }).click();

  // The note comes last, just before the result.
  const end = /Compression is disabled in logix-ide\.toml[^\n]*issues\s*(Build|Upload) succeeded[^\n]*\s*Ready\.\s*$/;
  await verify();
  expect(await taskSettings()).toMatchObject({ disableXilinxCompression: true, verbosePnr: true });
  await expect(output(page)).toContainText(end);
  await page.getByTitle(/^Upload/).first().click();
  await expect(output(page)).toContainText("Upload succeeded");
  await expect(output(page)).toContainText(end);

  // Nothing to say about a board whose files aren't compressed, or without the flag.
  for (const [board, name, on] of [["icesugar-1-5", "iCESugar v1.5", true], ["arty-a7-35t", "Arty A7-35T", false]] as const) {
    await writeToml(board, on);
    await expect(boardButton(page)).toContainText(name);
    await verify();
    await expect(output(page)).not.toContainText("Compression is disabled");
  }
});

test("Project Settings: clock check, targets, DSP blocks and macros", async ({ page }) => {
  type Fake = {
    taskSettings: unknown;
    formatSettings: unknown;
    saved: { build: { checkClocks: boolean } } | null;
  };
  const fake = () => page.evaluate(() => (window as unknown as { __fake: Fake }).__fake);
  await start(page);
  await chooseBoard(page);
  const dialog = page.getByRole("dialog", { name: "Project Settings" });
  const row = dialog.getByRole("table", { name: "Clocks" }).locator("tbody tr");
  const ok = dialog.getByRole("button", { name: "OK" });

  // Off at first, with no clocks until a build finds them.
  await menu(page, "project-settings");
  await expect(dialog.getByLabel("Check clock speeds")).not.toBeChecked();
  await expect(dialog).toContainText("Build the project to see its clocks.");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);

  // After a build, the output's link leads to the report, and that to the
  // settings, where every clock is, though the check is off.
  await page.getByTitle(/^Verify/).click();
  await expect(output(page)).toContainText("Only the main resources are shown here. Full report: Board Utilization");
  await output(page).getByRole("link", { name: "Board Utilization" }).click();
  const report = page.getByRole("dialog", { name: "Board Utilization" });
  await report.getByRole("button", { name: "Set clock targets" }).click();
  await expect(report).toHaveCount(0);
  const speed = dialog.getByLabel("Target speed of clk in MHz");
  await expect(speed).toHaveValue("12");
  await expect(dialog.getByLabel("Margin of clk")).toHaveValue("20");
  await expect(row).toContainText("14.4 MHz");
  await expect(row).toContainText("79.7 MHz");

  // A target it can't reach; a speed that isn't one is refused.
  await dialog.getByLabel("Check clock speeds").check();
  await speed.fill("fast");
  await ok.click();
  await expect(dialog.getByRole("alert")).toContainText("must be a number above 0");
  await speed.fill("70");
  await expect(row).toContainText("84.0 MHz");
  // Red says it's too slow, with the check off too.
  const tooSlow = row.locator("td.bad", { hasText: "79.7 MHz" });
  await expect(tooSlow).toHaveCount(1);
  // Empty goes back to the board's own speed.
  await speed.fill("");
  await expect(row).toContainText("14.4 MHz");
  await expect(tooSlow).toHaveCount(0);
  await speed.fill("70");
  await dialog.getByLabel("Check clock speeds").uncheck();
  await expect(tooSlow).toHaveCount(1);
  await dialog.getByLabel("Check clock speeds").check();
  // A click outside keeps the window and its changes.
  await page.mouse.click(5, 300);
  await expect(speed).toHaveValue("70");
  await dialog.getByLabel("Use DSP blocks for multiplication").check();
  await dialog.getByLabel("Treat warnings as errors").check();
  await dialog.getByLabel("Verbose synthesis").check();
  await dialog.getByLabel("Indentation").selectOption("4");
  await dialog.getByLabel("Line length").selectOption("120");
  // Enter goes from a macro's name to its value, then to the next macro, and
  // never closes the window.
  await dialog.getByRole("button", { name: "+ Add a macro" }).click();
  const names = dialog.getByLabel("Macro name");
  await expect(names).toBeFocused();
  await page.keyboard.type("WIDTH");
  await page.keyboard.press("Enter");
  await expect(dialog.getByLabel("Macro value")).toBeFocused();
  await page.keyboard.type("8");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect(names).toHaveCount(2);
  await expect(names.nth(1)).toBeFocused();
  await page.keyboard.type("depth");
  await page.keyboard.press("Enter");
  await expect(dialog.getByLabel("Macro value").nth(1)).toBeFocused();
  await page.keyboard.press("Enter");
  // Sorted by name, letter case aside, then moved by hand.
  await dialog.getByRole("button", { name: "Sort by name" }).click();
  await expect(names.nth(0)).toHaveValue("depth");
  const handle = dialog.getByRole("button", { name: "Move macro WIDTH", exact: true });
  const dragWidthTo = async (i: number) => {
    await handle.hover();
    await page.mouse.down();
    const to = (await dialog.locator(".macro").nth(i).boundingBox())!;
    await page.mouse.move(to.x + 5, to.y + to.height / 2, { steps: 4 });
  };
  await dragWidthTo(0);
  await page.mouse.up();
  await expect(names.nth(0)).toHaveValue("WIDTH");
  await expect(names.nth(1)).toHaveValue("depth");
  // Escape while dragging undoes only the drag.
  await dragWidthTo(1);
  await expect(names.nth(1)).toHaveValue("WIDTH");
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(names.nth(0)).toHaveValue("WIDTH");
  // The arrow keys move it too.
  await handle.focus();
  await page.keyboard.press("ArrowDown");
  await expect(names.nth(1)).toHaveValue("WIDTH");
  await expect(handle).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(names.nth(0)).toHaveValue("WIDTH");
  await dialog.getByRole("button", { name: "Remove macro depth" }).click();
  await ok.click();
  await expect(dialog).toHaveCount(0);

  // The build fails, with its report and links to both windows.
  await page.getByTitle(/^Verify/).click();
  await expect(output(page)).toContainText(
    "Clock clk: max 79.7 MHz, target 70 MHz + 20% = 84 MHz. Too slow.",
  );
  await expect(output(page)).toContainText("1 clock didn't pass the clock check.");
  expect((await fake()).taskSettings).toEqual({
    checkClocks: true,
    clocks: { clk: { mhz: 70, margin: null } },
    dsp: true,
    warningsAsErrors: true,
    verboseSynthesis: true,
    verbosePnr: false,
    disableXilinxCompression: false,
    indentation: 4,
    lineLength: 120,
    macros: [{ name: "WIDTH", value: "8" }],
    problem: null,
  });
  // The vertical line moves to the line length: after 120 characters.
  const ruler = await page.locator(".cm-content").evaluate((el) => {
    const probe = document.createElement("span");
    probe.textContent = "0".repeat(120);
    probe.style.position = "absolute";
    el.parentElement!.append(probe);
    const width = probe.getBoundingClientRect().width;
    probe.remove();
    return { x: parseFloat(getComputedStyle(el).backgroundPositionX.replace(/^calc\(/, "")), width };
  });
  expect(Math.abs(ruler.x - ruler.width - 6)).toBeLessThan(2);
  // Auto Format gets the style, and Tab in the editor indents the same.
  await page.locator(".cm-line").nth(1).click();
  const line = page.locator(".cm-activeLine");
  const before = (await line.textContent()) ?? "";
  await page.keyboard.press("Tab");
  await expect(line).toHaveText(`    ${before}`, { useInnerText: false });
  await page.keyboard.press("Shift+Tab");
  await menu(page, "auto-format");
  await expect(status(page)).toContainText("Auto Format");
  expect((await fake()).formatSettings).toMatchObject({ indentation: 4, lineLength: 120 });
  await menu(page, "build-report");
  await expect(report).toContainText("Clock check: on, 1 of 1 clocks failed");
  await expect(report.getByRole("table", { name: "Clocks" })).toContainText("Too slow");
  await page.keyboard.press("Escape");

  // A smaller margin is enough.
  await output(page).getByRole("link", { name: "Project Settings" }).last().click();
  await expect(tooSlow).toHaveCount(1);
  await dialog.getByLabel("Margin of clk").selectOption("10");
  await expect(tooSlow).toHaveCount(0);
  await ok.click();
  await page.getByTitle(/^Verify/).click();
  await expect(output(page)).toContainText("target 70 MHz + 10% = 77 MHz. OK.");
  await expect(status(page)).toContainText("Build succeeded");
  await menu(page, "build-report");
  await expect(report).toContainText("Clock check: on, all clocks passed");
  await page.keyboard.press("Escape");

  // Cancel changes nothing.
  await menu(page, "project-settings");
  await dialog.getByLabel("Check clock speeds").uncheck();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await menu(page, "project-settings");
  await expect(dialog.getByLabel("Check clock speeds")).toBeChecked();
  await expect(dialog.getByLabel("Macro name")).toHaveValue("WIDTH");
  await page.keyboard.press("Escape");

  // Without a build's clocks none is shown, and OK keeps the targets.
  await pickBoard(page, "iCEBreaker");
  await page.getByRole("dialog").getByRole("button", { name: /^Change the board of/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: /^Change (the )?Board/ }).click();
  await menu(page, "project-settings");
  await expect(dialog).toContainText("Build the project to see its clocks.");
  await expect(dialog.getByRole("table", { name: "Clocks" })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Remove clk" })).toHaveCount(0);
  await ok.click();
  await page.getByTitle(/^Verify/).click();
  await expect(status(page)).toContainText("Build succeeded");
  expect((await fake()).taskSettings).toMatchObject({ clocks: { clk: { mhz: 70, margin: 10 } } });
});

// ---- The pin file's form (PinForm.svelte) ----

const formOf = (page: Page) => page.getByRole("region", { name: "Pin form" });
const pinSummary = (page: Page) => page.locator(".pin-bar").getByRole("status");
const pinOf = (page: Page, port: string) => page.getByRole("button", { name: `Pin of ${port}`, exact: true });
type PinFake = {
  pinEdits: unknown[];
  portsError: string | null;
  pinFile: unknown;
  formPins: { settings: unknown; pins: unknown[] };
};
const pinFake = <T>(page: Page, f: (fake: PinFake) => T) =>
  page.evaluate(`(${f.toString()})(window.__fake)`) as Promise<T>;

test("the pin file opens as a form, whose edits are edits of its text", async ({ page }) => {
  await start(page);
  await tab(page, "pinout.pcf").click();
  const form = formOf(page);
  await expect(form.locator("[data-row]")).toHaveCount(4);
  await expect(pinSummary(page)).toHaveText("Every signal has a pin.");
  await expect(page.locator(".pin-bar .about")).toContainText(/^iCESugar v1\.5 · /);
  // The columns fit their longest text: no name or pin is cut.
  expect(
    await form.locator(".name, .pick span").evaluateAll((all) => all.filter((e) => e.scrollWidth > e.clientWidth).length),
  ).toBe(0);
  await expect(pinOf(page, "clk")).toContainText("35");
  await expect(form.locator('[data-row="rgb_led[2]"]')).toContainText("output");

  // The pin list: a search, and Enter for the first one found.
  await pinOf(page, "rgb_led[0]").click();
  const list = page.getByRole("dialog", { name: "Choose a pin for rgb_led[0]" });
  await expect(list.locator(".entry", { hasText: "used by clk" })).toHaveCount(1);
  await page.keyboard.type("pmod2");
  await expect(list.locator("h4")).toHaveText(["PMOD 2"]);
  await page.keyboard.press("Enter");
  await expect(list).toHaveCount(0);
  await expect(pinOf(page, "rgb_led[0]")).toContainText("PMOD 2, pin 1");
  await expect(pinOf(page, "rgb_led[0]")).toBeFocused();
  await expect(status(page)).toHaveText("rgb_led[0] is now on PMOD 2, pin 1 (pin 46).");
  await expect(tab(page, "pinout.pcf").locator(".dot")).toBeVisible();

  // A pin in use: both rows say so. Undo takes the last edit back.
  await pinOf(page, "rgb_led[1]").click();
  await page.keyboard.type("35");
  await page.keyboard.press("Enter");
  await expect(pinSummary(page)).toHaveText("2 signals have a problem.");
  await expect(form.locator('[data-row="clk"]')).toContainText("rgb_led[1] is on this pin too.");
  await page.keyboard.press("ControlOrMeta+Z");
  await expect(pinSummary(page)).toHaveText("Every signal has a pin.");
  await expect(pinOf(page, "rgb_led[0]")).toContainText("PMOD 2, pin 1");

  // No pin, then the folded bus.
  await pinOf(page, "rgb_led[2]").click();
  await page.getByRole("button", { name: "No pin", exact: true }).click();
  await expect(pinOf(page, "rgb_led[2]")).toContainText("Choose a pin…");
  await form.getByRole("button", { name: "rgb_led, 3 bits" }).click();
  await expect(form.locator("[data-row]")).toHaveCount(1);
  await expect(form).toContainText("Several places, 2 pins");
  await expect(form).toContainText("1 bit has no pin.");

  // Attributes: none set is an empty cell, with Add… while its row is
  // pointed at. An output of this FPGA has none to set.
  const add = page.getByRole("button", { name: "Attributes of clk" }).locator("em");
  await page.mouse.move(0, 0);
  await expect(add).toHaveCSS("opacity", "0");
  await form.locator('[data-row="clk"]').hover();
  await expect(add).toHaveCSS("opacity", "1");
  await expect(add).toHaveText("Add…");
  await expect(page.getByRole("button", { name: "Attributes of rgb_led[0]" })).toHaveCount(0);
  await page.getByRole("button", { name: "Attributes of clk" }).click();
  await page.getByLabel("Pull resistor").selectOption({ label: "Pull-up" });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Attributes of clk" })).toHaveText("pull-up");

  // The text has it all, with its comments.
  await page.getByRole("button", { name: "Text", exact: true }).click();
  await expect(form).toHaveCount(0);
  await expect(page.locator(".cm-line", { hasText: "set_io" })).toHaveText([
    "set_io -pullup yes clk 35",
    "set_io rgb_led[0] 46",
    "set_io rgb_led[1] 39",
  ]);
  await expect(page.locator(".cm-line").first()).toHaveText("# Pins of iCESugar v1.5 used by main.v.");
  // The view stays for the next time.
  await page.reload();
  await start(page);
  await tab(page, "pinout.pcf").click();
  await expect(page.getByRole("button", { name: "Text", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(form).toHaveCount(0);
});

test("the pin form follows the design, and lists the additional settings", async ({ page }) => {
  await start(page);
  await pinsAsText(page);
  await page.locator(".cm-content").click();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.insertText("set_io clk 35\nset_io old 10\nset_frequency clk 12\n");
  await page.getByRole("button", { name: "Form", exact: true }).click();
  const form = formOf(page);
  await expect(pinSummary(page)).toHaveText("3 signals have no pin.");
  await expect(form).toContainText("In the file, but not a port of main");
  await form.getByRole("button", { name: "Remove from the file" }).click();
  await expect(form).not.toContainText("not a port of main");

  // A new port shows up; with an error in the design, the last ports stay.
  await tab(page, "main.v").click();
  await page.locator(".cm-content").click();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.insertText("module main(\n  input clk,\n  output led\n);\nendmodule\n");
  await tab(page, "pinout.pcf").click();
  await expect(form.locator("[data-row]")).toHaveCount(2);
  await expect(pinOf(page, "led")).toBeVisible();
  await pinFake(page, (f) => void (f.portsError = "main.v:3: syntax error"));
  await tab(page, "main.v").click();
  await typeAtStart(page, "oops\n");
  await tab(page, "pinout.pcf").click();
  await expect(form.getByRole("alert")).toContainText("the form shows its last ports");
  await expect(form.locator("[data-row]")).toHaveCount(2);

  // A line the form doesn't edit: a click shows it in the text.
  await expect(form.getByRole("heading", { name: "Additional settings" })).toHaveAttribute("title", /visible to the build/);
  await form.getByRole("button", { name: /set_frequency/ }).click();
  await expect(form).toHaveCount(0);
  await expect(page.locator(".cm-activeLine")).toHaveText("set_frequency clk 12");
});

test("Rename on a port in the pin form renames it in every file", async ({ page }) => {
  await start(page);
  await tab(page, "pinout.pcf").click();
  const form = formOf(page);
  const field = page.getByLabel("New name");
  const statusText = page.locator(".status-text");
  await expect(pinSummary(page)).toHaveText("Every signal has a pin.");

  // With no row clicked yet, the box says what to do.
  await menu(page, "rename");
  await expect(page.getByRole("dialog", { name: "Rename" })).toHaveText(
    "Click the port you want to rename, then choose Rename again.",
  );
  await page.keyboard.press("Escape");

  // The right-click menu, on one signal of a bus: the bus is renamed. The
  // box is at the name.
  const name = form.locator('[data-name="rgb_led[1]"]');
  await name.click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: "Rename rgb_led…" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menuitem")).toHaveCount(0);
  await name.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Rename rgb_led…" }).click();
  const box = page.getByRole("dialog", { name: "Rename rgb_led" });
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("rgb_led");
  const [at, shown] = [(await name.boundingBox())!, (await box.boundingBox())!];
  expect(Math.abs(shown.x - at.x)).toBeLessThan(4);
  expect(shown.y).toBeGreaterThan(at.y + at.height);
  await field.fill("clk");
  await expect(box.getByRole("alert")).toHaveText("The module main already uses the name clk.");
  await field.fill("lamp");
  await page.keyboard.press("Enter");
  await expect(statusText).toContainText("Renamed rgb_led to lamp: ");
  await expect(box).toHaveCount(0);
  await expect(pinOf(page, "lamp[1]")).toContainText("39");
  await expect(form.locator("[data-row]")).toHaveCount(4);
  await expect(pinSummary(page)).toHaveText("Every signal has a pin.");
  await tab(page, "main.v").click();
  await expect(page.locator(".cm-content")).toContainText("lamp");
  await expect(page.locator(".cm-content")).not.toContainText("rgb_led");

  // Undo from the form takes it back in every file.
  await tab(page, "pinout.pcf").click();
  await page.keyboard.press("ControlOrMeta+Z");
  await expect(statusText).toHaveText("Undid the rename of rgb_led to lamp.");
  await expect(pinOf(page, "rgb_led[1]")).toContainText("39");

  // F2 is for the row clicked last. A port with no pin isn't in the pin
  // file; its rename is undone from the form too.
  await pinOf(page, "clk").click();
  await page.getByRole("button", { name: "No pin", exact: true }).click();
  await expect(pinOf(page, "clk")).toContainText("Choose a pin…");
  await menu(page, "rename");
  await field.fill("osc");
  await page.keyboard.press("Enter");
  await expect(pinOf(page, "osc")).toContainText("Choose a pin…");
  await page.keyboard.press("ControlOrMeta+Z");
  await expect(statusText).toHaveText("Undid the rename of clk to osc.");
  await expect(pinOf(page, "clk")).toContainText("Choose a pin…");
});

test("Project Settings lists a renamed clock by its new name", async ({ page }) => {
  await start(page);
  const dialog = page.getByRole("dialog", { name: "Project Settings" });
  const row = dialog.getByRole("table", { name: "Clocks" }).locator("tbody tr");
  await page.getByTitle(/^Verify/).click();
  await expect(output(page)).toContainText("Only the main resources are shown here. Full report: Board Utilization");
  await menu(page, "project-settings");
  await dialog.getByLabel("Target speed of clk in MHz").fill("70");
  await dialog.getByRole("button", { name: "OK" }).click();

  // Its target and the last build's speeds stay with it, with no new build.
  await tab(page, "pinout.pcf").click();
  await formOf(page).locator('[data-name="clk"]').click({ button: "right" });
  await page.getByRole("menuitem", { name: "Rename clk…" }).click();
  await page.getByLabel("New name").fill("osc");
  await page.keyboard.press("Enter");
  await expect(pinOf(page, "osc")).toBeVisible();
  await menu(page, "project-settings");
  await expect(row).toHaveCount(1);
  await expect(dialog.getByLabel("Target speed of osc in MHz")).toHaveValue("70");
  await expect(row).toContainText("79.7 MHz");
  await page.keyboard.press("Escape");

  // And back with Undo.
  await page.keyboard.press("ControlOrMeta+Z");
  await expect(pinOf(page, "clk")).toBeVisible();
  await menu(page, "project-settings");
  await expect(row).toHaveCount(1);
  await expect(dialog.getByLabel("Target speed of clk in MHz")).toHaveValue("70");
});

test("the pin form's attributes follow the board's pin file", async ({ page }) => {
  await start(page);
  await pinFake(page, (f) => {
    f.formPins.settings = {
      settings: ["io_standard", "pull", "drive_ma", "clock_mhz", "bank_voltage"],
      io_standards: [
        { value: "LVCMOS33", text: "3.3 V", plain: true, drive_ma: [4, 8] },
        { value: "LVCMOS18", text: "1.8 V", plain: true, drive_ma: [4] },
        { value: "LVDS", text: "LVDS", plain: false, drive_ma: [] },
        { value: "LVDS25E", text: "LVDS25E", plain: false, only: "output", drive_ma: [] },
      ],
      pulls: [{ value: "none", text: "None" }, { value: "up", text: "Pull-up" }],
      default_pull: "pull-up",
      default_drive_ma: 8,
      global_clocks: [],
      bank_voltages: [{ value: "3.3", text: "3.3 V" }],
      options: [
        { name: "hysteresis", text: "Hysteresis", about: "Keeps a noisy input steady.", default: "off", values: [{ value: "off", text: "Off" }, { value: "on", text: "On" }] },
        { name: "open_drain", text: "Open drain", about: "Only pulls low.", values: [{ value: "on", text: "On" }] },
      ],
      file_options: [
        { name: "transfr", text: "Hold the pins", about: "While reloading.", default: "off", values: [{ value: "off", text: "Off" }, { value: "on", text: "On" }] },
      ],
    };
    f.formPins.pins = [{ pin: "35", places: ["Clock, 12 MHz"], io_standard: "LVCMOS33" }];
    f.pinFile = {
      text: "",
      changed: false,
      entries: [
        {
          port: "clk", in_design: true, line: 1, pin: "35", io_standard: "LVCMOS18", clock_mhz: 12,
          settings_text: "1.8 V, 12 MHz clock", unread: ["IN_TERM=NONE"],
          offers: ["io_standard", "pull", "drive_ma", "clock_mhz", "bank_voltage", "hysteresis"],
          problems: [{ level: "warning", text: "The board runs this pin at 3.3 V." }],
        },
      ],
      missing: [],
      other_lines: [],
    };
  });
  await tab(page, "pinout.pcf").click();
  const attributes = page.getByRole("button", { name: "Attributes of clk" });
  await expect(attributes).toHaveText("1.8 V, 12 MHz clock +1 more in the text");
  await attributes.click();
  const box = page.getByRole("dialog", { name: "Attributes of clk" });
  await expect(box).toContainText("The board runs this pin at 3.3 V.");
  await expect(box).toContainText("kept as written: IN_TERM=NONE");
  await expect(box.getByLabel("Voltage").locator("option")).toHaveText(["3.3 V (as on the board)", "1.8 V", "LVDS"]);
  await expect(box.getByLabel("Voltage").locator("optgroup option")).toHaveText(["LVDS"]);
  await expect(box.getByLabel("Drive strength").locator("option")).toHaveText(["Not set (8 mA)", "4 mA"]);
  await box.getByLabel("Voltage").selectOption({ label: "3.3 V (as on the board)" });
  await box.getByLabel("Drive strength").selectOption({ label: "4 mA" });
  const clock = box.getByLabel("Clock speed in MHz");
  await clock.fill("fast");
  await clock.press("Tab");
  await expect(box).toContainText("Give a speed in MHz");
  await clock.fill("25.5");
  await clock.press("Tab");
  await expect(box).not.toContainText("Give a speed in MHz");
  await box.getByText("More settings").click();
  await box.getByLabel("Group supply").selectOption({ label: "3.3 V (as on the board)" });
  await expect(box.getByLabel("Hysteresis").locator("option")).toHaveText(["Not set (off)", "Off", "On"]);
  await box.getByLabel("Hysteresis").selectOption({ label: "On" });
  // Only what the engine offers for the port.
  await expect(box.getByLabel("Open drain")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByText("FPGA startup").click();
  await page.getByLabel("Hold the pins").selectOption({ label: "On" });
  await expect
    .poll(() => pinFake(page, (f) => f.pinEdits))
    .toEqual([
      { op: "set_io_standard", port: "clk", value: "LVCMOS33" },
      { op: "set_drive", port: "clk", ma: 4 },
      { op: "set_clock", port: "clk", mhz: 25.5 },
      { op: "set_bank_voltage", port: "clk", value: "3.3" },
      { op: "set_option", port: "clk", name: "hysteresis", value: "on" },
      { op: "set_file_option", name: "transfr", value: "on" },
    ]);
});

test("each screen's help button opens its own section of the docs", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 700 });
  await start(page);
  const opened = () =>
    page.evaluate(() => (window as unknown as { __fake: { helpOpened: string[] } }).__fake.helpOpened.splice(0));
  const help = (within: Locator) => within.getByRole("button", { name: "Help", exact: true }).click();

  await help(page.locator(".toolbar"));
  expect(await opened()).toEqual(["main-window"]);
  await tab(page, "pinout.pcf").click();
  await help(page.locator(".pin-bar"));
  expect(await opened()).toEqual(["constraint-file"]);
  await menu(page, "serial-monitor");
  await help(page.locator(".monitor"));
  expect(await opened()).toEqual(["serial-monitor"]);
  for (const [item, name] of [
    ["board-explorer", "Board Explorer"],
    ["project-settings", "Project Settings"],
    ["examples", "Examples"],
    ["devices", "Connected Devices"],
    ["settings", "Settings"],
    ["system-info", "System Info"],
  ]) {
    await menu(page, item);
    const dialog = page.getByRole("dialog", { name, exact: true });
    await expect(dialog.getByRole("button", { name: "Help", exact: true })).toHaveAttribute("title", /^Help about /);
    await help(dialog);
    expect(await opened()).toEqual([item]);
    // It stays open, to follow the docs with it.
    await expect(dialog).toBeVisible();
    // The title bar's ? and x are on one line.
    const middle = (l: Locator) =>
      l.evaluate((e) => (e.getBoundingClientRect().top + e.getBoundingClientRect().bottom) / 2);
    const x = await middle(dialog.locator("header button.close svg"));
    expect(Math.abs(x - (await middle(dialog.locator("header .help"))))).toBeLessThanOrEqual(0.5);
    await dialog.getByRole("button", { name: /^(Close|Cancel)$/ }).last().click();
    await expect(dialog).toBeHidden();
  }
  await page.getByTitle(/^Debug:/).click();
  await help(page.getByRole("dialog", { name: "Choose the Nets to Debug" }));
  expect(await opened()).toEqual(["debug-nets"]);
});

test("the toolbar with its help button fits the smallest window", async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 500 });
  await start(page);
  const button = page.locator(".toolbar").getByRole("button", { name: "Help", exact: true });
  const box = (await button.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(700);
  // Its round buttons stay round, and the board's name has room.
  const verify = (await page.getByTitle(/^Verify/).boundingBox())!;
  expect(verify.width).toBe(verify.height);
  expect((await boardButton(page).boundingBox())!.width).toBeGreaterThan(110);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(700);
});

test("the Serial Monitor's Plot view draws the numbers the board sends", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 700 });
  await start(page);
  await menu(page, "serial-monitor");
  const monitor = page.locator(".monitor");
  await expect(monitor.getByRole("log")).toContainText("Opened");
  const receive = (text: string, events: string[] = []) =>
    page.evaluate(
      ([t, e]) =>
        (window as unknown as { __fake: { serialReceive: (t: string, e: string[]) => void } }).__fake.serialReceive(
          t as string,
          e as string[],
        ),
      [text, events],
    );
  const view = (name: string) => monitor.getByRole("button", { name, exact: true });
  const legend = monitor.locator(".legend .name");

  // What arrived in Text is there too; the first line may be cut off.
  await receive("get:999 value:1\r\nHello\r\ntarget:200 value:50\r\ntarget:200 val");
  await view("Plot").click();
  await expect(legend).toHaveText(["target 200", "value 50"]);
  await receive("ue:125\r\n");
  await expect(legend).toHaveText(["target 200", "value 125"]);
  const plot = monitor.locator(".plot");
  await expect(plot.locator("path")).toHaveCount(2);
  await expect(plot).toHaveAttribute("aria-label", "Plot of target, value");
  // Only its own controls; nothing is sent from it.
  for (const label of ["Local echo", "Timestamps", "Line buffer"]) await expect(monitor.getByText(label)).toBeHidden();
  await expect(monitor.locator(".send")).toHaveCount(0);

  // Pointing at the plot shows that line's values.
  const box = (await plot.boundingBox())!;
  const step = (box.width - 46 - 14) / 299;
  await page.mouse.move(box.x + box.width - 14 - step, box.y + 80);
  await expect(legend).toHaveText(["target 200", "value 50"]);
  await expect(plot).toContainText("1 point ago");
  await page.mouse.move(box.x + 100, box.y - 60);
  await expect(legend).toHaveText(["target 200", "value 125"]);

  // Paused, it stays as it is, and what arrives meanwhile is kept.
  await view("Pause").click();
  await receive("target:50 value:110\r\n");
  await page.waitForTimeout(100);
  await expect(legend).toHaveText(["target 200", "value 125"]);
  await expect(plot).toContainText("paused");
  await view("Continue").click();
  await expect(legend).toHaveText(["target 50", "value 110"]);

  // The port closed and opened again: the next line may be cut off.
  await receive("", ["The port is back."]);
  await receive("5\r\ntarget:51 value:52\r\n");
  await expect(legend).toHaveText(["target 51", "value 52"]);

  // Text has it all; Clear empties both.
  await view("Text").click();
  await expect(monitor.getByRole("log")).toContainText("target:50 value:110");
  await view("Plot").click();
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(plot).toContainText("No numbers yet.");

  // Plain numbers, more than it shows, at once.
  await monitor.getByLabel("Points to show").selectOption("100");
  await receive(Array.from({ length: 2000 }, (_, i) => `${i}, ${-i}\r\n`).join(""));
  await expect(legend).toHaveText(["1 1999", "2 -1999"]);
  const points = await plot.locator("path").first().getAttribute("d");
  expect(points!.match(/[ML]/g)).toHaveLength(100);
});
