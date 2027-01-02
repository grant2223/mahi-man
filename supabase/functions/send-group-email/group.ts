// Mahi Man group emails (Admin, Broadcast > Email a group). Drawn here for sending (send-group-email) and in Admin for
// the preview, so what Admin sees is what arrives. The footer is the same one every Mahi Man email carries.

export type Ctx = { site: string; social?: { facebook?: string; instagram?: string; tiktok?: string; group?: string } };
const C = { emerald: "#0b6b4f", deep: "#064230", hi: "#1a9c72", lime: "#d2e34a" };
const FONT = `'Montserrat',-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif`;
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

// The footer on every Mahi Man email (Grant, 29 Dec: "where's the social media and the links?"): the lockup and the
// locked line, the store badges, the ways into the website, the socials as icons, and why they get it with email settings.
function footer(site: string, o: { badges?: string; social?: [string, string][]; group?: string; unsub?: string; why?: string; biz?: boolean }) {
  const small = `font-size:12px;line-height:18px;font-weight:400;color:#9fb5aa`;
  return `<tr><td class="px" style="padding:36px 32px 32px;${o.biz ? "background:#0b1220;background-image:radial-gradient(110% 120% at 100% 0%,#24324f 0%,#0b1220 55%,#070b14 100%)" : "background:#0a2a1e;background-image:radial-gradient(110% 120% at 100% 0%,#13704f 0%,#0a2a1e 55%,#061a12 100%)"}">
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td valign="middle"><img src="${site}/mahi-head.png" width="36" height="36" alt="" style="display:block;border:0"></td>
<td valign="middle" style="padding-left:10px;font-size:22px;font-weight:800;letter-spacing:-0.3px;color:#ffffff">Mahi Man</td></tr></table>
<div style="margin-top:14px;font-size:18px;line-height:24px;font-weight:800;color:#ffffff">${o.biz ? "Get Work On Demand" : "Get Help On Demand"}</div>
<div style="font-size:15px;line-height:22px;font-weight:600;color:${C.lime}">${o.biz ? "For sole traders and businesses" : "Make your life easier"}</div>
${o.social?.length ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:20px 0 0 -6px"><tr>${o.social.map(([n, u]) => `<td style="padding:0 6px"><a href="${esc(u)}"><img src="${site}/email/${n.toLowerCase()}.png" width="36" height="36" alt="Mahi Man on ${n}" style="display:block;border:0"></a></td>`).join("")}
${o.group ? `<td valign="middle" style="padding:0 6px 0 10px"><a href="${esc(o.group)}" style="font-size:14px;line-height:20px;font-weight:600;color:${C.lime};text-decoration:none">Join our Cairns jobs group</a></td>` : ""}</tr></table>` : ""}
${o.badges ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:20px 0 0 -5px"><tr>${o.badges}</tr></table>` : ""}
<div style="margin-top:28px;${small}">${o.why ?? "You get this email because you use Mahi Man."}</div>
<div style="margin-top:6px;${small}">${o.unsub ? `<a href="${esc(o.unsub)}" style="color:#d9e6df;text-decoration:underline">Email settings</a>&nbsp;&nbsp;&nbsp;` : ""}<a href="${site}/privacy" style="color:#d9e6df;text-decoration:underline">Privacy</a>&nbsp;&nbsp;&nbsp;<a href="${site}/terms" style="color:#d9e6df;text-decoration:underline">Terms</a></div>
<div style="margin-top:6px;${small}">Mahi Man, Cairns, Queensland</div>
</td></tr>`;
}

// The Mahi Man social pages, from settings (social_facebook, social_instagram, social_tiktok), shown as icons.
// deno-lint-ignore no-explicit-any
function socials(ctx: Ctx, d: Record<string, any>): [string, string][] {
  return ([["Facebook", ctx.social?.facebook || d.facebook], ["Instagram", ctx.social?.instagram || d.instagram], ["TikTok", ctx.social?.tiktok || d.tiktok]] as [string, string][])
    .filter(([, u]) => /^https:\/\//.test(u ?? ""));
}

// Email a group (Admin, Broadcast > Email a group). Its own design, not the alert layout: the side's colour band with the
// lockup and "Real people helping people", one short headline, a real photo, the offer as a gold card, a few short
// paragraphs of body text, and one button. Workers get the lime band and an ink button (worker screens are never emerald); people getting help get the
// emerald band and a lime button. The usual footer: socials, why they get it, email settings.
// deno-lint-ignore no-explicit-any
export function groupEmail(d: Record<string, any>, ctx: Ctx): { subject: string; html: string } {
  const site = ctx.site, M = FONT, ink = "#101828", grey = "#475467";
  const work = d.side !== "help";
  // The body is plain paragraphs (a blank line between them), read like a person wrote them.
  const paras: string[] = String(d.body ?? (Array.isArray(d.lines) ? d.lines.join("\n\n") : "")).split(/\n\s*\n/).map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, 4);
  const photo = /^[a-z0-9/_-]+\.(jpg|png)$/i.test(d.photo ?? "") ? `${site}/${d.photo}` : /^https:\/\//.test(d.photo ?? "") ? d.photo : "";
  const url = /^https:\/\//.test(d.url ?? "") ? d.url : `${site}${String(d.url ?? "/").startsWith("/") ? d.url ?? "/" : "/"}`;
  const band = work
    ? { bg: C.lime, img: `background-image:linear-gradient(160deg,#eef59a 0%,${C.lime} 55%,#b9cc2e 100%)`, on: ink, soft: "#3d4a10", btnBg: ink, btnInk: "#ffffff" }
    : { bg: C.emerald, img: `background-image:radial-gradient(120% 90% at 85% 0%,${C.hi} 0%,${C.emerald} 50%,${C.deep} 100%)`, on: "#ffffff", soft: "rgba(255,255,255,.86)", btnBg: C.lime, btnInk: ink };
  const para = (t: string) => `<p style="margin:0 0 16px;font-size:17px;line-height:27px;font-weight:400;color:#344054">${esc(t)}</p>`;
  // The offer as a designed card: gold for Premium (the Plus and Premium colour), a lit top edge, the offer in two lines.
  // For tradies (d.biz, Mahi Man for Business) Premium is the navy member card with lime, never gold (Grant, 2 Jan 2027).
  const card = d.card?.title && d.biz ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px"><tr>
<td bgcolor="#0b1220" style="padding:20px 22px;border-radius:20px;background:#0b1220;background-image:linear-gradient(140deg,#1d2a44 0%,#0b1220 60%,#070b14 100%);box-shadow:inset 0 1px 0 rgba(210,227,74,.45),0 8px 20px rgba(11,18,32,.28)">
<div style="font-size:14px;line-height:20px;font-weight:700;color:${C.lime}">Premium</div>
<div style="margin-top:2px;font-size:22px;line-height:28px;font-weight:800;letter-spacing:-0.3px;color:#ffffff">${esc(d.card.title)}</div>
${d.card.sub ? `<div style="margin-top:4px;font-size:15px;line-height:22px;font-weight:400;color:#d0d5dd">${esc(d.card.sub)}</div>` : ""}</td></tr></table>`
  : d.card?.title ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px"><tr>
<td bgcolor="#f6d98a" style="padding:20px 22px;border-radius:20px;background:#f6d98a;background-image:linear-gradient(140deg,#fff3cf 0%,#f6d98a 60%,#e9bd4c 100%);box-shadow:inset 0 1px 0 rgba(255,255,255,.8),0 8px 20px rgba(138,90,0,.18)">
<div style="font-size:22px;line-height:28px;font-weight:800;letter-spacing:-0.3px;color:#3b2a00">${esc(d.card.title)}</div>
${d.card.sub ? `<div style="margin-top:4px;font-size:15px;line-height:22px;font-weight:500;color:#6b4e10">${esc(d.card.sub)}</div>` : ""}</td></tr></table>` : "";
  const social = socials(ctx, d);
  const unsub = d.token ? `${site}/unsubscribe?t=${encodeURIComponent(d.token)}` : `${site}/`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light">
<link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>@media (max-width:520px){ .px{padding-left:22px!important;padding-right:22px!important} .h1{font-size:34px!important;line-height:40px!important} }</style></head>
<body style="margin:0;padding:0;background:#f2f4f7;font-family:${M};color:${ink};-webkit-font-smoothing:antialiased">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(paras[0] ?? d.headline)}&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f4f7"><tr><td align="center" style="padding:24px 10px 32px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;border-radius:24px;overflow:hidden;background:#ffffff;box-shadow:0 10px 30px rgba(16,24,40,.08)">
<tr><td class="px" bgcolor="${band.bg}" style="padding:28px 32px 28px;background:${band.bg};${band.img}">
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td valign="middle"><img src="${site}/mahi-head.png" width="34" height="34" alt="" style="display:block;border:0"></td>
<td valign="middle" style="padding-left:10px;font-size:20px;font-weight:800;letter-spacing:-0.3px;color:${band.on}">Mahi Man</td></tr></table>
<div style="margin-top:6px;font-size:14px;line-height:20px;font-weight:600;color:${band.soft}">Real people helping people</div>
<div class="h1" style="margin-top:30px;font-size:40px;line-height:46px;font-weight:800;letter-spacing:-1px;color:${band.on}">${esc(d.headline)}</div>
${d.first ? `<div style="margin-top:10px;font-size:17px;line-height:24px;font-weight:500;color:${band.soft}">${esc(String(d.hello ?? "Hi {first}.").replace("{first}", d.first))}</div>` : ""}
${photo ? `<img src="${esc(photo)}" width="496" alt="" style="display:block;margin-top:24px;border:0;width:100%;height:auto;max-height:260px;object-fit:cover;border-radius:18px;box-shadow:0 10px 24px rgba(16,24,40,.22)">` : ""}
</td></tr>
<tr><td class="px" style="padding:30px 32px 30px">
${card}${paras.map(para).join("")}
${d.button ? `<a href="${esc(url)}" style="display:inline-block;margin-top:8px;padding:16px 26px;border-radius:14px;background:${band.btnBg};font-size:16px;line-height:20px;font-weight:700;color:${band.btnInk};text-decoration:none">${esc(d.button)}</a>` : ""}
${d.note ? `<div style="margin-top:20px;font-size:14px;line-height:21px;font-weight:400;color:${grey}">${esc(d.note)}</div>` : ""}
</td></tr>
${footer(site, { social, group: ctx.social?.group || d.group, unsub, biz: !!d.biz, why: d.biz ? "You get this email because you quote on Mahi Man for Business." : work ? "You get this email because you work on Mahi Man." : "You get this email because you use Mahi Man." })}
</table></td></tr></table></body></html>`;
  return { subject: String(d.subject || d.headline || "News from Mahi Man"), html };
}
