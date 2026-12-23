// Takes screenshots of every dashboard page against the mock server, at desktop and phone sizes.
//   node web/ui/dev/shoot.mjs [--out docs/screenshots] [--only home,family] [--full]
// Uses headless Chrome with a throwaway profile over the DevTools protocol (Node's built-in
// WebSocket). Starts its own mock servers on loopback ports.
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, "..", "..", "..");
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const out = resolve(repo, opt("--out", "docs/screenshots"));
const only = opt("--only", "");
const full = args.includes("--full");
const base = opt("--base", "");   // a running real Gauze: shoot it instead of the mock
const prefix = opt("--prefix", "");
mkdirSync(out, { recursive: true });

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const SIZES = [["desktop", 1440, 900, 1, false], ["phone", 390, 844, 2, true]];
const SHOTS0 = [
  // name, server flags, hash, optional action
  ["home", [], "#/home"],
  ["family", [], "#/family"],
  ["profile-kids", [], "#/family/kids"],
  ["devices", [], "#/devices"],
  ["activity", [], "#/activity"],
  ["house", [], "#/house"],
  ["report", [], "#/report"],
  ["settings", [], "#/settings"],
  ["home-paused", ["--protection", "paused"], "#/home"],
  ["login", ["--signed-out"], "#/home"],
  ["reset-password", ["--password-reset"], "#/home"],
  ["setup-welcome", ["--setup"], "#/setup/welcome"],
  ["setup-password", ["--setup"], "#/setup/password"],
  ["setup-connect", ["--setup"], "#/setup/connect", "setpw"],
  ["setup-check", ["--setup"], "#/setup/check", "setpw"],
  ["setup-family", ["--setup"], "#/setup/family", "setpw"],
];
const SHOTS = SHOTS0;
const REAL = [
  ["setup-welcome", [], "#/setup/welcome"],
  ["setup-password", [], "#/setup/password"],
  ["setup-connect", [], "#/setup/connect", "setpw"],
  ["setup-check", [], "#/setup/check", "setpw"],
  ["setup-family", [], "#/setup/family", "setpw"],
  ["finish", [], "#/setup/welcome", "finish"],
  ["home", [], "#/home"], ["family", [], "#/family"], ["profile-kids", [], "#/family/kids"], ["devices", [], "#/devices"],
  ["activity", [], "#/activity"], ["house", [], "#/house"], ["report", [], "#/report"], ["settings", [], "#/settings"],
  // Only after `gauze reset-password` (run it, restart Gauze, then --only reset-password).
  ["reset-password", [], "#/home"],
];
const LIST = (base ? REAL : SHOTS).filter((s) => !only || only.split(",").includes(s[0]));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let port = 18700;

async function mock(flags) {
  if (base) return { proc: { kill() {} }, url: base.replace(/\/?$/, "/") };
  const p = port++;
  const proc = spawn("python3", [join(here, "mock_server.py"), "--port", String(p), ...flags], { stdio: ["ignore", "pipe", "inherit"] });
  await new Promise((res) => proc.stdout.once("data", res));
  return { proc, url: "http://127.0.0.1:" + p + "/" };
}

const profile = mkdtempSync(join(tmpdir(), "gauze-shoot-"));
const chrome = spawn(CHROME, ["--headless=new", "--user-data-dir=" + profile, "--remote-debugging-port=0", "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--hide-scrollbars", "--mute-audio", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
const wsUrl = await new Promise((res, rej) => {
  let buf = "";
  chrome.stderr.on("data", (d) => { buf += d; const m = buf.match(/DevTools listening on (ws:\/\/\S+)/); if (m) res(m[1]); });
  setTimeout(() => rej(new Error("chrome did not start")), 15000);
});
const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener("open", r));
let id = 0;
const pending = new Map();
const listeners = [];
ws.addEventListener("message", (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); }
  else for (const l of listeners) l(m);
});
const send = (method, params, sessionId) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params: params || {}, sessionId })); });

const errors = [];
listeners.push((m) => {
  if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") errors.push(m.params.args.map((a) => a.value || a.description).join(" "));
  if (m.method === "Log.entryAdded" && m.params.entry.level === "error") errors.push(m.params.entry.text + " " + (m.params.entry.url || ""));
});

try {
  for (const [name, flags, hash, action] of LIST) {
    const srv = await mock(flags);
    try {
      for (const [size, w, h, scale, mobile] of SIZES) {
        const { targetId } = await send("Target.createTarget", { url: "about:blank" });
        const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
        await send("Runtime.enable", {}, sessionId);
        await send("Log.enable", {}, sessionId);
        await send("Page.enable", {}, sessionId);
        await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: scale, mobile }, sessionId);
        if (mobile) await send("Emulation.setTouchEmulationEnabled", { enabled: true }, sessionId);
        await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] }, sessionId);
        if (action === "setpw") {
          await send("Page.navigate", { url: srv.url + "#/setup/password" }, sessionId);
          await sleep(600);
          await send("Runtime.evaluate", { expression: "setup.password='correct horse battery'; setup.code='482913'; setup.detect=null;" }, sessionId);
          await send("Runtime.evaluate", { expression: "location.hash='" + hash + "'" }, sessionId);
          await sleep(action === "setpw" && hash.includes("check") ? 7000 : 1500);
        } else {
          await send("Page.navigate", { url: srv.url + hash }, sessionId);
          await sleep(1800);
        }
        let clip;
        if (full) {
          const m = await send("Page.getLayoutMetrics", {}, sessionId);
          const ch = Math.ceil(m.cssContentSize.height);
          clip = { x: 0, y: 0, width: w, height: Math.min(ch, 9000), scale: 1 };
        }
        const shot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: !!full, clip }, sessionId);
        if (action === "finish") await send("Runtime.evaluate", { expression: "fetch('/api/setup/finish',{method:'POST',headers:{'X-Gauze':'1','Content-Type':'application/json'},body:JSON.stringify({password:'correct horse battery',mode:'router',setup_code:window.GAUZE_CODE||''})})", awaitPromise: true }, sessionId);
        const file = join(out, prefix + name + "-" + size + (full ? "-full" : "") + ".png");
        writeFileSync(file, Buffer.from(shot.data, "base64"));
        console.log("wrote", file);
        await send("Target.closeTarget", { targetId });
      }
    } finally {
      srv.proc.kill();
    }
  }
} finally {
  ws.close();
  chrome.kill();
  await sleep(300);
  rmSync(profile, { recursive: true, force: true });
}
if (errors.length) { console.log("PAGE ERRORS:\n" + [...new Set(errors)].join("\n")); process.exitCode = 1; }
