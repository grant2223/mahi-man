// Store screenshots for Mahi Man for Business, from the real Business app on the dev server.
// Usage (dev server running on :5183, a test tradie account, its password never in the repo):
//   SHOT_EMAIL=admin+pwtest@findfitpeople.com SHOT_PASSWORD=... node store/business/make-shots.mjs
// It signs in as the test account, opens each screen at iPhone size with the dev sample leads (?demo=1),
// captures it at 3x, then frames it: green background, headline with a gold first word, one line under it,
// the screen in a phone frame (iPhone for Apple 6.9" and 6.3", Android for Google Play).
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const APP = process.env.SHOT_URL ?? "http://localhost:5183";
const SB_URL = "https://srcbzszaiorjztprleux.supabase.co";
const SB_KEY = "sb_publishable_-Nuit5iYnfhztQZYu3KwvQ_wc68_Rh-";
const email = process.env.SHOT_EMAIL, password = process.env.SHOT_PASSWORD;
if (!email || !password) throw new Error("Set SHOT_EMAIL and SHOT_PASSWORD (a test account).");

// The screens, in store order. Headlines: short, gold first word, one plain line under.
const SHOTS = [
  { id: "01-leads", path: "/leads", gold: "Leads", rest: " near you", line: "New jobs in your trade and area, as soon as they're posted." },
  { id: "02-lead", path: "/leads", open: "Fix a leaking kitchen tap", gold: "See", rest: " the whole job", line: "Photos, the customer's price range and when they need it." },
  { id: "03-get", path: "/leads", open: "Fix a leaking kitchen tap", clicks: ["Get this lead, $20"], only: "android", gold: "Get", rest: " the lead", line: "Pay only for the jobs you want. No contracts." },
  { id: "04-customer", path: "/leads", open: "Fix a leaking kitchen tap", clicks: ["Get this lead, $20", "Get the lead"], gold: "Call", rest: " the customer", line: "Their name, phone and address, straight away. Visit and quote your way." },
  { id: "05-customers", path: "/quotes", gold: "Every", rest: " customer", line: "Everyone whose lead you got, ready to call back." },
  { id: "06-profile", path: "/profile", gold: "Your", rest: " business", line: "Your page, your area, your licences and your numbers." },
  // Play only (03 and 07): the App Store set never shows a pay screen (Apple 3.1.1 and 3.1.3).
  { id: "07-credit", path: "/credit", only: "android", gold: "Top up", rest: " your credit", line: "Each lead comes off it. Or go Premium and pay no lead fees." },
];

const SIZES = [
  { dir: "apple/screenshots-6.9", w: 1320, h: 2868, frame: "iphone" },
  { dir: "apple/screenshots-6.3", w: 1206, h: 2622, frame: "iphone" },
  { dir: "google-play/screenshots", w: 1320, h: 2640, frame: "android" },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Sign in through Supabase Auth, the same session the app stores.
const tok = await fetch(`${SB_URL}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: SB_KEY, "content-type": "application/json" }, body: JSON.stringify({ email, password }) }).then((r) => r.json());
if (!tok.access_token) throw new Error("Sign-in failed: " + JSON.stringify(tok).slice(0, 200));
const session = JSON.stringify({ ...tok, expires_at: Math.floor(Date.now() / 1000) + tok.expires_in });

// Headless Chrome over the DevTools protocol (no extra packages).
const tmp = join(root, ".shots-tmp");
rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true });
const chrome = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ["--headless=new", "--remote-debugging-port=9339", `--user-data-dir=${join(tmp, "profile")}`, "--hide-scrollbars", "--no-first-run", "about:blank"], { stdio: "ignore" });
let ws;
for (let i = 0; i < 50 && !ws; i++) {
  await sleep(200);
  try { const list = await fetch("http://127.0.0.1:9339/json").then((r) => r.json()); const pg = list.find((t) => t.type === "page"); if (pg) ws = new WebSocket(pg.webSocketDebuggerUrl); } catch { /* not up yet */ }
}
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let n = 0; const wait = new Map();
ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); } });
const cdp = (method, params = {}) => new Promise((res, rej) => { const id = ++n; wait.set(id, (m) => (m.error ? rej(new Error(method + ": " + m.error.message)) : res(m.result))); ws.send(JSON.stringify({ id, method, params })); });
const js = async (expr) => (await cdp("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true })).result.value;
const go = async (url) => { await cdp("Page.navigate", { url }); await sleep(3500); };
const shot = async () => Buffer.from((await cdp("Page.captureScreenshot", { format: "png" })).data, "base64");

await cdp("Page.enable"); await cdp("Runtime.enable");

// 1. The real screens at iPhone size (430 x 932 points, 3x).
await cdp("Emulation.setDeviceMetricsOverride", { width: 430, height: 932, deviceScaleFactor: 3, mobile: true });
await go(APP + "/");
await js(`localStorage.setItem("sb-srcbzszaiorjztprleux-auth-token", ${JSON.stringify(session)}); localStorage.setItem("mm-app", "business"); localStorage.setItem("mm-demo", "1"); true`);
const raw = {};
for (const s of SHOTS) {
  await go(APP + s.path + "?demo=1");
  if (s.open) { await js(`[...document.querySelectorAll("b,h3,span,div")].find(e => e.textContent.trim() === ${JSON.stringify(s.open)})?.click(); true`); await sleep(1500); }
  for (const c of s.clicks ?? []) { await js(`[...document.querySelectorAll("button")].filter(b => b.textContent.trim() === ${JSON.stringify(c)}).pop()?.click(); true`); await sleep(1500); }
  if (s.price) {
    await js(`(() => { const i = document.querySelector('input[inputmode="decimal"], input[inputmode="numeric"]'); if (!i) return false; const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(i, ${JSON.stringify(s.price)}); i.dispatchEvent(new Event("input", { bubbles: true })); i.blur(); return true; })()`);
    await sleep(800);
  }
  if (s.scrollTo) { await js(`(() => { const el = [...document.querySelectorAll("*")].find(e => e.children.length === 0 && e.textContent.trim() === ${JSON.stringify(s.scrollTo)}); const sc = el?.closest(".screen-body, .app, main") ?? document.scrollingElement; el?.scrollIntoView({ block: "center" }); return !!el; })()`); await sleep(800); }
  raw[s.id] = await shot();
  writeFileSync(join(tmp, s.id + ".png"), raw[s.id]);
}

// 2. Frame each screen for each store size.
const font = readFileSync(join(root, "node_modules/@fontsource-variable/montserrat/files/montserrat-latin-wght-normal.woff2")).toString("base64");
const page = (s, z) => {
  const k = z.w / 1320; // everything is drawn for 1320 wide, then scaled
  const W = 1320, H = z.h / k;
  const img = raw[s.id].toString("base64");
  const ios = z.frame === "iphone";
  const phoneW = ios ? 980 : 900, bezel = 24, screenW = phoneW - bezel * 2, radius = ios ? 140 : 100, top = ios ? 590 : 560;
  const bar = `<div class="sb"><b>9:41</b>${ios ? '<i class="island"></i>' : '<i class="hole"></i>'}<span class="ic"><svg width="54" height="30" viewBox="0 0 18 10"><rect x="0" y="7" width="3" height="3" rx="1"/><rect x="5" y="5" width="3" height="5" rx="1"/><rect x="10" y="2.5" width="3" height="7.5" rx="1"/><rect x="15" y="0" width="3" height="10" rx="1"/></svg><svg width="70" height="34" viewBox="0 0 26 12"><rect x=".75" y=".75" width="21.5" height="10.5" rx="3" fill="none" stroke="#101828" stroke-width="1.5"/><rect x="2.5" y="2.5" width="18" height="7" rx="1.6"/><rect x="23.5" y="4" width="2" height="4" rx="1"/></svg></span></div>`;
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  @font-face { font-family: M; src: url(data:font/woff2;base64,${font}) format("woff2"); font-weight: 100 900; }
  html, body { margin: 0; width: ${z.w}px; height: ${z.h}px; overflow: hidden; }
  .c { width: ${W}px; height: ${H}px; transform: scale(${k}); transform-origin: 0 0; position: relative; overflow: hidden;
    background: radial-gradient(120% 60% at 85% 0%, #13805d 0%, #0b6b4f 45%, #08523c 100%); font-family: M, sans-serif; }
  .c::after { content: ""; position: absolute; left: -260px; top: 520px; width: 760px; height: 760px; border-radius: 50%; background: radial-gradient(circle, rgba(210,227,74,.16), transparent 70%); }
  h1 { position: absolute; left: 0; right: 0; top: 170px; margin: 0; text-align: center; font-size: 104px; line-height: 120px; font-weight: 800; letter-spacing: -2px; color: #fff; }
  h1 em { font-style: normal; color: #f5c518; }
  p { position: absolute; left: 130px; right: 130px; top: 330px; margin: 0; text-align: center; font-size: 50px; line-height: 70px; font-weight: 400; color: rgba(255,255,255,.88); }
  .ph { position: absolute; z-index: 1; left: ${(W - phoneW) / 2}px; top: ${top}px; width: ${phoneW}px; border-radius: ${radius}px; background: #1d2124; padding: ${bezel}px; box-sizing: border-box;
    box-shadow: 0 0 0 4px #2c3135 inset, 0 40px 90px -30px rgba(0,0,0,.55); }
  .sc { width: ${screenW}px; border-radius: ${radius - bezel}px; overflow: hidden; background: #fff; }
  .sb { position: relative; height: 130px; display: flex; align-items: center; justify-content: space-between; padding: 18px 86px 0 108px; box-sizing: border-box; }
  .sb b { font-size: 46px; font-weight: 600; color: #101828; }
  .sb .ic { display: flex; gap: 14px; align-items: center; fill: #101828; }
  .island { position: absolute; left: 50%; top: 26px; width: 300px; height: 88px; margin-left: -150px; border-radius: 44px; background: #000; }
  .hole { position: absolute; left: 50%; top: 44px; width: 44px; height: 44px; margin-left: -22px; border-radius: 50%; background: #000; }
  .sc img { display: block; width: ${screenW}px; }
  </style></head><body><div class="c"><h1><em>${s.gold}</em>${s.rest}</h1><p>${s.line}</p><div class="ph"><div class="sc">${bar}<img src="data:image/png;base64,${img}"></div></div></div></body></html>`;
};
for (const z of SIZES) {
  const out = join(here, z.dir); mkdirSync(out, { recursive: true });
  await cdp("Emulation.setDeviceMetricsOverride", { width: z.w, height: z.h, deviceScaleFactor: 1, mobile: false });
  for (const s of SHOTS.filter((x) => !x.only || x.only === z.frame)) {
    const f = join(tmp, `${z.frame}-${z.w}-${s.id}.html`);
    writeFileSync(f, page(s, z));
    await go("file://" + f);
    writeFileSync(join(out, s.id + ".png"), await shot());
  }
}
ws.close(); chrome.kill();
await new Promise((r) => chrome.once("exit", r));
await sleep(500);
rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
console.log("Done:", SIZES.map((z) => `store/business/${z.dir}`).join(", "));
