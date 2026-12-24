// The steps of the app test, in order. A step is [name, function]; a step
// fails by throwing. Those of `boardSteps` program the board.
import { sleep } from "./driver.mjs";

const check = (ok, message) => {
  if (!ok) throw new Error(message);
};
/** What went wrong in a task: the end of its output. */
const has = (output, text) => check(output.includes(text), `no "${text}" in the output:\n${output.split("\n").slice(-12).join("\n")}`);

const TOOLBAR = (start) => `//button[starts-with(@title, "${start}")]`;
const DIALOG = `//*[@role="dialog"]`;

/** Opens an example of the board the test uses. */
async function example(app, name) {
  await app.menu("examples");
  await app.click(`${DIALOG}//button[starts-with(normalize-space(.), "${name}")][not(contains(normalize-space(.), "${name}-"))]`);
  await app.click(`${DIALOG}//button[normalize-space(.)="New Project"]`);
  await app.until("the example's code", () => !document.querySelector("[role=dialog]") && document.querySelector(".cm-content")?.innerText.length > 50);
}

/** Types at the start of the open file. */
const typeInEditor = (app, text) =>
  app.page((t) => {
    const editor = document.querySelector(".cm-content");
    editor.focus();
    getSelection().setBaseAndExtent(editor.querySelector(".cm-line"), 0, editor.querySelector(".cm-line"), 0);
    document.execCommand("insertText", false, t);
  }, text);

const undo = (app) =>
  app.page(() => {
    document.querySelector(".cm-content").dispatchEvent(new KeyboardEvent("keydown", { key: "z", code: "KeyZ", keyCode: 90, metaKey: true, bubbles: true, cancelable: true }));
  });

export const steps = [
  ["Starts ready, with no errors", async (app) => {
    await app.until("Ready.", () => document.querySelector(".console")?.innerText.includes("Ready."), 900);
    check(!(await app.page(() => !!document.querySelector(".status-bar.error"))), "an error in the status bar");
  }],
  ["Says by itself that a newer Logix IDE is available", async (app) => {
    await app.until("the banner", () => document.querySelector(".banner.newer")?.innerText.includes("is available"), 30);
    await app.picture("newer-version");
    await app.click(`//button[@aria-label="Hide for a week"]`);
    await app.until("the banner's end", () => !document.querySelector(".banner.newer"));
  }],
  ["Check for Updates says it too", async (app) => {
    has(await app.task(() => app.menu("check-for-updates"), 600), "Download it from https://github.com/openlogix/logix-ide/releases/tag/");
    await app.until("the banner", () => !!document.querySelector(".banner.newer"));
    await app.click(`//button[@aria-label="Hide for a week"]`);
  }],
  ["System Info shows every part's version", async (app) => {
    await app.menu("system-info");
    const text = await app.until("the versions", () => {
      const t = document.querySelector("[role=dialog]")?.innerText ?? "";
      return ["Logix IDE", "Logix Engine", "logix-core", "logix-catalog", "logix-ide-examples"].every((n) => t.includes(n)) && t;
    });
    check(/\d{4}\.\d\d\.\d\d/.test(text), "no versions");
    await app.picture("system-info");
    await app.click(`${DIALOG}//button[normalize-space(.)="Close"]`);
  }],
  ["Opens and builds blinky", async (app) => {
    await example(app, "blinky");
    has(await app.task(() => app.click(TOOLBAR("Verify"))), "Build succeeded");
    await app.picture("blinky-built");
  }],
  ["A typing mistake is marked, and fails the build", async (app) => {
    await typeInEditor(app, "oops ");
    await app.until("the mark in the editor", () => !!document.querySelector(".cm-lintRange-error, .cm-lint-marker-error"), 20);
    const output = await app.task(() => app.click(TOOLBAR("Verify")));
    check(!output.includes("Build succeeded"), "the build passed");
    check(await app.page(() => !!document.querySelector(".console .file-link")), "no link to the line");
    await app.picture("mistake");
    await undo(app);
    await app.until("the code without it", () => !document.querySelector(".cm-line").innerText.includes("oops"));
    has(await app.task(() => app.click(TOOLBAR("Verify"))), "Build succeeded");
  }],
  ["Run Tests passes", async (app) => {
    const output = await app.task(() => app.click(TOOLBAR("Run tests")));
    has(output, "passed");
    check(await app.page(() => !!document.querySelector(".status-bar.ok")), "the tests failed");
  }],
  ["Simulate opens the waveforms", async (app) => {
    await app.click(TOOLBAR("Simulate"));
    await app.window("wave-", 120);
    await app.until("the signals", () => document.body.innerText.includes("clk"), 30);
    await sleep(500);
    await app.picture("waveforms");
    await app.closeWindow();
  }],
  ["Show Project Diagram opens the diagram", async (app) => {
    await app.menu("show-diagram");
    await app.window("diagram-", 120);
    await app.until("the drawing", () => document.querySelectorAll("svg *").length > 20, 60);
    await sleep(500);
    await app.picture("diagram");
    await app.closeWindow();
  }],
  ["A new project with a UART from its Code Wizard builds", async (app) => {
    await app.menu("new");
    await app.until("an empty design", () => document.querySelector(".cm-content")?.innerText.includes("module"));
    await sleep(500);
    await app.menu("wizard:uart");
    await app.click(`${DIALOG}//button[contains(@class, "primary")]`, 20);
    await app.until("the Code Wizards page", () => document.querySelector('[aria-label="Code Wizards"]')?.innerText.includes("uart"));
    await app.picture("code-wizards");
    has(await app.task(() => app.click(TOOLBAR("Verify"))), "Build succeeded");
  }],
];

export const boardSteps = [
  ["Starts ready", async (app) => {
    await app.until("Ready.", () => document.querySelector(".console")?.innerText.includes("Ready."), 900);
    await app.until("the board, detected", () => !!document.querySelector(".board-link.connected"), 15);
  }],
  ["Uploads blinky", async (app) => {
    await example(app, "blinky");
    has(await app.task(() => app.click(TOOLBAR("Upload")), 300), "Upload succeeded");
    await app.picture("blinky-uploaded");
  }],
  ["The Serial Monitor shows what the board sends, and echoes", async (app) => {
    await example(app, "serial");
    has(await app.task(() => app.click(TOOLBAR("Upload")), 300), "Upload succeeded");
    await app.menu("serial-monitor");
    const text = () => document.querySelector('[aria-label="Serial Monitor output"]')?.innerText.includes("Hello from your FPGA board");
    await app.until("the connection", () => document.querySelector('[aria-label="Connection"]')?.innerText.trim() === "Connected", 20);
    await app.until("the board's greeting", text, 15);
    await app.type(`//*[contains(@class, "send")]//*[self::input or self::textarea]`, "echo-7319");
    await app.click(`//*[contains(@class, "send")]//button[normalize-space(.)="Send"]`);
    await app.until("the echo", () => document.querySelector('[aria-label="Serial Monitor output"]')?.innerText.includes("echo-7319"), 5);
    await app.picture("serial-monitor");
  }],
  ["The debugger connects, and its values change", async (app) => {
    await example(app, "debug-demo");
    await app.click(TOOLBAR("Debug"));
    await app.window("debug-", 300);
    const values = () => document.body.innerText;
    await app.until("the nets", () => document.body.innerText.length > 100, 30);
    await sleep(1500);
    const before = await app.page(values);
    await app.until("a change", (b) => document.body.innerText !== b, 10, before);
    await app.picture("debugger");
    await app.closeWindow();
  }],
];
