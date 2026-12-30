// Starts the test copy of Logix IDE and drives it: the real app, engine and
// tools, unlike ui/e2e, whose engine and boards are simulated. The app has a
// WebDriver server inside (the test-control Cargo feature), on this
// computer's own address only. See run.mjs.
import { execFileSync, spawn } from "node:child_process";
import { openSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** A port nothing uses now. */
const freePort = () =>
  new Promise((resolve, reject) => {
    const s = createServer();
    s.on("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });

export class App {
  #base;
  #session;
  #process;
  #pictures = 0;
  constructor(folder) {
    this.folder = folder;
  }

  static async start({ binary, home, folder, env = {} }) {
    const app = new App(folder);
    const port = await freePort();
    app.#base = `http://127.0.0.1:${port}`;
    const all = { ...process.env, ...env, LOGIX_IDE_HOME: home, TAURI_WEBDRIVER_PORT: String(port) };
    // As an app started from Finder, which has none of them (scripts/run.sh).
    if (process.platform === "darwin") for (const name of ["LANG", "LC_ALL", "LC_CTYPE"]) delete all[name];
    const log = openSync(`${folder}/app.log`, "a");
    app.#process = spawn(binary, [], { env: all, stdio: ["ignore", log, log] });
    app.#process.on("error", () => {});
    // Ctrl+C or a crash of the test closes the app too.
    app.onExit = () => app.#process.kill();
    process.on("exit", app.onExit);
    try {
      const end = Date.now() + 30_000;
      for (;;) {
        if (app.#process.exitCode !== null) throw new Error("Logix IDE quit while starting (see app.log)");
        try {
          await app.#call("GET", "/status");
          break;
        } catch (e) {
          if (Date.now() > end) throw new Error(`Logix IDE doesn't answer: ${e.message}`);
          await sleep(200);
        }
      }
      app.#checkLocalOnly(port);
      app.#session = (await app.#call("POST", "/session", { capabilities: {} })).sessionId;
    } catch (e) {
      await app.stop();
      throw e;
    }
    return app;
  }

  /** Other computers must not reach the control. */
  #checkLocalOnly(port) {
    const pid = String(this.#process.pid);
    let names;
    if (process.platform === "win32") {
      // Protocol, local address, foreign address, state, process ID.
      const rows = execFileSync("netstat", ["-ano"]).toString().split(/\r?\n/).map((l) => l.trim().split(/\s+/));
      names = rows.filter((r) => r[0] === "TCP" && r[1].endsWith(`:${port}`) && r[3] === "LISTENING" && r[4] === pid).map((r) => r[1]);
    } else {
      const out = execFileSync("lsof", ["-nP", "-a", "-p", pid, `-iTCP:${port}`, "-sTCP:LISTEN", "-Fn"]).toString();
      names = out.split("\n").filter((l) => l.startsWith("n")).map((l) => l.slice(1));
    }
    if (names.length !== 1 || names[0] !== `127.0.0.1:${port}`) {
      throw new Error(`the control listens beyond this computer: ${names.join(" ")}`);
    }
  }

  async #call(method, path, body) {
    const response = await fetch(this.#base + path, {
      method,
      headers: { "content-type": "application/json" },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    const { value } = await response.json();
    if (!response.ok) throw new Error(value?.message ?? value?.error ?? `HTTP ${response.status}`);
    return value;
  }

  #do(method, path, body) {
    return this.#call(method, `/session/${this.#session}${path}`, body);
  }

  /** Runs a function in the window's page. It sees only its arguments. */
  page(fn, ...args) {
    return this.#do("POST", "/execute/sync", { script: `return (${fn})(...arguments)`, args });
  }

  /** Waits until `fn`, run in the page, gives something. */
  async until(what, fn, seconds = 15, ...args) {
    const end = Date.now() + seconds * 1000;
    for (;;) {
      const value = await this.page(fn, ...args);
      if (value) return value;
      if (Date.now() > end) throw new Error(`not seen in ${seconds} s: ${what}`);
      await sleep(150);
    }
  }

  async #find(xpath, seconds) {
    const end = Date.now() + seconds * 1000;
    for (;;) {
      try {
        return Object.values(await this.#do("POST", "/element", { using: "xpath", value: xpath }))[0];
      } catch (e) {
        if (Date.now() > end) throw new Error(`not on the screen: ${xpath}`);
        await sleep(150);
      }
    }
  }

  /** Clicks what an XPath finds, once it's there and enabled. */
  async click(xpath, seconds = 10) {
    const id = await this.#find(xpath, seconds);
    const end = Date.now() + seconds * 1000;
    while (!(await this.#do("GET", `/element/${id}/enabled`))) {
      if (Date.now() > end) throw new Error(`greyed out: ${xpath}`);
      await sleep(150);
    }
    await this.#do("POST", `/element/${id}/click`, {});
  }

  /** Chooses a menu item (its ID in menu.rs), through the app's menu code. */
  async menu(id) {
    await this.page((payload) => {
      window.__TAURI_INTERNALS__.invoke("plugin:event|emit", { event: "test-menu", payload });
    }, id);
  }

  /** The Output pane's lines. */
  output() {
    return this.page(() => [...document.querySelectorAll(".console .line")].map((l) => l.innerText.trimEnd()));
  }

  /** Does `start`, waits for its task's end and gives what it wrote. */
  async task(start, seconds = 120) {
    await this.menu("clear-output");
    await this.until("an empty output", () => !document.querySelector(".console")?.innerText.trim());
    await start();
    await this.until(
      "the task's end",
      () => {
        const lines = document.querySelector(".console")?.innerText.trim().split("\n") ?? [];
        return lines.length > 1 && lines.at(-1) === "Ready." && !document.querySelector(".status-bar .spinner");
      },
      seconds,
    );
    return (await this.output()).join("\n");
  }

  /** Waits for a window whose label starts so, and turns to it. */
  async window(prefix, seconds = 60) {
    const end = Date.now() + seconds * 1000;
    for (;;) {
      const handle = (await this.#do("GET", "/window/handles")).find((h) => h.startsWith(prefix));
      if (handle) return this.#do("POST", "/window", { handle });
      if (Date.now() > end) throw new Error(`no ${prefix} window in ${seconds} s`);
      await sleep(200);
    }
  }

  /** Closes the window turned to and goes back to the main one. */
  async closeWindow() {
    await this.#do("DELETE", "/window");
    await this.window("main");
  }

  /** A picture of the window's content (macOS adds a blank strip as high
   *  as the title bar, at the bottom). */
  async picture(name) {
    const file = `${this.folder}/${String(++this.#pictures).padStart(2, "0")}-${name}.png`;
    writeFileSync(file, Buffer.from(await this.#do("GET", "/screenshot"), "base64"));
  }

  async stop() {
    process.off("exit", this.onExit);
    const p = this.#process;
    if (p.exitCode !== null || p.signalCode !== null || !p.pid) return;
    const gone = new Promise((r) => p.once("exit", r));
    p.kill();
    await Promise.race([gone, sleep(5000).then(() => p.kill("SIGKILL"))]);
  }
}
