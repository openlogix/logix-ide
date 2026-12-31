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

/**
 * Opens an example of the board the test uses. The open project must be
 * unchanged: Logix IDE would ask to save it in a system dialog, which a test
 * can't answer, so each step puts back what it changes.
 */
async function example(app, name) {
  await app.menu("examples");
  await app.click(`${DIALOG}//button[starts-with(normalize-space(.), "${name}")][not(contains(normalize-space(.), "${name}-"))]`);
  await app.click(`${DIALOG}//button[normalize-space(.)="New Project"]`);
  // Not only its code in the editor: that may still be the last project's.
  await app.until("the example", (n) => !document.querySelector("[role=dialog]") && new RegExp(`Opened example \\S+/${n}\\.`).test(document.querySelector(".console")?.innerText), 15, name);
}

/** Types at the start of the open file, or of its first line with some text. */
const typeInEditor = (app, text, line = "") =>
  app.page(([t, has]) => {
    const editor = document.querySelector(".cm-content");
    editor.focus();
    const at = [...editor.querySelectorAll(".cm-line")].find((l) => l.innerText.includes(has));
    getSelection().setBaseAndExtent(at, 0, at, 0);
    document.execCommand("insertText", false, t);
  }, [text, line]);

/** The keys of Undo, in the editor or, without one, where the focus is. */
const undo = (app) =>
  app.page(() => {
    const mac = navigator.platform.startsWith("Mac");
    (document.querySelector(".cm-content") ?? document.activeElement).dispatchEvent(
      new KeyboardEvent("keydown", { key: "z", code: "KeyZ", keyCode: 90, metaKey: mac, ctrlKey: !mac, bubbles: true, cancelable: true }),
    );
  });

/** Chooses a port's pin in the pin file's form: the first pin the search finds. */
async function choosePin(app, port, search, label) {
  await app.click(`//button[@aria-label="Pin of ${port}"]`);
  await app.until("the pin search", () => !!document.querySelector('[aria-label="Find a pin"]'));
  await app.page((text) => {
    const field = document.querySelector('[aria-label="Find a pin"]');
    field.focus();
    document.execCommand("insertText", false, text);
  }, search);
  await sleep(200);
  await app.page(() => {
    document.querySelector('[aria-label="Find a pin"]').dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
  });
  await app.until(`${port} on ${label}`, ([p, l]) => document.querySelector(`[aria-label="Pin of ${p}"]`)?.innerText.includes(l), 15, [port, label]);
}

/** Opens the pin file as a form, and waits for what the form says of it. */
async function pinForm(app, says) {
  await app.click(`//*[contains(concat(" ", @class, " "), " tab ") and contains(., "pinout.")]`);
  await app.click(`//button[normalize-space(.)="Form"]`);
  await pinFormSays(app, says);
}
const pinFormSays = (app, says) =>
  app.until(says, (s) => document.querySelector('.pin-bar [role=status]')?.innerText.includes(s), 60, says);

/** Sets a macro's value in the Project Settings window, once it's open. */
async function setMacro(app, name, value) {
  await app.until(`the macro ${name}`, (n) => [...document.querySelectorAll("input.macro-name")].some((f) => f.value === n), 15, name);
  await app.page(([n, v]) => {
    const row = [...document.querySelectorAll(".macro")].find((r) => r.querySelector("input.macro-name").value === n);
    const field = row.querySelector("input.macro-value");
    field.value = v;
    field.dispatchEvent(new Event("input", { bubbles: true }));
  }, [name, value]);
}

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
  ["Project Settings: a clock target it can't reach fails the build", async (app) => {
    await app.menu("project-settings");
    const speed = `${DIALOG}//input[@aria-label="Target speed of clk in MHz"]`;
    // The clock of blinky's build, with the board's speed.
    await app.until("the board's clock", () => document.querySelector("input.mhz")?.value === "12");
    const set = (mhz) => app.page((v) => {
      const field = document.querySelector("input.mhz");
      field.value = v;
      field.dispatchEvent(new Event("input", { bubbles: true }));
    }, mhz);
    const checkbox = (label) => `${DIALOG}//label[contains(., "${label}")]/input`;
    const ok = `${DIALOG}//button[normalize-space(.)="OK"]`;
    if (!(await app.page(() => document.querySelector("[role=dialog] input[type=checkbox]").checked))) {
      await app.click(checkbox("Check clock speeds"));
    }
    await app.click(speed);
    await set("500");
    await app.picture("project-settings");
    await app.click(ok);
    const output = await app.task(() => app.click(TOOLBAR("Verify")));
    has(output, "target 500 MHz + 20% = 600 MHz. Too slow.");
    has(output, "Build failed: 1 clock didn't pass the clock check.");
    await app.picture("too-slow");
    // Back through the output's link. With the check off, the build passes
    // and its output still marks the clock.
    const settings = async (link) => {
      await app.click(`//a[normalize-space(.)="${link}"]`);
      if (link !== "Project Settings") await app.click(`${DIALOG}//button[normalize-space(.)="Set clock targets"]`);
      await app.until("the board's clock", () => !!document.querySelector("input.mhz"));
    };
    await settings("Project Settings");
    await app.click(checkbox("Check clock speeds"));
    await app.click(ok);
    const unchecked = await app.task(() => app.click(TOOLBAR("Verify")));
    has(unchecked, "target 500 MHz + 20% = 600 MHz.");
    has(unchecked, "Build succeeded");
    await app.picture("too-slow-unchecked");
    // The check on again, and DSP blocks, for the engine to take.
    await settings("Board Utilization");
    await app.click(checkbox("Check clock speeds"));
    // An empty target is the speed of the board's clock.
    await set("");
    await app.click(checkbox("Use DSP blocks"));
    await app.click(ok);
    has(await app.task(() => app.click(TOOLBAR("Verify"))), "target 12 MHz + 20% = 14.4 MHz. OK.");
    await app.click(`//a[normalize-space(.)="Board Utilization"]`);
    await app.until("the check's result", () => document.querySelector("[role=dialog]")?.innerText.includes("all clocks passed"));
    await app.picture("board-utilization");
    await app.click(`${DIALOG}//button[normalize-space(.)="Set clock targets"]`);
    await app.click(checkbox("Use DSP blocks"));
    await app.click(ok);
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
  ["Find and Replace renames the clock in every file, and undoes it", async (app) => {
    const button = (label) => `//button[normalize-space(.)="${label}"]`;
    const type = (label, text) => app.page((l, v) => {
      const field = document.querySelector(`input[aria-label="${l}"]`);
      field.value = v;
      field.dispatchEvent(new Event("input", { bubbles: true }));
    }, label, text);
    const says = (where) => (text) => app.until(text, ([w, x]) => document.querySelector(w)?.textContent.includes(x), 15, [where, text]);
    const count = says(".search .count");
    const status = says(".status-text");
    await app.menu("replace-in-files");
    await app.until("the search", () => !!document.querySelector(".search"));
    await app.click(`//button[@aria-label="Whole word"]`);
    await type("Text to find", "clk");
    await type("Replace with", "clock_in");
    await count("found in 3 files");
    await app.picture("find");
    await app.click(button("Replace All"));
    await count("Not found");
    await status("in 3 files.");
    // The design, its testbench and its pin file still fit together.
    // From the Output tab: with the search in view, Clear empties the search.
    await app.click(`//button[@role="tab"][normalize-space(.)="Output"]`);
    has(await app.task(() => app.click(TOOLBAR("Verify"))), "Build succeeded");
    has(await app.task(() => app.click(TOOLBAR("Run tests"))), "passed");
    check(await app.page(() => !!document.querySelector(".status-bar.ok")), "the tests failed");
    await app.menu("replace-in-files");
    await app.click(button("Undo"));
    await status("Undid the replacement in 3 files.");
    await type("Text to find", "clock_in");
    await count("Not found");
    await app.click(`//button[@aria-label="Close Find"]`);
  }],
  ["Rename a port in every file, build it, and undo it", async (app) => {
    const status = () => app.page(() => document.querySelector(".status-text").textContent);
    const text = () => app.page(() => document.querySelector(".cm-content").innerText);
    const before = await text();
    // On the clk of main's port.
    await app.page(() => {
      const editor = document.querySelector(".cm-content");
      editor.focus();
      const walk = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
      const line = (n) => n.parentElement.closest(".cm-line").innerText;
      let node;
      while ((node = walk.nextNode()))
        if (/^clk\b/.test(node.data.trim()) && line(node).includes("input")) break;
      if (!node) throw new Error("no clk port");
      getSelection().collapse(node, node.data.indexOf("clk") + 1);
    });
    await app.until("the cursor there", () => document.querySelector(".cm-activeLine")?.innerText.includes("input clk"));
    await app.menu("rename");
    await app.until("the box", () => !!document.querySelector(".rename input"));
    const type = (value) => app.page((value) => {
      const field = document.querySelector(".rename input");
      field.value = value;
      field.dispatchEvent(new Event("input", { bubbles: true }));
    }, value);
    await type("wire");
    await app.until("the problem", () => !!document.querySelector(".rename .problem"));
    has(await app.page(() => document.querySelector(".rename .problem").textContent), "a word of the Verilog language");
    await type("clock_in");
    await app.until("no problem", () => !document.querySelector(".rename .problem"));
    await app.picture("rename");
    await app.click(`//div[@role="dialog"]//button[normalize-space(.)="Rename"]`);
    await app.until("the rename", () => document.querySelector(".status-text").textContent.startsWith("Renamed"));
    has(await status(), "Renamed clk to clock_in: ");
    has(await status(), "in 3 files.");
    // Project Settings lists the clock by its new name, before any build.
    await app.menu("project-settings");
    await app.until("the clock's new name", () => !!document.querySelector('[aria-label="Target speed of clock_in in MHz"]'));
    await app.click(`${DIALOG}//button[normalize-space(.)="Cancel"]`);
    // The design, its testbench and its pin file still fit together.
    has(await app.task(() => app.click(TOOLBAR("Verify"))), "Build succeeded");
    has(await app.task(() => app.click(TOOLBAR("Run tests"))), "passed");
    check(await app.page(() => !!document.querySelector(".status-bar.ok")), "the tests failed");
    // The editor's Undo, in this one file, takes back all of them.
    await undo(app);
    await app.until("the undo", () => document.querySelector(".status-text").textContent.startsWith("Undid"));
    has(await status(), "Undid the rename of clk to clock_in.");
    check((await text()) === before, "the text isn't as it was");
    // The Edit menu's do the same.
    await app.menu("redo");
    await app.until("the menu's Redo", () => document.querySelector(".status-text").textContent === "Renamed clk to clock_in again.");
    await app.menu("undo");
    await app.until("the menu's Undo", () => document.querySelector(".status-text").textContent.startsWith("Undid"));
    check((await text()) === before, "the text isn't as it was after the menu's Undo");
    has(await app.task(() => app.click(TOOLBAR("Verify"))), "Build succeeded");
  }],
  ["Project Settings: warnings as errors, and verbose tools", async (app) => {
    const setting = async (label) => {
      await app.menu("project-settings");
      await app.click(`${DIALOG}//label[contains(., "${label}")]/input`);
      await app.click(`${DIALOG}//button[normalize-space(.)="OK"]`);
    };
    const verify = () => app.task(() => app.click(TOOLBAR("Verify")));
    // A width mismatch: only a warning, until the setting's on.
    await typeInEditor(app, "  wire [3:0] narrow = 8'd1;", "reg [N-1:0] counter");
    has(await verify(), "Build succeeded");
    await setting("Treat warnings as errors");
    has(await verify(), "treated as");
    check(await app.page(() => !!document.querySelector(".status-bar.error")), "the build passed");
    await app.picture("warnings-as-errors");
    await setting("Treat warnings as errors");
    // Each tool's own output, though nothing changed.
    const count = (output) => output.split("\n").length;
    const quiet = count(await verify());
    await setting("Verbose synthesis");
    const synthesis = await verify();
    check(count(synthesis) > quiet + 100, `${count(synthesis)} lines, ${quiet} without`);
    await setting("Verbose synthesis");
    await setting("Verbose place and route");
    has(await verify(), "Device utilisation");
    await setting("Verbose place and route");
    await undo(app);
    await app.until("the code without it", () => !document.querySelector(".cm-content").innerText.includes("narrow"));
  }],
  ["Auto Format uses the project's indentation", async (app) => {
    const set = async (spaces) => {
      await app.menu("project-settings");
      await app.until("the indentation", () => !!document.querySelector(".style select"));
      await app.page((n) => {
        const menu = [...document.querySelectorAll(".style select")][0];
        menu.value = [...menu.options].find((o) => o.text.startsWith(`${n} `)).value;
        menu.dispatchEvent(new Event("change", { bubbles: true }));
      }, spaces);
      await app.click(`${DIALOG}//button[normalize-space(.)="OK"]`);
    };
    const indent = () => app.page(() => [...document.querySelectorAll(".cm-line")].map((l) => l.textContent).find((l) => l.includes("reg [N-1:0] counter")).search(/\S/));
    check((await indent()) === 2, "blinky isn't indented by 2 spaces");
    for (const spaces of [4, 2]) {
      await set(spaces);
      await app.task(() => app.menu("auto-format"));
      check((await indent()) === spaces, `${await indent()} spaces, not ${spaces}`);
    }
  }],
  ["Macros reach the testbench, with and without a value", async (app) => {
    await example(app, "macros");
    const blinks = (output) => output.split("One blink checked.").length - 1;
    const runTests = async (expected) => {
      const output = await app.task(() => app.click(TOOLBAR("Run tests")));
      check(await app.page(() => !!document.querySelector(".status-bar.ok")), `the tests failed:\n${output}`);
      check(blinks(output) === expected, `${blinks(output)} blinks, not ${expected}:\n${output}`);
    };
    // TB_BLINKS has a value; TB_VERBOSE has none, and prints a line a blink.
    await runTests(2);
    await app.menu("project-settings");
    await app.until("the macros", () => document.querySelectorAll("input.macro-name").length === 4);
    await setMacro(app, "TB_BLINKS", "5");
    await app.click(`${DIALOG}//button[normalize-space(.)="OK"]`);
    await runTests(5);
    await app.menu("project-settings");
    await app.click(`${DIALOG}//button[@aria-label="Remove macro TB_VERBOSE"]`);
    await app.click(`${DIALOG}//button[normalize-space(.)="OK"]`);
    await runTests(0);
    // As it was, by adding TB_VERBOSE again.
    await app.menu("project-settings");
    await setMacro(app, "TB_BLINKS", "2");
    await app.click(`${DIALOG}//button[normalize-space(.)="+ Add a macro"]`);
    await app.until("the new macro", () => document.querySelectorAll("input.macro-name").length === 4);
    await app.page(() => {
      const field = [...document.querySelectorAll("input.macro-name")].at(-1);
      field.value = "TB_VERBOSE";
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await app.click(`${DIALOG}//button[normalize-space(.)="OK"]`);
    await runTests(2);
  }],
  ["Simulate opens the waveforms", async (app) => {
    await app.click(TOOLBAR("Simulate"));
    await app.window("wave-", 120);
    await app.until("the signals", () => document.body.innerText.includes("clk"), 30);
    await sleep(500);
    await app.picture("waveforms");
    await app.closeWindow();
  }],
  ["The pin file's form changes its text, and the build uses it", async (app) => {
    await example(app, "blinky");
    await pinForm(app, "Every signal has a pin.");
    // Rename from one signal of the bus, in every file, and its undo.
    await app.page(() => {
      const at = document.querySelector('[data-name="rgb_led[1]"]');
      const { left, top } = at.getBoundingClientRect();
      at.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: left + 5, clientY: top + 5 }));
    });
    await app.click(`//button[@role="menuitem"][starts-with(normalize-space(.), "Rename rgb_led")]`);
    await app.until("the box", () => !!document.querySelector(".rename input"));
    await app.page(() => {
      const field = document.querySelector(".rename input");
      field.value = "lamp";
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await app.picture("pin-form-rename");
    await app.click(`//div[@role="dialog"]//button[normalize-space(.)="Rename"]`);
    await app.until("the new name", () => !!document.querySelector('[data-name="lamp[1]"]'));
    has(await app.page(() => document.querySelector(".status-text").textContent), "Renamed rgb_led to lamp: ");
    await pinFormSays(app, "Every signal has a pin.");
    has(await app.task(() => app.click(TOOLBAR("Verify"))), "Build succeeded");
    await undo(app);
    await app.until("the old name", () => !!document.querySelector('[data-name="rgb_led[1]"]'));
    await choosePin(app, "rgb_led[0]", "35", "Clock");
    await pinFormSays(app, "2 signals have a problem.");
    await app.picture("pin-form");
    await choosePin(app, "rgb_led[0]", "pmod 2", "PMOD 2, pin 1");
    await pinFormSays(app, "Every signal has a pin.");
    await app.click(`//button[normalize-space(.)="Text"]`);
    await app.until("the new pin in the text", () => document.querySelector(".cm-content")?.innerText.includes("set_io rgb_led[0] 46"));
    has(await app.task(() => app.click(TOOLBAR("Verify"))), "Build succeeded");
  }],
  ["Show Project Diagram opens the diagram", async (app) => {
    await app.menu("show-diagram");
    await app.window("diagram-", 120);
    await app.until("the drawing", () => document.querySelectorAll("svg *").length > 20, 60);
    await sleep(500);
    await app.picture("diagram");
    await app.closeWindow();
  }],
  ["Diagram draws each Code Wizard module on its own", async (app) => {
    await example(app, "wizard-demo");
    await app.click(`//*[contains(concat(" ", @class, " "), " tab ") and contains(., "wizards.sv")]`);
    const names = await app.until("the modules", () => {
      const all = [...document.querySelectorAll(".row .name")].map((n) => n.innerText.trim());
      return all.length && all;
    });
    for (const name of names) {
      // The project isn't saved, and it goes on once the diagram is there.
      const row = `//*[contains(concat(" ", @class, " "), " row ")][.//*[contains(@class, "name") and normalize-space(.)="${name}"]]`;
      const output = await app.task(() => app.click(`${row}//button[normalize-space(.)="Diagram"]`));
      check(!/error/i.test(output), `${name}: ${output}`);
      await app.window("diagram-");
      await app.until(`the diagram of ${name}`, (n) => document.body.innerText.includes(n) && !!document.querySelector("svg"), 15, name);
      await app.picture(`diagram-${name}`);
      await app.closeWindow();
    }
  }],
  ["A name in a Code Wizard module's code shows its declaration", async (app) => {
    await app.click(`//*[contains(concat(" ", @class, " "), " row ")][.//*[contains(@class, "name") and normalize-space(.)="clock_divider"]]//button[normalize-space(.)="View code"]`);
    await app.until("the instantiation", () => document.querySelector('[aria-label="Instantiation"]')?.innerText.includes(".tick"));
    // The mouse on .tick, a port, in the instantiation.
    await app.page(() => {
      const text = document.querySelector('[aria-label="Instantiation"]').firstChild;
      const range = document.createRange();
      const at = text.data.indexOf(".tick") + 1;
      range.setStart(text, at);
      range.setEnd(text, at + 4);
      const r = range.getBoundingClientRect();
      const mouse = { clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, bubbles: true };
      text.parentElement.dispatchEvent(new MouseEvent("mousemove", mouse));
    });
    await app.until("its declaration", () => document.querySelector(".code-hover pre")?.innerText.includes("output reg tick"));
    // Its fade-in waits while the test's window is behind others.
    await app.page(() => document.getAnimations().forEach((a) => a.finish()));
    await app.picture("wizard-code-hover");
    await app.click(`//*[contains(@class, "code-hover")]//button`);
    await app.until("its line", () => document.querySelector('[aria-label="Module"] .at-line')?.innerText.includes(" tick = "));
    await app.picture("wizard-code-line");
    await app.click(`${DIALOG}//button[normalize-space(.)="Close"]`);
  }],
  ["A new project with a UART from its Code Wizard builds", async (app) => {
    await app.menu("new");
    await app.until("an empty design", () => document.querySelector(".console")?.innerText.includes("New project."));
    await sleep(500);
    // The symbol's title is the module's name, not a word of a comment.
    await app.menu("wizard:random");
    await app.until("the module's name", () => document.querySelector("[role=dialog] svg text.name")?.textContent === "random_8bit", 20);
    await app.click(`${DIALOG}//button[normalize-space(.)="Close"]`);
    await app.menu("wizard:uart");
    // Its symbol, with the ports in their groups.
    await app.until("the module's symbol", () => {
      const texts = [...document.querySelectorAll("[role=dialog] svg text")].map((x) => x.textContent);
      return ["Send", "Receive", "tx_data[7:0]", "rx_valid"].every((w) => texts.includes(w));
    }, 20);
    await app.picture("uart-wizard");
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
  ["Uploads macros, with a value changed in Project Settings", async (app) => {
    await example(app, "macros");
    await app.menu("project-settings");
    await app.until("the macros", () => [...document.querySelectorAll("input.macro-name")].map((i) => i.value).join() .startsWith("ON_MS,OFF_MS"));
    await setMacro(app, "ON_MS", "50");
    await app.picture("macros");
    await app.click(`${DIALOG}//button[normalize-space(.)="OK"]`);
    const output = await app.task(() => app.click(TOOLBAR("Upload")), 300);
    has(output, "ON_MS=50");
    has(output, "Upload succeeded");
    await app.menu("project-settings");
    await setMacro(app, "ON_MS", "200");
    await app.click(`${DIALOG}//button[normalize-space(.)="OK"]`);
  }],
  ["The Serial Monitor shows what the board sends, and echoes", async (app) => {
    await example(app, "serial");
    // The serial port's pins, taken away and chosen again in the pin form.
    await pinForm(app, "Every signal has a pin.");
    await app.click('//button[@aria-label="Pin of uart_tx"]');
    await app.click('//button[normalize-space(.)="No pin"]');
    await pinFormSays(app, "1 signal has no pin.");
    await choosePin(app, "uart_tx", "serial port", "Serial port");
    await pinFormSays(app, "Every signal has a pin.");
    has(await app.task(() => app.click(TOOLBAR("Upload")), 300), "Upload succeeded");
    await app.menu("serial-monitor");
    const text = () => document.querySelector('[aria-label="Serial Monitor output"]')?.innerText.includes("Hello from your FPGA board");
    await app.until("the connection", () => document.querySelector('[aria-label="Connection"]')?.innerText.trim() === "Connected", 20);
    await app.until("the board's greeting", text, 15);
    const echoed = (t) => document.querySelector('[aria-label="Serial Monitor output"]')?.innerText.includes(t);
    // Each key as it's pressed, as Logix IDE starts.
    await app.page(() => {
      document.querySelector('[aria-label="Keys to send"]').focus();
      document.execCommand("insertText", false, "keys-7319");
    });
    await app.until("the keys' echo", echoed, 5, "keys-7319");
    // Whole lines.
    await app.click(`//label[contains(., "Line buffer")]/input`);
    await app.until("the message bar", () => !!document.querySelector('[aria-label="Message to send"]'));
    await app.page(() => {
      document.querySelector('[aria-label="Message to send"]').focus();
      document.execCommand("insertText", false, "line-2846");
    });
    await app.click(`//*[contains(@class, "send")]//button[normalize-space(.)="Send"]`);
    await app.until("the line's echo", echoed, 5, "line-2846");
    await app.picture("serial-monitor");
    // Bytes in hex, some of them no text: what's sent comes back the same.
    await app.click(`//button[normalize-space(.)="Hex"]`);
    await app.until("the greeting's bytes", echoed, 5, "48 65 6C 6C 6F 20 66 72");
    await app.page(() => {
      document.querySelector('[aria-label="Bytes to send, in hex"]').focus();
      document.execCommand("insertText", false, "00 A5 FF");
    });
    await app.click(`//*[contains(@class, "send")]//button[normalize-space(.)="Send"]`);
    await app.until("the bytes' echo", echoed, 5, "00 A5 FF");
    await app.picture("serial-monitor-hex");
    await app.click(`//button[normalize-space(.)="Text"]`);
  }],
  ["The debugger connects, and its values change", async (app) => {
    await example(app, "debugger-demo");
    await app.click(TOOLBAR("Debug"));
    // The nets to watch, as the example chose them.
    await app.click(`${DIALOG}//button[normalize-space(.)="Debug"]`, 60);
    await app.window("debug-", 300);
    // Live: the port may still be busy for a moment after the Serial Monitor
    // had it (found 2026-12-24).
    await app.until("a live panel", () => /\bLive\b/.test(document.body.innerText) && !document.querySelector("#error-text")?.textContent, 30);
    // Driving a net, and letting it go.
    const state = (text) => [...document.querySelectorAll("tr")].some((r) => r.innerText.includes("main.reverse") && r.innerText.includes(text));
    const reverse = (button) => `//tr[contains(., "main.reverse")]//button[normalize-space(.)="${button}"]`;
    await app.click(reverse("1"));
    await app.until("the net driven", state, 10, "driven");
    await app.picture("debugger");
    await app.click(reverse("Release"));
    await app.until("the net released", state, 10, "released");
    await sleep(1000);
    // The watched values are drawn, not text: the plot moves.
    if (await app.page(() => document.hidden)) {
      throw new Error("the plot isn't drawn while the screen is locked or off: unlock it and run this again");
    }
    const plot = () => document.querySelector("#plot")?.toDataURL().length > 2000 && document.querySelector("#plot").toDataURL();
    const before = await app.until("the watched values", plot, 30);
    await app.until("a change", (b) => document.querySelector("#plot").toDataURL() !== b, 10, before);
    await app.closeWindow();
  }],
];
