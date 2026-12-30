// The app test (scripts/test-app.sh): drives a test copy of the real Logix
// IDE and says what passed. Arguments: the copy's executable, the folder for
// its data and results, then the catalog IDs of the connected boards to test
// on, whose designs the test replaces, and --only-boards to skip the rest.
import { execFileSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { App } from "./driver.mjs";
import { boardSteps, steps } from "./steps.mjs";

const [binary, work, ...rest] = process.argv.slice(2);
const boards = rest.filter((a) => a !== "--only-boards");
const home = `${work}/home`;
const projects = `${work}/projects`;
const results = `${work}/results`;
const PACKAGES = ["engine-program", "engine-data", "examples", "remote-config"];

// The downloaded parts: a copy of Logix IDE's own the first time, so they
// aren't downloaded again; Logix IDE brings them up to date.
mkdirSync(home, { recursive: true });
for (const name of PACKAGES) {
  const [from, to] = [`${homedir()}/.logix/ide/${name}`, `${home}/${name}`];
  if (existsSync(to) || !existsSync(from)) continue;
  console.log(`Copying ${name}…`);
  // On macOS a clone, which takes no space.
  if (process.platform === "darwin") execFileSync("cp", ["-Rc", from, to]);
  else cpSync(from, to, { recursive: true, verbatimSymlinks: true });
}
// The rest starts new each time.
// A web view's storage (such as Line buffer's choice) apart from other
// builds', and new for each start. macOS keeps it by the program's name;
// Windows and Linux in the folder a variable gives.
const program = `${work}/logix-ide-app-test${process.platform === "win32" ? ".exe" : ""}`;
copyFileSync(binary, program);
const storage = process.platform === "darwin" ? `${homedir()}/Library/WebKit/logix-ide-app-test` : `${work}/web-storage`;
const storageEnv = { win32: { WEBVIEW2_USER_DATA_FOLDER: storage }, linux: { XDG_DATA_HOME: storage } }[process.platform] ?? {};
for (const folder of [
  `${home}/_scratch`, `${home}/logs`, projects,
  results,
]) {
  rmSync(folder, { recursive: true, force: true });
}
mkdirSync(projects);
mkdirSync(results);

// This checkout's newest remote config, on the dev channel, with the newest
// promoted Logix IDE as its latest: until a config version's first
// promotion, none of its files names one, and there'd be no newer one to tell
// about.
const configs = "remote-config/logix-ide";
const versions = readdirSync(configs).filter((n) => /^\d+$/.test(n)).sort((a, b) => b - a);
const read = (version, channel) => readFileSync(`${configs}/${version}/${channel}-channel.jsonc`, "utf8");
const promoted = versions.find((v) => existsSync(`${configs}/${v}/prod-channel.jsonc`));
const latest = read(promoted, "prod").match(/^ *"latest": \{[^}]*\},?/m)[0].replace(/,?$/, ",");
const channel = existsSync(`${configs}/${versions[0]}/dev-channel.jsonc`) ? "dev" : "prod";
// In a folder named as the version, where Logix IDE looks for the newest.
rmSync(`${work}/remote-config`, { recursive: true, force: true });
const config = `${work}/remote-config/${versions[0]}`;
mkdirSync(config, { recursive: true });
copyFileSync(`${configs}/${versions[0]}/assign.jsonc`, `${config}/assign.jsonc`);
writeFileSync(
  `${config}/dev-channel.jsonc`,
  read(versions[0], channel).replace(/^ *"latest": \{[^}]*\},?/m, "").replace(/^ *"dependencies"/m, `${latest}\n$&`),
);

let failed = 0;
async function run(title, folder, list, lastBoard) {
  console.log(`\n${title}`);
  mkdirSync(`${results}/${folder}`);
  writeFileSync(`${home}/settings.json`, JSON.stringify({ projectsDir: projects, lastBoard }));
  // On Windows its processes may hold it a moment after the last copy.
  rmSync(storage, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
  const started = Date.now();
  const app = await App.start({ binary: program, home, folder: `${results}/${folder}`, env: { ...storageEnv, LOGIX_IDE_CHANNEL: "dev", LOGIX_IDE_DEV_REMOTE_CONFIG: config } });
  try {
    for (const [name, step] of list) {
      const t = Date.now();
      try {
        await step(app);
        console.log(`  ok    ${name} (${((Date.now() - t) / 1000).toFixed(1)} s)`);
      } catch (e) {
        failed++;
        console.log(`  FAIL  ${name}: ${e.message}`);
        await app.picture("failed").catch(() => {});
        // The next steps build on this one.
        break;
      }
    }
  } finally {
    await app.stop();
  }
  console.log(`  ${((Date.now() - started) / 1000).toFixed(0)} s in all`);
}

// However the test is stopped, its Logix IDE closes (the driver's exit handler).
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP", "SIGALRM"]) process.on(signal, () => process.exit(1));
if (!rest.includes("--only-boards")) await run("Without a board", "no-board", steps, "icesugar-1-5");
for (const board of boards) await run(`On the board ${board}`, board, boardSteps, board);
if (!boards.length) console.log("\nNot tested: upload, the Serial Monitor and the debugger (--board).");
console.log(`\nPictures: ${results}`);
console.log(failed ? "The app test FAILED." : "The app test passed.");
process.exitCode = failed ? 1 : 0;
