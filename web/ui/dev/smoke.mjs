// Clicks through the dashboard against the mock server in headless Chrome and fails on any
// page error or error toast.   node web/ui/dev/smoke.mjs
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function mock(port, flags) {
  const proc = spawn("python3", [join(here, "mock_server.py"), "--port", String(port), ...flags], { stdio: ["ignore", "pipe", "inherit"] });
  await new Promise((res) => proc.stdout.once("data", res));
  return proc;
}

const profile = mkdtempSync(join(tmpdir(), "gauze-smoke-"));
const chrome = spawn(CHROME, ["--headless=new", "--user-data-dir=" + profile, "--remote-debugging-port=0", "--no-first-run", "--mute-audio", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
const wsUrl = await new Promise((res) => { let b = ""; chrome.stderr.on("data", (d) => { b += d; const m = b.match(/DevTools listening on (ws:\/\/\S+)/); if (m) res(m[1]); }); });
const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener("open", r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener("message", (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result); return; }
  if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  if (m.method === "Log.entryAdded" && m.params.entry.level === "error" && !/api\/stream/.test(m.params.entry.url || "") && !/status of 4\d\d/.test(m.params.entry.text)) errors.push(m.params.entry.text + " " + (m.params.entry.url || ""));
});
const send = (method, params, sessionId) => new Promise((res, rej) => { const i = ++id; pend.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params: params || {}, sessionId })); });

let sid;
const js = async (expr) => {
  const r = await send("Runtime.evaluate", { expression: "(async () => { " + expr + " })()", awaitPromise: true, returnByValue: true }, sid);
  if (r.exceptionDetails) throw new Error(expr + " -> " + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result.value;
};
const click = (sel, i = 0) => js(`const e = document.querySelectorAll(${JSON.stringify(sel)})[${i}]; if (!e) throw new Error("no ${sel.replace(/"/g, "'")}"); e.click(); return true;`);
const text = () => js("return document.body.innerText");
const has = async (t) => { const b = await text(); if (!b.includes(t)) throw new Error("expected text: " + t); };
const noErrToast = async () => { const n = await js("return document.querySelectorAll('.toast.err').length"); if (n) throw new Error("error toast: " + await js("return document.querySelector('.toast.err').innerText")); };
const steps = [];
const step = (name, f) => steps.push([name, f]);

let failed = 0;
async function run(port, flags, list) {
  const srv = await mock(port, flags);
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  ({ sessionId: sid } = await send("Target.attachToTarget", { targetId, flatten: true }));
  await send("Runtime.enable", {}, sid); await send("Log.enable", {}, sid);
  await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false }, sid);
  await send("Page.navigate", { url: "http://127.0.0.1:" + port + "/" }, sid);
  await sleep(1200);
  for (const [name, f] of list) {
    try { await f(); await sleep(150); await noErrToast(); console.log("ok   " + name); }
    catch (e) { failed++; console.log("FAIL " + name + ": " + e.message); }
  }
  await send("Target.closeTarget", { targetId });
  srv.kill();
}

const go = async (h) => { await js(`location.hash = ${JSON.stringify(h)}`); await sleep(900); };

await run(18790, [], [
  ["home renders", async () => { await go("#/home"); await has("Your house is protected"); }],
  ["pause everyone", async () => { await click(".hero .btn.soft-amber"); await sleep(100); await click(".dialog .opt", 1); await sleep(700); await has("Protection is paused"); }],
  ["resume everyone", async () => { await click(".hero .btn.amber"); await sleep(700); await has("Your house is protected"); }],
  ["pause a profile", async () => { await click(".list .li .btn[aria-label^='Pause']"); await sleep(100); await click(".dialog .opt", 0); await sleep(600); }],
  ["family renders", async () => { await go("#/family"); await has("New devices"); }],
  ["move a device", async () => { await click(".device-chip .icon-btn"); await sleep(100); await click(".dialog .opt", 0); await sleep(700); await has("now follows"); }],
  ["profile toggles", async () => { await go("#/family/kids"); await click(".cat", 2); await sleep(500); await click(".svc", 1); await sleep(500); await has("YouTube blocked for Kids"); }],
  ["profile allow add", async () => { await js("const i = document.querySelector('.add-row input'); i.value = 'homework.example.com'; i.form.requestSubmit();"); await sleep(600); await has("Allowed homework.example.com"); }],
  ["profile bad name", async () => { await js("const i = document.querySelector('.add-row input'); i.value = 'not a site'; i.form.requestSubmit();"); await sleep(600); const n = await js("return document.querySelectorAll('.toast.err').length"); if (!n) throw new Error("no error toast for a bad name"); await js("document.querySelectorAll('.toast.err').forEach(t => t.remove())"); }],
  ["schedule day toggle", async () => { await click(".day", 0); await sleep(500); }],
  ["devices renders", async () => { await go("#/devices"); await has("Devices"); }],
  ["rename device", async () => { await js("const i = document.querySelector('.name-input'); i.value = 'Renamed thing'; i.dispatchEvent(new Event('change'));"); await sleep(600); await has("Renamed to Renamed thing"); }],
  ["activity live", async () => { await go("#/activity"); await sleep(2500); const n = await js("return document.querySelectorAll('.q').length"); if (n < 5) throw new Error("only " + n + " rows"); }],
  ["allow from activity", async () => { await js("document.querySelector('.filters .seg-ctl button:nth-child(2)').click()"); await sleep(800); await click(".q .btn.soft"); await sleep(100); await click(".dialog .opt", 0); await sleep(600); await has("Allowed"); }],
  ["house renders", async () => { await go("#/house"); await has("checks in with"); }],
  ["report renders", async () => { await go("#/report"); await has("The week in a nutshell"); }],
  ["report week grid", async () => { const n = await js("return document.querySelectorAll('.heat.wk .h').length"); if (n !== 168) throw new Error(n + " cells"); await js("const s = document.querySelector('select[aria-label=\\'Whose week\\']'); s.value = s.options[1].value; s.dispatchEvent(new Event('change'))"); }],
  ["409 retried silently", async () => { await go("#/settings"); await js("await fetch('/api/dev/conflict?n=1')"); await click(".radio-card", 1); await sleep(700); await has("Gauze now keeps"); }],
  ["409 twice refreshes", async () => { await js("await fetch('/api/dev/conflict?n=2')"); await click(".radio-card", 0); await sleep(700); await has("Someone else changed this"); await js("document.querySelectorAll('.toast.err').forEach(t => t.remove())"); }],
  ["settings log mode", async () => { await go("#/settings"); await click(".radio-card", 0); await sleep(600); await has("Gauze now keeps"); }],
  ["settings check", async () => { await js("const i = document.querySelector('input[aria-label=\"Website to check\"]'); i.value = 'tiktok.com'; i.form.requestSubmit();"); await sleep(600); await has("Blocked"); }],
  ["activity with counts only", async () => { await go("#/activity"); await has("keep counts only"); }],
  ["sign out", async () => { await go("#/settings"); await js("[...document.querySelectorAll('button')].find(b => b.innerText.includes('Sign out')).click()"); await sleep(600); await has("Welcome back"); }],
  ["sign in wrong", async () => { await js("document.querySelector('#pw').value = 'nope'; document.querySelector('.login form').requestSubmit();"); await sleep(500); await has("isn't right"); }],
  ["sign in", async () => { await js("document.querySelector('#pw').value = 'gauze-demo'; document.querySelector('.login form').requestSubmit();"); await sleep(1200); await has("How Gauze protects"); }],
]);

await run(18792, ["--password-reset"], [
  ["reset page", async () => { await has("Choose a new password"); await has("Setup code"); }],
  ["reset wrong code", async () => { await js("const f = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input')); }; f('r-code', '111111'); f('r-pw', 'a new long password'); f('r-pw2', 'a new long password'); document.querySelector('.wizard form').requestSubmit();"); await sleep(600); await has("setup code isn't right"); }],
  ["reset right code", async () => { await js("const e = document.getElementById('r-code'); e.value = '482913'; e.dispatchEvent(new Event('input')); document.querySelector('.wizard form').requestSubmit();"); await sleep(1500); await has("Your house is protected"); }],
]);

await run(18791, ["--setup"], [
  ["wizard welcome", async () => { await has("Let's look after"); await js("[...document.querySelectorAll('.wizard .btn.primary')][0].click()"); await sleep(400); }],
  ["wizard password", async () => { await sleep(300); await js("const c = document.getElementById('s-code'); c.value = '482913'; c.dispatchEvent(new Event('input')); for (const id of ['s-pw','s-pw2']) { const e = document.getElementById(id); e.value = 'correct horse battery'; e.dispatchEvent(new Event('input')); } document.querySelector('.wizard form').requestSubmit();"); await sleep(800); await has("Connect your house"); }],
  ["wizard modes", async () => { await click(".choice", 1); await has("Experimental"); await click(".choice", 2); await has("iPhone or iPad"); await click(".choice", 0); await click(".nav-row .btn.primary"); await sleep(3500); await has("We've seen"); }],
  ["wizard family", async () => { await click(".nav-row .btn.primary"); await sleep(1200); await has("Who's who"); await js("const s = document.querySelector('.setup-dev select'); if (s) { s.value = 'kids'; s.dispatchEvent(new Event('change')); }"); }],
  ["wizard finish", async () => { await js("[...document.querySelectorAll('.nav-row .btn.primary')].pop().click()"); await sleep(1200); await has("Go to the dashboard"); await click(".center-card .btn.primary"); await sleep(1500); await has("Your house is protected"); }],
]);

ws.close(); chrome.kill(); await sleep(300); rmSync(profile, { recursive: true, force: true });
if (errors.length) { console.log("PAGE ERRORS:\n" + [...new Set(errors)].join("\n")); failed++; }
console.log(failed ? failed + " failed" : "all passed");
process.exitCode = failed ? 1 : 0;
