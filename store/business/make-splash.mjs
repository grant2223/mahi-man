// Mahi Man Biz launch (splash) screen: brand lime, lit from the top right (Grant, 17 Dec: lime, not charcoal).
// Usage: node store/business/make-splash.mjs "$PWD" <scratch folder>. Rewrites every splash.png at its own size.
import { spawn, execSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
const [root, S] = process.argv.slice(2);
const files = execSync(`find "${root}/apps/business" -name "splash*.png" -path "*res*" -o -name "splash-2732x2732*.png"`).toString().trim().split("\n");
const tmp = S + "/spchrome"; rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true });
const chrome = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--remote-debugging-port=9344", `--user-data-dir=${tmp}`, "--no-first-run", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
for (let i = 0; i < 50 && !ws; i++) { await sleep(200); try { const l = await fetch("http://127.0.0.1:9344/json").then((r) => r.json()); const p = l.find((t) => t.type === "page"); if (p) ws = new WebSocket(p.webSocketDebuggerUrl); } catch {} }
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let n = 0; const wait = new Map();
ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); } });
const cdp = (method, params = {}) => new Promise((res) => { const id = ++n; wait.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
await cdp("Page.enable");
for (const out of files) {
  const [w, h] = execSync(`sips -g pixelWidth -g pixelHeight "${out}"`).toString().match(/\d+/g).slice(-2).map(Number);
  await cdp("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  const f = `${tmp}/p.html`;
  writeFileSync(f, `<!doctype html><html><body style="margin:0;width:${w}px;height:${h}px;background:radial-gradient(120% 90% at 85% 0%,#e4f07a 0%,#d2e34a 45%,#c3d43c 100%)"></body></html>`);
  await cdp("Page.navigate", { url: "file://" + f }); await sleep(300);
  const r = await cdp("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width: w, height: h, scale: 1 } });
  writeFileSync(out, Buffer.from(r.result.data, "base64"));
  console.log(w + "x" + h, out.replace(root + "/", ""));
}
ws.close(); chrome.kill();
