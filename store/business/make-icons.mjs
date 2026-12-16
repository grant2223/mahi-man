// Mahi Man for Business app icons and Play feature graphic (Grant approved the mascot on lime, 16 Dec).
// Usage: node store/business/make-icons.mjs "$PWD" <scratch folder>, with the 1024 master at MASTER below.
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync, readFileSync } from "node:fs";
const [root, S] = process.argv.slice(2);
const MASTER = "/private/tmp/claude-501/s/764141078885/scratchpad/ss/biz-icon-1024.png";
const b64 = (p) => "data:image/png;base64," + readFileSync(p).toString("base64");
const master = b64(MASTER), cut = b64(root + "/public/mascot.png");
const font = readFileSync(root + "/node_modules/@fontsource-variable/montserrat/files/montserrat-latin-wght-normal.woff2").toString("base64");
const LIME = "#c8d93a";
const tmp = S + "/icchrome"; rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true });
const chrome = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--remote-debugging-port=9343", `--user-data-dir=${tmp}`, "--no-first-run", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
for (let i = 0; i < 50 && !ws; i++) { await sleep(200); try { const l = await fetch("http://127.0.0.1:9343/json").then((r) => r.json()); const p = l.find((t) => t.type === "page"); if (p) ws = new WebSocket(p.webSocketDebuggerUrl); } catch {} }
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let n = 0; const wait = new Map();
ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); } });
const cdp = (method, params = {}) => new Promise((res) => { const id = ++n; wait.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
await cdp("Page.enable");
await cdp("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });
async function render(html, w, h, out) {
  await cdp("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  const f = `${tmp}/p.html`; writeFileSync(f, `<!doctype html><html><head><style>@font-face{font-family:M;src:url(data:font/woff2;base64,${font}) format("woff2");font-weight:100 900}html,body{margin:0;width:${w}px;height:${h}px;overflow:hidden;background:transparent}</style></head><body>${html}</body></html>`);
  await cdp("Page.navigate", { url: "file://" + f }); await sleep(700);
  const r = await cdp("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width: w, height: h, scale: 1 } });
  writeFileSync(out, Buffer.from(r.result.data, "base64"));
}
// The mascot cut-out laid out on a 108-unit adaptive canvas: 76 wide from x 16, hair top at y 22 (4 inside the 72 mask),
// so the body runs past the mask on the left, right and bottom and no cut edge ever shows.
const fg = (px, bg) => { const u = px / 108; return `<div style="position:relative;width:${px}px;height:${px}px;${bg ? `background:${LIME};` : ""}overflow:hidden"><img src="${cut}" style="position:absolute;left:${16 * u}px;top:${22 * u}px;width:${76 * u}px"></div>`; };
const res = root + "/apps/business/android/app/src/main/res";
for (const [d, l] of [["mdpi", 48], ["hdpi", 72], ["xhdpi", 96], ["xxhdpi", 144], ["xxxhdpi", 192]]) {
  const f = l * 108 / 48 * 0.5 * (48 / 24) / 2 * 2 / 2; // foreground is 108dp: mdpi 108 ... xxxhdpi 432
  const fpx = Math.round(108 * l / 48);
  await render(`<img src="${master}" style="display:block;width:${l}px;height:${l}px">`, l, l, `${res}/mipmap-${d}/ic_launcher.png`);
  // Round legacy: the same 72-unit view as the adaptive icon, in a circle.
  const view = Math.round(l), big = l * 108 / 72;
  await render(`<div style="width:${l}px;height:${l}px;border-radius:50%;overflow:hidden;position:relative"><div style="position:absolute;left:${-18 * big / 108}px;top:${-18 * big / 108}px">${fg(big, true)}</div></div>`, l, l, `${res}/mipmap-${d}/ic_launcher_round.png`);
  await render(fg(fpx, false), fpx, fpx, `${res}/mipmap-${d}/ic_launcher_foreground.png`);
}
// iOS: the approved master as is (iOS rounds the corners). Play: 512, the master.
await render(`<img src="${master}" style="display:block;width:1024px;height:1024px">`, 1024, 1024, root + "/apps/business/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png");
mkdirSync(root + "/store/business/google-play", { recursive: true });
await render(`<img src="${master}" style="display:block;width:512px;height:512px">`, 512, 512, root + "/store/business/google-play/icon-512.png");
// Previews of the adaptive icon under the common masks: circle, squircle, rounded square.
for (const [name, rad] of [["circle", "50%"], ["squircle", "30%"], ["square", "16%"]])
  await render(`<div style="width:288px;height:288px;border-radius:${rad};overflow:hidden;position:relative"><div style="position:absolute;left:-72px;top:-72px">${fg(432, true)}</div></div>`, 288, 288, `${S}/mask-${name}.png`);
// Play feature graphic, 1024 x 500: Mahi Man's layout, on lime.
await render(`<div style="position:relative;width:1024px;height:500px;overflow:hidden;font-family:M,sans-serif;background:radial-gradient(120% 120% at 15% 0%, #e3f063 0%, #d2e34a 45%, #c2d335 100%)">
  <img src="${cut}" style="position:absolute;left:500px;top:6px;width:520px">
  <div style="position:absolute;left:76px;top:118px;width:470px">
    <div style="font-size:84px;line-height:92px;font-weight:800;letter-spacing:-1.5px;color:#101828">Mahi Man</div>
    <div style="font-size:52px;line-height:62px;font-weight:800;letter-spacing:-.5px;color:#0b6b4f">for Business</div>
    <div style="margin-top:26px;font-size:30px;line-height:40px;font-weight:600;color:#1d2939">Job leads for tradies,<br>straight to your phone.</div>
  </div></div>`, 1024, 500, root + "/store/business/google-play/feature-graphic.png");
ws.close(); chrome.kill(); await new Promise((r) => chrome.once("exit", r)); await sleep(300); rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
console.log("done");
