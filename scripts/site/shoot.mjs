// Full-page screenshots of a page at desktop and phone sizes, in a throwaway headless Chrome.
//   node scripts/site/shoot.mjs URL OUT_PREFIX      -> OUT_PREFIX-desktop.png, OUT_PREFIX-phone.png
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [url, prefix] = process.argv.slice(2);
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const profile = mkdtempSync(join(tmpdir(), "gauze-site-"));
const chrome = spawn(CHROME, ["--headless=new", "--user-data-dir=" + profile, "--remote-debugging-port=0", "--no-first-run", "--mute-audio", "--hide-scrollbars", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
const wsUrl = await new Promise((res) => { let b = ""; chrome.stderr.on("data", (d) => { b += d; const m = b.match(/DevTools listening on (ws:\/\/\S+)/); if (m) res(m[1]); }); });
const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener("open", r));
let id = 0; const pend = new Map();
ws.addEventListener("message", (ev) => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m.result || m.error); pend.delete(m.id); } });
const send = (method, params, sessionId) => new Promise((res) => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params: params || {}, sessionId })); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

for (const [name, w, hgt, scale, mobile] of [["desktop", 1440, 900, 1, false], ["phone", 390, 844, 2, true]]) {
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  await send("Emulation.setDeviceMetricsOverride", { width: w, height: hgt, deviceScaleFactor: scale, mobile }, sessionId);
  await send("Page.navigate", { url }, sessionId);
  await sleep(800);
  // Load lazy images and keep the sticky header at the top for a full-page capture.
  await send("Runtime.evaluate", { expression: "document.querySelectorAll('img[loading=lazy]').forEach(i => i.loading = 'eager'); const t = document.querySelector('.top'); if (t) t.style.position = 'static';" }, sessionId);
  await sleep(1200);
  const r = await send("Runtime.evaluate", { expression: "JSON.stringify([document.documentElement.scrollHeight, document.documentElement.scrollWidth])", returnByValue: true }, sessionId);
  const [fullH, fullW] = JSON.parse(r.result.value);
  if (fullW > w) console.log(name + ": page is " + fullW + "px wide, wider than " + w);
  const shot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width: w, height: fullH, scale: 1 } }, sessionId);
  writeFileSync(prefix + "-" + name + ".png", Buffer.from(shot.data, "base64"));
  console.log("wrote " + prefix + "-" + name + ".png (" + w + "x" + fullH + ")");
  await send("Target.closeTarget", { targetId });
}
ws.close(); chrome.kill(); await sleep(300); rmSync(profile, { recursive: true, force: true });
