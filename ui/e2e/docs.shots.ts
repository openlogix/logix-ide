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
  // Open the iCESugar v1.5 blinky from the start screen's Examples….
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
  await startWithBoard(page);
  await page.locator(".board-button").click();
  await expect(page.getByRole("listbox")).toBeVisible();
  await shot(page, "boards");
});

test("main window after Verify", async ({ page }) => {
  await startWithBoard(page);
  await verify(page, /^Build succeeded/);
  await shot(page, "main");
});

test("the window, numbered", async ({ page }) => {
  // The main window with a number on each part, for the numbered list in
  // docs/using-logix.md (The window): keep both in the same order. The numbers
  // are placed from the real elements, so they follow UI changes. The
  // toolbar's are above it, the others on their parts.
  await startWithBoard(page);
  await verify(page, /^Build succeeded/);
  await page.mouse.move(0, 0);
  await page.waitForTimeout(300);
  const view = page.viewportSize()!;
  const box = async (l: Locator) => (await l.boundingBox())!;
  const toolbar = [
    page.getByTitle(/^Verify/),
    page.getByTitle(/^Upload:/),
    page.getByTitle(/^Debug:/),
    page.getByTitle(/^Add a Wizard module/),
    page.getByTitle(/^Run tests/),
    page.getByTitle(/^Simulate/),
    page.getByTitle(/^Stop/),
    page.locator(".board-button"),
    page.locator(".board-explorer"),
    page.getByTitle(/Click to change how the board is programmed/),
    page.locator(".board-link"),
  ];
  const strip = 54; // the space above the window, for the toolbar's numbers
  const marks: { x: number; y: number; line: number }[] = [];
  for (const part of toolbar) {
    const b = await box(part);
    // A line from the number down to the top of its part.
    marks.push({ x: b.x + b.width / 2, y: 20, line: strip + b.y - 20 });
  }
  const on = (x: number, y: number) => marks.push({ x, y: strip + y, line: 0 });
  const middle = (b: { y: number; height: number }) => b.y + b.height / 2;
  const add = await box(page.locator(".tab-add"));
  on(add.x + add.width + 28, middle(add)); // the tabs
  on(view.width - 80, middle(await box(page.locator("main.editor")))); // the editor
  const output = await box(page.locator(".console"));
  on(view.width - 80, middle(output));
  const serial = await box(page.getByRole("tab", { name: "Serial Monitor" }));
  on(serial.x + serial.width + 18, middle(serial));
  const status = await box(page.locator(".status-text"));
  on(status.x + status.width - 40, middle(status));

  const image = (await page.screenshot()).toString("base64");
  await page.setViewportSize({ width: view.width, height: view.height + strip });
  await page.setContent(
    `<style>
      body { margin: 0; background: #f3f4f6; }
      img { position: absolute; left: 0; top: ${strip}px; width: ${view.width}px; }
      b, i { position: absolute; transform: translateX(-50%); }
      b { width: 28px; height: 28px; margin-top: -14px; border-radius: 50%;
          background: #c2410c; color: #fff; font: 700 17px/28px system-ui;
          text-align: center; box-shadow: 0 0 0 2px #fff; }
      i { width: 2px; background: #c2410c; }
    </style><img src="data:image/png;base64,${image}">` +
      marks
        .map(
          ({ x, y, line }, n) =>
            (line ? `<i style="left:${x}px;top:${y}px;height:${line}px"></i>` : "") +
            `<b style="left:${x}px;top:${y}px">${n + 1}</b>`,
        )
        .join(""),
  );
  await shot(page, "window");
});

test("the build report", async ({ page }) => {
  await startWithBoard(page);
  await verify(page, /^Build succeeded/);
  await menu(page, "build-report");
  await expect(page.getByRole("dialog", { name: "Board Utilization" })).toBeVisible();
  await shot(page, "board-utilization");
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
  await page.goto("/e2e/fixtures/diagram.html");
  await expect(page.locator("svg.logix-diagram")).toBeVisible();
  await shot(page, "diagram");
});

test("waveforms", async ({ page }) => {
  // The Waveforms window shows Logix Engine's waveform viewer, captured for
  // the blinky testbench (fixtures/waveforms.html), at the window's size:
  // the testbench's signals, the design's counter and green_on added, and
  // the cursor on one of the LED's changes.
  await page.setViewportSize({ width: 1100, height: 640 });
  await page.goto("/e2e/fixtures/waveforms.html?theme=light");
  await expect(page.locator(".nrow")).toHaveCount(2);
  await page.locator(".scope-h", { hasText: "dut" }).click();
  await page.locator('.var[data-path="main_tb.dut.counter"] .chk').click();
  await page.locator('.var[data-path="main_tb.dut.green_on"] .chk').click();
  const box = (await page.locator("#waves").boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.62, box.y + 45);
  await page.mouse.move(box.x + box.width * 0.62, box.y + 200);
  await shot(page, "waveforms");
});

test("settings", async ({ page }) => {
  await startWithBoard(page);
  await menu(page, "settings");
  await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
  await shot(page, "settings");
});

// The canonical board, an iCESugar v1.5, with the USB names captured from a
// real one.
test("connected devices", async ({ page }) => {
  await startWithBoard(page);
  await menu(page, "devices");
  await expect(page.getByRole("dialog", { name: "Connected Devices" })).toContainText(
    "DAPLink CMSIS-DAP (MuseLab, 1d50:602b)",
  );
  await shot(page, "devices");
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
  await shot(page, "serial-monitor");
});

test("project options after a board change", async ({ page }) => {
  await startWithBoard(page);
  await page.locator(".board-button").click();
  await page.getByRole("combobox").fill("iCEBreaker");
  await page.getByRole("option", { name: "iCEBreaker", exact: true }).first().click();
  await expect(page.getByRole("dialog", { name: "Examples" })).toContainText("Project options for board “iCEBreaker”");
  await shot(page, "project-options");
});

test("board explorer", async ({ page }) => {
  await startWithBoard(page);
  await menu(page, "board-explorer");
  const dialog = page.getByRole("dialog", { name: "Board Explorer" });
  await expect(dialog.getByLabel("Details")).toContainText("ICE40UP5K-SG48");
  await shot(page, "board-explorer");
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
  const dialog = page.getByRole("dialog", { name: /^UART Wizard/ });
  await expect(dialog.getByLabel("Generated code")).toContainText("module uart");
  await page.mouse.move(0, 0);
  await shot(page, "wizard");
  // Added to wizards.sv: its Wizards page.
  await dialog.getByRole("button", { name: "Add to wizards.sv" }).click();
  const wizardsPage = page.getByLabel("Code Wizards", { exact: true });
  await expect(wizardsPage.locator(".row")).toHaveCount(1);
  await page.mouse.move(0, 0);
  await shot(page, "wizards-page");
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
