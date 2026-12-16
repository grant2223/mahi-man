// Play feature graphic for Mahi Man for Business. Grant chose "Quote less. Win more." (16 Dec): render P2.
// Usage: node store/business/make-feature-graphic.mjs "$PWD" <scratch folder>; copy <scratch>/fg-P2.png to google-play/feature-graphic.png.
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync, readFileSync } from "node:fs";
const [root, S] = process.argv.slice(2);
const b64 = (p) => "data:image/png;base64," + readFileSync(p).toString("base64");
const cut = b64(root + "/public/mascot.png"), job = "data:image/jpeg;base64," + readFileSync(root + "/public/hero/plumbing.jpg").toString("base64");
const font = readFileSync(root + "/node_modules/@fontsource-variable/montserrat/files/montserrat-latin-wght-normal.woff2").toString("base64");
const tmp = S + "/fgchrome"; rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true });
const chrome = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--remote-debugging-port=9344", `--user-data-dir=${tmp}`, "--no-first-run", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
for (let i = 0; i < 50 && !ws; i++) { await sleep(200); try { const l = await fetch("http://127.0.0.1:9344/json").then((r) => r.json()); const p = l.find((t) => t.type === "page"); if (p) ws = new WebSocket(p.webSocketDebuggerUrl); } catch {} }
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let n = 0; const wait = new Map();
ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); } });
const cdp = (method, params = {}) => new Promise((res) => { const id = ++n; wait.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
await cdp("Page.enable");
async function render(html, w, h, out, scale = 1) {
  await cdp("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: scale, mobile: false });
  const f = `${tmp}/p.html`; writeFileSync(f, `<!doctype html><html><head><style>@font-face{font-family:M;src:url(data:font/woff2;base64,${font}) format("woff2");font-weight:100 900}html,body{margin:0;width:${w}px;height:${h}px;overflow:hidden}*{box-sizing:border-box}</style></head><body>${html}</body></html>`);
  await cdp("Page.navigate", { url: "file://" + f }); await sleep(800);
  const r = await cdp("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width: w, height: h, scale: 1 } });
  writeFileSync(out, Buffer.from(r.result.data, "base64"));
}
// The lead alert, as the app sends it: what a tradie actually gets.
const alert = (x, y, w = 330) => `<div style="position:absolute;left:${x}px;top:${y}px;width:${w}px;padding:14px 16px;border-radius:20px;background:#fff;
  box-shadow:0 1px 0 rgba(255,255,255,.9) inset,0 24px 48px -18px rgba(16,24,40,.45),0 4px 10px -4px rgba(16,24,40,.18);display:flex;gap:12px;align-items:center;font-family:M">
  <span style="flex:none;width:52px;height:52px;border-radius:14px;background:url(${job}) center/cover"></span>
  <span style="display:flex;flex-direction:column;gap:2px;min-width:0">
    <small style="font-size:11px;line-height:14px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#0b6b4f">New job near you</small>
    <b style="font-size:16px;line-height:20px;font-weight:700;color:#101828">Fix a leaking kitchen tap</b>
    <span style="font-size:13px;line-height:18px;color:#667085">Manunda, budget <b style="color:#0b6b4f;font-weight:700">$150 to $250</b></span>
  </span></div>`;
const mark = (c) => `<div style="display:flex;align-items:center;gap:10px;font-size:15px;line-height:20px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:${c}">
  <span style="width:28px;height:4px;border-radius:2px;background:currentColor"></span>Mahi Man for Business</div>`;
// A: lime, as approved for the icon; dark ink words; the lead alert beside the mascot.
const A = (head, sub) => `<div style="position:relative;width:1024px;height:500px;overflow:hidden;font-family:M;background:
    radial-gradient(70% 90% at 78% 40%, rgba(255,255,255,.38), transparent 60%), linear-gradient(135deg,#dcec55 0%,#c8d93a 55%,#b6c82c 100%)">
  <img src="${cut}" style="position:absolute;left:590px;top:28px;width:470px;filter:drop-shadow(0 24px 30px rgba(60,70,0,.28))">
  <div style="position:absolute;left:72px;top:66px;width:520px">
    ${mark("#0b6b4f")}
    <div style="margin-top:22px;font-size:62px;line-height:68px;font-weight:800;letter-spacing:-1.6px;color:#101828">${head}</div>
    <div style="margin-top:14px;font-size:24px;line-height:34px;font-weight:500;color:#344054">${sub}</div>
  </div>
  ${alert(72, 364)}
</div>`;
// B: Mahi Man's emerald hero on the left with white words, lime on the right for the mascot.
const B = (head, sub) => `<div style="position:relative;width:1024px;height:500px;overflow:hidden;font-family:M;background:linear-gradient(135deg,#dcec55,#c2d335)">
  <div style="position:absolute;left:0;top:0;width:610px;height:500px;background:radial-gradient(120% 90% at 0% 0%, #13805d 0%, #0b6b4f 50%, #08523c 100%);clip-path:polygon(0 0,100% 0,82% 100%,0 100%)"></div>
  <img src="${cut}" style="position:absolute;left:575px;top:28px;width:470px;filter:drop-shadow(0 24px 30px rgba(0,40,20,.35))">
  <div style="position:absolute;left:68px;top:66px;width:470px">
    ${mark("#d2e34a")}
    <div style="margin-top:22px;font-size:60px;line-height:66px;font-weight:800;letter-spacing:-1.5px;color:#fff">${head}</div>
    <div style="margin-top:14px;font-size:23px;line-height:33px;font-weight:500;color:rgba(255,255,255,.86)">${sub}</div>
  </div>
  ${alert(68, 364)}
</div>`;
const P1 = ["Skip the<br>tyre-kickers.", "See the job and the customer's budget<br>before you spend a cent."];
const P2 = ["Quote less.<br>Win more.", "Only chase the jobs worth your time.<br>The budget's right there, up front."];
const P3 = ["No more<br>quiet weeks.", "Local jobs straight to your phone,<br>whenever you've got room for more."];
await render(B(...P1), 1024, 500, S + "/fg-P1.png");
await render(B(...P2), 1024, 500, S + "/fg-P2.png");
await render(B(...P3), 1024, 500, S + "/fg-P3.png");
ws.close(); chrome.kill(); await new Promise((r) => chrome.once("exit", r)); await sleep(300); rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
console.log("done");
