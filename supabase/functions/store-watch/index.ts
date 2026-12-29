import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

// Runs every 30 minutes (cron store-watch). Looks up each app's live release on the App Store and Google Play and
// reports it to store_release_seen, which alerts everyone not on it yet. The first time Mahi Man for Business shows up
// in a store, every sole trader and business is told to get it. Safe to call again: a release already seen does nothing.
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

const APPS = [
  { app: "mahiman", bundle: "com.mahiman.app" },
  { app: "business", bundle: "com.mahiman.business" },
] as const;

interface Seen { version: string | null; released: string; url: string; notes: string | null }

// iPhone: Apple's public lookup gives the live version, when it went live and its store page.
async function ios(bundle: string): Promise<Seen | null> {
  const r = await fetch(`https://itunes.apple.com/lookup?bundleId=${bundle}&country=au&t=${Date.now()}`);
  if (!r.ok) return null;
  const x = (await r.json())?.results?.[0];
  if (!x?.version || !x?.currentVersionReleaseDate) return null;
  return { version: x.version, released: x.currentVersionReleaseDate, url: (x.trackViewUrl as string).split("?")[0], notes: x.releaseNotes ?? null };
}

// Android: the Play page carries the "Updated on" time and the version. Every Android release keeps 1.0.x, so the
// update time is what says a new one is live.
async function android(bundle: string): Promise<Seen | null> {
  const url = `https://play.google.com/store/apps/details?id=${bundle}`;
  const r = await fetch(`${url}&hl=en_AU&gl=AU`, { headers: { "accept-language": "en-AU" } });
  if (!r.ok) return null;
  const h = await r.text();
  const t = h.match(/"146":\[\["[^"]+",\[(\d{10}),/);
  if (!t) return null;
  const v = h.match(/\[\[\["(\d+\.\d+(?:\.\d+)?)"\]\],\[\[\[\d+\]\]/);
  return { version: v?.[1] ?? null, released: new Date(Number(t[1]) * 1000).toISOString(), url, notes: null };
}

Deno.serve(async () => {
  const out: Record<string, unknown> = {};
  for (const a of APPS) {
    for (const [platform, look] of [["ios", ios], ["android", android]] as const) {
      try {
        const s = await look(a.bundle);
        if (!s) { out[`${a.app}/${platform}`] = "not live"; continue; }
        const { data, error } = await db.rpc("store_release_seen", {
          p_app: a.app, p_platform: platform, p_version: s.version, p_released: s.released, p_url: s.url, p_notes: s.notes,
        });
        out[`${a.app}/${platform}`] = error ? `error: ${error.message}` : { ...s, notes: undefined, ...data };
      } catch (e) {
        out[`${a.app}/${platform}`] = `error: ${(e as Error).message}`;
      }
    }
  }
  return new Response(JSON.stringify(out), { headers: { "content-type": "application/json" } });
});
