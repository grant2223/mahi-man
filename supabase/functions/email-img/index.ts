// Mahi Man email pictures: the app's bare line icons as PNGs, for emails (email apps can't show SVG).
// /email-img/<icon>-<colour>.png, for example id-em.png (emerald) or camera-ink.png (dark). Public, cached for a year.
import { initWasm, Resvg } from "npm:@resvg/resvg-wasm@2.6.2";

const P: Record<string, string> = {
  camera: "<path d='M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z'/><circle cx='12' cy='13' r='3'/>",
  id: "<path d='M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z'/><path d='m9 12 2 2 4-4'/>",
  skills: "<path d='M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z'/>",
  pay: "<path d='M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1'/><path d='M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4'/>",
  star: "<path d='M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z'/>",
  clock: "<circle cx='12' cy='12' r='10'/><path d='M12 6v6l4 2'/>",
  chat: "<path d='M7.9 20A9 9 0 1 0 4 16.1L2 22Z'/>",
};
const COL: Record<string, string> = { em: "#0b6b4f", ink: "#101828" };

let ready: Promise<void> | null = null;
const cache = new Map<string, Uint8Array>();

Deno.serve(async (req) => {
  const m = (new URL(req.url).pathname.split("/").pop() ?? "").match(/^([a-z]+)-([a-z]+)\.png$/);
  if (!m || !P[m[1]] || !COL[m[2]]) return new Response("Not found", { status: 404 });
  const key = `${m[1]}-${m[2]}`;
  let png = cache.get(key);
  if (!png) {
    ready ??= initWasm(fetch("https://unpkg.com/@resvg/resvg-wasm@2.6.2/index_bg.wasm"));
    await ready;
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='96' height='96' viewBox='0 0 24 24' fill='none' stroke='${COL[m[2]]}' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'>${P[m[1]]}</svg>`;
    png = new Resvg(svg, { fitTo: { mode: "width", value: 96 } }).render().asPng();
    cache.set(key, png);
  }
  return new Response(png, { headers: { "content-type": "image/png", "cache-control": "public, max-age=31536000, immutable", "access-control-allow-origin": "*" } });
});
