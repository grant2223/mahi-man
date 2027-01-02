// Mahi Man: sends the group emails written in Admin (public.group_email_outbox) through Resend.
// Runs when emails are queued, and every 15 minutes for anything still waiting. Same sender and secret as send-email.
import { createClient } from "npm:@supabase/supabase-js@2";
import { groupEmail, type Ctx } from "./group.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const KEY = Deno.env.get("RESEND_API_KEY");
const FROM = "Mahi Man <noreply@mahiman.app>";
const REPLY_TO = Deno.env.get("EMAIL_REPLY_TO") || "hello@mahiman.app";
const SITE = Deno.env.get("SITE_URL") ?? "https://mahiman.app";
const json = (o: unknown) => new Response(JSON.stringify(o), { headers: { "content-type": "application/json" } });

Deno.serve(async () => {
  if (!KEY) return json({ waiting: "RESEND_API_KEY not set" });
  const { data: queue } = await db.from("group_email_outbox").select("*").is("sent_at", null).lt("tries", 5).order("id").limit(100);
  if (!queue?.length) return json({ sent: 0 });
  const { data: st } = await db.from("settings").select("key,value").in("key", ["social_facebook", "social_instagram", "social_tiktok", "social_group"]);
  const s = Object.fromEntries((st ?? []).map((r: { key: string; value: string }) => [r.key, r.value ?? ""]));
  const ctx: Ctx = { site: SITE, social: { facebook: s.social_facebook, instagram: s.social_instagram, tiktok: s.social_tiktok, group: s.social_group } };
  let sent = 0;
  for (const q of queue) {
    // Claim it first, so two runs never send the same email.
    const { data: claimed } = await db.from("group_email_outbox").update({ sent_at: new Date().toISOString(), tries: q.tries + 1 }).eq("id", q.id).is("sent_at", null).select("id");
    if (!claimed?.length) continue;
    try {
      const d = q.data ?? {};
      const { subject, html } = groupEmail(d, ctx);
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { authorization: `Bearer ${KEY}`, "content-type": "application/json" },
        body: JSON.stringify({ from: FROM, to: [q.to_email], reply_to: REPLY_TO, subject, html,
          ...(d.token ? { headers: { "List-Unsubscribe": `<${SITE}/unsubscribe?t=${d.token}>` } } : {}) }),
      });
      const text = await r.text();
      if (!r.ok) throw new Error(`${r.status} ${text}`.slice(0, 300));
      await db.from("group_email_outbox").update({ result: "sent" }).eq("id", q.id);
      sent++;
    } catch (e) {
      await db.from("group_email_outbox").update({ sent_at: null, result: String(e instanceof Error ? e.message : e).slice(0, 300) }).eq("id", q.id);
    }
  }
  return json({ sent });
});
