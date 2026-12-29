// Mahi Man emails. One layout for all of them: an emerald header with the mascot and the one thing the email is about,
// a short white body with a single clear button, and a plain footer. Invoices and receipts are PDFs attached to the
// email; the email itself only says what's attached, what's owed and how to pay.

export type Pay = { gst?: string; trading_name?: string; legal_name?: string; abn?: string; payid?: string; bsb?: string; account?: string; account_name?: string };
export type Ctx = { site: string; pay: Pay; testflight?: string; play?: string; appStore?: string };

const C = { emerald: "#0b6b4f", deep: "#064230", hi: "#1a9c72", lime: "#d2e34a", ink: "#2a2d32", body: "#4a4f4c", muted: "#6f7873", ground: "#edf1ef", line: "#e1e8e4" };
const FONT = `'Bricolage Grotesque',-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif`;

export const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
export const money = (c: number) => `$${(c / 100).toFixed(2)}`;
// Bank details the way people read them: BSB 084-472, ABN 17 640 157 811.
export const fmtBsb = (v?: string) => { const d = (v ?? "").replace(/\D/g, ""); return d.length === 6 ? `${d.slice(0, 3)}-${d.slice(3)}` : v; };
export const fmtAbn = (v?: string) => { const d = (v ?? "").replace(/\D/g, ""); return d.length === 11 ? `${d.slice(0, 2)} ${d.slice(2, 5)} ${d.slice(5, 8)} ${d.slice(8)}` : v; };

type Hero = { eyebrow?: string; title: string; sub?: string; mascot?: boolean };

function layout(ctx: Ctx, preheader: string, hero: Hero, body: string) {
  const { site } = ctx;
  const apple = ctx.appStore ? { href: ctx.appStore, img: "app-store", w: 153 } : ctx.testflight ? { href: ctx.testflight, img: "testflight", w: 138 } : null;
  const badge = (b: { href: string; img: string; w: number }, alt: string) =>
    `<a href="${esc(b.href)}" style="display:inline-block;text-decoration:none"><img src="${site}/email/${b.img}.png" width="${b.w}" height="44" alt="${alt}" style="display:block;border:0"></a>`;
  const badges = [apple && badge(apple, "Get Mahi Man on iPhone"), ctx.play && badge({ href: ctx.play, img: "google-play", w: 155 }, "Get Mahi Man on Google Play")].filter(Boolean)
    .map((h) => `<td style="padding:0 10px 0 0">${h}</td>`).join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light">
<link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,300;12..96,400;12..96,500;12..96,600&display=swap" rel="stylesheet">
<style>
@media (max-width:520px){ .px{padding-left:22px!important;padding-right:22px!important} .h1{font-size:30px!important} .mas{width:112px!important} .stack{display:block!important;width:100%!important;padding-left:0!important;padding-right:0!important} .stack + .stack{padding-top:12px!important} }
a{color:${C.emerald}}
</style></head>
<body style="margin:0;padding:0;background:${C.ground};font-family:${FONT};color:${C.ink};-webkit-font-smoothing:antialiased">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader)}&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.ground}"><tr><td align="center" style="padding:28px 12px 36px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="background:${C.emerald};background-image:radial-gradient(120% 90% at 85% 0%,${C.hi} 0%,${C.emerald} 50%,${C.deep} 100%);border-radius:4px 4px 0 0;overflow:hidden">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td class="px" valign="top" style="padding:24px 0 30px 32px">
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td valign="middle"><img src="${site}/mahi-head.png" width="30" height="30" alt="" style="display:block;border:0"></td>
<td valign="middle" style="padding-left:9px;font-size:17px;font-weight:600;color:#ffffff;letter-spacing:-0.2px">Mahi Man</td></tr></table>
${hero.eyebrow ? `<div style="margin:34px 0 8px;font-size:14px;font-weight:500;color:${C.lime}">${esc(hero.eyebrow)}</div>` : `<div style="height:34px;line-height:34px">&nbsp;</div>`}
<div class="h1" style="font-size:36px;line-height:1.08;font-weight:600;letter-spacing:-0.9px;color:#ffffff">${hero.title}</div>
${hero.sub ? `<div style="margin-top:12px;font-size:16px;line-height:1.45;font-weight:300;color:rgba(255,255,255,0.88)">${hero.sub}</div>` : ""}
</td>
${hero.mascot ? `<td valign="bottom" align="right" width="150" style="padding:18px 0 0 6px"><img class="mas" src="${site}/mascot.png" width="150" alt="" style="display:block;border:0;width:150px;height:auto"></td>` : `<td width="32"></td>`}
</tr></table></td></tr>
<tr><td class="px" style="background:#ffffff;padding:30px 32px 32px;border-radius:0 0 4px 4px">${body}</td></tr>
<tr><td class="px" style="padding:26px 32px 0">
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td valign="middle"><img src="${site}/mahi-head.png" width="26" height="26" alt="" style="display:block;border:0"></td>
<td valign="middle" style="padding-left:8px;font-size:16px;font-weight:600;color:${C.ink};letter-spacing:-0.2px">Mahi Man</td></tr></table>
<div style="margin:6px 0 16px;font-size:14px;font-weight:300;color:${C.muted}">Get Help On Demand. Make your life easier.</div>
${badges ? `<table role="presentation" cellpadding="0" cellspacing="0"><tr>${badges}</tr></table>` : ""}
</td></tr>
</table></td></tr></table></body></html>`;
}

// Pieces
const p = (t: string, extra = "") => `<p style="margin:0 0 16px;font-size:16px;line-height:1.55;font-weight:300;color:${C.body};${extra}">${t}</p>`;
const btn = (href: string, label: string, kind: "primary" | "quiet" = "primary") =>
  `<a href="${esc(href)}" style="display:inline-block;padding:15px 24px;border-radius:4px;font-size:16px;font-weight:500;line-height:1;text-decoration:none;${kind === "primary" ? `background:${C.emerald};color:#ffffff` : `background:${C.ground};color:${C.ink}`}">${label}</a>`;
const fallback = (href: string) => `<p style="margin:14px 0 0;font-size:13px;line-height:1.5;font-weight:300;color:${C.muted}">Button not working? Open <a href="${esc(href)}" style="color:${C.emerald};word-break:break-all">${esc(href.replace(/^https?:\/\//, ""))}</a></p>`;
const rule = `<div style="height:1px;background:${C.line};margin:26px 0 22px;line-height:1px">&nbsp;</div>`;
const h2 = (t: string) => `<div style="margin:0 0 12px;font-size:19px;font-weight:600;letter-spacing:-0.3px;color:${C.ink}">${t}</div>`;
// Label and value rows, values right-aligned so they line up like a statement.
const rows = (r: [string, string | undefined, boolean?][]) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${r.filter(([, v]) => v).map(([k, v, strong]) =>
  `<tr><td style="padding:9px 0;font-size:15px;font-weight:300;color:${C.muted};border-bottom:1px solid ${C.line}">${k}</td><td align="right" style="padding:9px 0;font-size:${strong ? 17 : 15}px;font-weight:${strong ? 600 : 400};color:${C.ink};border-bottom:1px solid ${C.line}">${esc(v)}</td></tr>`).join("")}</table>`;
function payBlock(pay: Pay, ref: string) {
  return h2("Pay by bank transfer") + rows([["Account name", pay.account_name || pay.trading_name], ["BSB", fmtBsb(pay.bsb)], ["Account number", pay.account], ["Reference", ref, true]])
    + `<p style="margin:12px 0 0;font-size:14px;line-height:1.5;font-weight:300;color:${C.muted}">Use the reference so we can match your payment.</p>`;
}
const pdfNote = (name: string) => `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 22px"><tr>
<td valign="middle" style="padding-right:12px"><svg width="22" height="26" viewBox="0 0 22 26"><path d="M2 1h12l6 6v17a1 1 0 0 1-1 1H2a1 1 0 0 1-1-1V2a1 1 0 0 1 1-1z" fill="none" stroke="${C.emerald}" stroke-width="1.8"/><path d="M14 1v6h6" fill="none" stroke="${C.emerald}" stroke-width="1.8"/></svg></td>
<td valign="middle" style="font-size:15px;font-weight:400;color:${C.ink}">${esc(name)}<div style="font-size:13px;font-weight:300;color:${C.muted}">Attached to this email</div></td></tr></table>`;

// deno-lint-ignore no-explicit-any
export function render(kind: string, d: Record<string, any>, ctx: Ctx): { subject: string; html: string } {
  const first = esc(d.first ?? "there");
  const site = ctx.site;

  if (kind === "login_code") {
    // Supabase Auth's "Magic link / OTP" template. d.code is {{ .Token }} there.
    const body = `<div style="margin:0 0 22px;padding:22px 0;background:${C.ground};border-radius:4px;text-align:center;font-size:42px;line-height:1;font-weight:600;letter-spacing:10px;color:${C.ink}">${esc(d.code)}</div>`
      + p("Type this code into Mahi Man to sign in. It works for one hour.")
      + p(`Didn't ask for it? You can ignore this email. Nobody can get into your account without the code.`, `font-size:14px;color:${C.muted};margin:0`);
    return { subject: `${d.code} is your Mahi Man code`, html: layout(ctx, `${d.code} is your code. It works for one hour.`, { eyebrow: "Sign in", title: "Your code" }, body) };
  }

  if (kind === "launch_welcome") {
    const ios = ctx.appStore || d.link || ctx.testflight || `${site}/get`;
    const body = p("You're in. Post a job and people who are free nearby say they're keen, or pick up work near you.")
      + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 6px"><tr>
<td class="stack" valign="top" width="50%" style="padding-right:6px">${btn(ios, "Get it on iPhone")}</td>
${ctx.play ? `<td class="stack" valign="top" width="50%" style="padding-left:6px">${btn(ctx.play, "Get it on Android", "quiet")}</td>` : ""}
</tr></table>`
      + (ctx.appStore ? "" : `<p style="margin:12px 0 0;font-size:14px;line-height:1.5;font-weight:300;color:${C.muted}">On iPhone the app opens in TestFlight, Apple's app for early access. Tap Accept, then Install.</p>`)
      + rule
      + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td class="stack" valign="top" width="50%" style="padding-right:14px">${h2("Need a hand?")}<div style="font-size:15px;line-height:1.55;font-weight:300;color:${C.body}">Post the job with a photo. Pick from the people who are keen, see them on the way, and pay them when it's done.</div></td>
<td class="stack" valign="top" width="50%" style="padding-left:14px">${h2("Want work?")}<div style="font-size:15px;line-height:1.55;font-weight:300;color:${C.body}">Go online and jobs near you buzz your phone. Say you're keen, do the job, get paid straight to your account.</div></td>
</tr></table>`;
    return { subject: `You're in, ${d.first ?? ""}. Get Mahi Man`.replace(" ,", ","), html: layout(ctx, "Get Help On Demand. Get the app.", { eyebrow: "Welcome to Mahi Man", title: `You're in, ${first}.`, sub: "Get Help On Demand. Make your life easier.", mascot: true }, body) };
  }

  if (kind === "invoice") {
    const total = Number(d.total_cents), n = (d.lines ?? []).length;
    const body = pdfNote(`Invoice ${d.number}.pdf`)
      + p(d.intro ? `Hi ${first}, ${esc(d.intro)} Your invoice is attached.` : `Hi ${first}, here are your booking fees for ${n} job${n === 1 ? "" : "s"}. Your invoice is attached.`)
      + `<div style="margin:4px 0 26px">${btn(d.link ? `${site}${d.link}` : `${site}/invoice/${d.id ?? ""}`, "View and pay")}</div>`
      + payBlock(ctx.pay, d.number);
    return { subject: `Invoice ${d.number}: ${money(total)} due ${d.due}`, html: layout(ctx, `${money(total)} due ${d.due}. Your invoice is attached.`, { eyebrow: `Invoice ${esc(d.number)}`, title: `${money(total)}<br><span style="color:${C.lime}">due ${esc(d.due)}</span>` }, body) };
  }

  if (kind === "invoice_reminder") {
    const total = Number(d.total_cents);
    const body = pdfNote(`Invoice ${d.number}.pdf`)
      + p(d.intro ? `Hi ${first}, ${esc(d.intro)}` : `Hi ${first}, we haven't seen this payment yet. Pay by <b style="font-weight:500;color:${C.ink}">${esc(d.pause)}</b> to keep booking jobs on Mahi Man.`)
      + `<div style="margin:4px 0 8px">${btn(d.link ? `${site}${d.link}` : `${site}/invoice/${d.id ?? ""}`, "Pay now")}</div>`
      + `<p style="margin:0 0 26px;font-size:14px;line-height:1.5;font-weight:300;color:${C.muted}">Already paid? ${d.link ? "Open How you pay" : "Open the invoice"}, add your transfer receipt and confirm. We check it within 24 hours.</p>`
      + payBlock(ctx.pay, d.number);
    return { subject: `Reminder: ${money(total)} for invoice ${d.number}`, html: layout(ctx, d.pause ? `Pay by ${d.pause} to keep booking jobs.` : `${money(total)} is still owing.`, { eyebrow: "Payment reminder", title: `${money(total)} is still owing`, sub: `Invoice ${esc(d.number)} was due ${esc(d.due)}.` }, body) };
  }

  if (kind === "receipt") {
    const total = Number(d.total_cents);
    const body = pdfNote(`Receipt ${d.number}.pdf`)
      + rows([["Paid", money(total), true], ["Date", d.paid_on], ["For", d.for ? `${d.for}, ${d.number}` : `Invoice ${d.number}`], ["Paid by", d.method]])
      + `<div style="margin:24px 0 0">${btn(`${site}/payments`, "See your payments", "quiet")}</div>`;
    return { subject: `Receipt for ${money(total)}: ${d.for ? d.number : `invoice ${d.number}`}`, html: layout(ctx, `Thanks, ${d.first ?? ""}. Your receipt is attached.`, { eyebrow: "Payment received", title: `Thanks, ${first}.`, sub: `We've got your ${money(total)}. Your receipt is attached.` }, body) };
  }

  if (kind === "gift") {
    const amt = `$${Math.round(Number(d.amount_cents) / 100)}`;
    const card = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px"><tr><td style="background:${C.emerald};background-image:radial-gradient(120% 110% at 90% 0%,${C.hi} 0%,${C.emerald} 55%,${C.deep} 100%);border-radius:4px;padding:22px 24px 20px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="font-size:15px;font-weight:500;color:#ffffff">Mahi Man gift card</td><td align="right"><img src="${site}/mahi-head.png" width="28" height="28" alt="" style="display:inline-block;border:0"></td></tr></table>
<div style="margin:26px 0 18px;font-size:64px;line-height:1;font-weight:600;letter-spacing:-2px;color:${C.lime}">${amt}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="font-size:13px;font-weight:300;color:rgba(255,255,255,0.8)">Code<div style="font-size:17px;font-weight:500;letter-spacing:1.5px;color:#ffffff">${esc(d.code)}</div></td>
<td align="right" valign="bottom" style="font-size:13px;font-weight:300;color:rgba(255,255,255,0.8)">Use by ${esc(d.expires)}</td></tr></table></td></tr></table>`;
    const body = (d.message ? `<div style="margin:0 0 24px;font-size:21px;line-height:1.4;font-weight:400;letter-spacing:-0.2px;color:${C.ink}">“${esc(d.message)}”<div style="margin-top:8px;font-size:15px;font-weight:300;color:${C.muted}">${esc(d.from)}</div></div>` : "")
      + card
      + p("It pays for any job around the house: gutters, lawns, moving, cleaning, anything. Sign up with this email address and it's already in your account.")
      + `<div style="margin:4px 0 0">${btn(d.link ?? `${site}/get`, "Open my gift")}</div>`;
    return { subject: `${d.from} sent you ${amt} of help`, html: layout(ctx, `${d.from} sent you a ${amt} Mahi Man gift card.`, { eyebrow: "A gift for you", title: `${esc(d.from)} sent you ${amt} of help`, mascot: true }, body) };
  }

  if (kind === "alert") {
    // A copy of an important app alert, sent when the person has no phone alerts turned on, so they never miss it.
    const link = `${site}${d.url ?? "/"}`;
    const body = (d.body ? p(esc(d.body)) : "")
      + `<div style="margin:4px 0 0">${btn(link, "Open in Mahi Man")}</div>`
      + `<p style="margin:22px 0 0;font-size:14px;line-height:1.5;font-weight:300;color:${C.muted}">You're getting this by email because alerts are off on your phone. Turn them on in Mahi Man, Profile, Account.</p>`;
    return { subject: d.title, html: layout(ctx, d.body ?? d.title, { eyebrow: d.eyebrow ?? "Job update", title: esc(d.title) }, body) };
  }

  if (kind === "staff_invite") {
    const link = d.link ?? site.replace("://", "://admin.");
    const body = p(`${esc(d.from ?? "Mahi Man")} has added you to the Mahi Man admin as <b style="font-weight:500;color:${C.ink}">${esc(d.role ?? "staff")}</b>.`)
      + `<div style="margin:4px 0 0">${btn(link, "Open the admin")}</div>`
      + fallback(link)
      + rule
      + p("Sign in with this email address. We'll email you a code, so there's no password to remember.", `font-size:15px;margin:0 0 8px`)
      + p("Not expecting this? You can ignore this email.", `font-size:14px;color:${C.muted};margin:0`);
    return { subject: "You've been added to the Mahi Man admin", html: layout(ctx, `${d.from ?? "Mahi Man"} added you as ${d.role ?? "staff"}.`, { eyebrow: "Mahi Man admin", title: "You're on the team" }, body) };
  }

  if (kind === "biz_app") {
    // A sole trader or business: their trade work (leads, quotes, billing) lives in Mahi Man for Business.
    const b = [d.android && btn(d.android, "Get it on Android"), d.ios && btn(d.ios, "Get it on iPhone", d.android ? "quiet" : "primary")].filter(Boolean);
    const body = p(`Hi ${first}, your trade work now has its own app. Leads near you, quotes and billing are all in Mahi Man for Business, and it's free to get.`)
      + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 6px"><tr>${b.map((h, i) => `<td class="stack" valign="top" width="50%" style="padding-${i ? "left" : "right"}:6px">${h}</td>`).join("")}</tr></table>`
      + rule
      + p("Keep Mahi Man on your phone too. It's still where everyday jobs near you come in.", `font-size:15px;margin:0`);
    return { subject: "Get Mahi Man for Business", html: layout(ctx, "Your trade jobs, leads and quotes now have their own app.", { eyebrow: "For sole traders and businesses", title: "Get Mahi Man for Business", mascot: true }, body) };
  }

  if (kind === "weekly_update") return weekly(d, ctx);

  throw new Error(`Unknown email: ${kind}`);
}

// The Monday update (29 Dec, to BRAND.md 4 and 6). Sections, each on its own designed card on a soft tinted canvas:
// a dark hero card (photo, title, subtitle, lime button), This week on a light emerald tint, the kinds of help as photos on
// a light card, and an emerald band for the locked line and the stores. Montserrat only, titles 800, card titles 600,
// lines 400 grey. Few words.
// deno-lint-ignore no-explicit-any
function weekly(d: Record<string, any>, ctx: Ctx): { subject: string; html: string } {
  const site = ctx.site, M = `'Montserrat',-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif`;
  const ink = "#101828", grey = "#667085", canvas = "#eef3f1";
  const shadow = "box-shadow:0 1px 2px rgba(11,107,79,.06),0 12px 32px -12px rgba(11,107,79,.22)";
  const items: string[] = (Array.isArray(d.items) ? d.items : []).filter((t: string) => t?.trim()).slice(0, 3);
  // Section heading: capitals, 800 (BRAND.md 6). No bars or rules beside it.
  const head = (t: string) => `<div style="margin:0 0 6px;font-size:16px;line-height:24px;font-weight:800;letter-spacing:0.7px;text-transform:uppercase;color:${ink}">${t}</div>`;
  const card = (bg: string, body: string, pad = "22px 22px 8px") => `<tr><td style="padding:0 0 14px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-radius:20px;${bg};${shadow};border-top:1px solid #ffffff"><tr><td class="cp" style="padding:${pad}">${body}</td></tr></table></td></tr>`;
  // Each update: "Title: one short line". Its number in an emerald circle, the title, the line under it.
  const row = (t: string, i: number) => { const c = t.indexOf(":"); const ti = c > 0 ? t.slice(0, c).trim() : t.trim(), sub = c > 0 ? t.slice(c + 1).trim() : "";
    return `<tr><td valign="top" width="40" style="padding:14px 0;${i ? "border-top:1px solid rgba(11,107,79,.12);" : ""}">
<div style="width:28px;height:28px;border-radius:14px;background:${C.emerald};color:#ffffff;font-size:13px;line-height:28px;font-weight:700;text-align:center">${i + 1}</div></td>
<td valign="top" style="padding:14px 0;${i ? "border-top:1px solid rgba(11,107,79,.12);" : ""}">
<div style="font-size:16px;line-height:24px;font-weight:600;color:${ink}">${esc(ti)}</div>
${sub ? `<div style="margin-top:2px;font-size:14px;line-height:20px;font-weight:400;color:${grey}">${esc(sub)}</div>` : ""}</td></tr>`; };
  const kinds: [string, string][] = [["hero/barber.jpg", "Barbers"], ["hero/training.jpg", "Trainers"], ["work/dogtraining.jpg", "Pets"],
    ["work/tutoring.jpg", "Tutors"], ["work/music.jpg", "Music"], ["work/bakers.jpg", "Cakes"]];
  const tile = ([img, label]: [string, string]) => `<td valign="top" width="33%" style="padding:0 5px 14px">
<a href="${site}/" style="text-decoration:none"><img src="${site}/${img}" width="160" alt="${label}" style="display:block;border:0;width:100%;height:auto;border-radius:14px">
<div style="margin-top:8px;font-size:14px;line-height:20px;font-weight:600;color:${ink}">${label}</div></a></td>`;
  const social = ([["Facebook", d.facebook], ["Instagram", d.instagram], ["TikTok", d.tiktok]] as [string, string][]).filter(([, u]) => /^https:\/\//.test(u ?? ""));
  const unsub = d.token ? `${site}/unsubscribe?t=${encodeURIComponent(d.token)}` : `${site}/`;
  const apple = ctx.appStore ? { href: ctx.appStore, img: "app-store", w: 128 } : ctx.testflight ? { href: ctx.testflight, img: "testflight", w: 116 } : null;
  const badge = (b: { href: string; img: string; w: number }) => `<td style="padding:0 5px"><a href="${esc(b.href)}"><img src="${site}/email/${b.img}.png" width="${b.w}" height="38" alt="" style="display:block;border:0"></a></td>`;
  const badges = [apple && badge(apple), ctx.play && badge({ href: ctx.play, img: "google-play", w: 130 })].filter(Boolean).join("");
  const title = esc(d.title || "What's new this week");

  const hero = `<tr><td style="padding:0 0 14px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-radius:24px;background:#101828;background-image:linear-gradient(160deg,#1d2939 0%,#101828 70%);${shadow}">
<tr><td style="padding:10px 10px 0"><img src="${site}/hero/home-help.jpg" width="520" alt="" style="display:block;border:0;width:100%;height:auto;border-radius:18px"></td></tr>
<tr><td class="cp" style="padding:22px 24px 26px">
<div class="h1" style="font-size:28px;line-height:36px;font-weight:800;letter-spacing:-0.4px;color:#ffffff">${title}</div>
<div style="margin:6px 0 20px;font-size:16px;line-height:24px;font-weight:400;color:#c5ccd6">Hi ${esc(d.first || "there")}, here's what's new.</div>
<a href="${site}/" style="display:inline-block;padding:13px 24px;border-radius:12px;background:${C.lime};font-size:16px;line-height:20px;font-weight:600;color:${ink};text-decoration:none">Open Mahi Man</a>
</td></tr></table></td></tr>`;
  const week = items.length ? card(`background:#f3f9f6;background-image:linear-gradient(180deg,#e8f4ee 0%,#f7fbf9 100%)`,
    head("This week") + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${items.map(row).join("")}</table>`, "22px 22px 10px") : "";
  const help = card(`background:#ffffff;background-image:linear-gradient(180deg,#ffffff 0%,#f7f9f8 100%)`,
    `<div style="padding:0 0 12px">${head("Help for almost anything")}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 -5px;width:calc(100% + 10px)"><tr>${kinds.slice(0, 3).map(tile).join("")}</tr><tr>${kinds.slice(3).map(tile).join("")}</tr></table>`, "22px 22px 8px");
  const band = `<tr><td style="padding:0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-radius:20px;background:${C.emerald};background-image:radial-gradient(120% 120% at 85% 0%,${C.hi} 0%,${C.emerald} 50%,${C.deep} 100%);${shadow}"><tr><td class="cp" align="center" style="padding:24px 20px 22px">
<div style="font-size:18px;line-height:24px;font-weight:800;color:#ffffff">Get Help On Demand</div>
<div style="margin-top:2px;font-size:14px;line-height:20px;font-weight:400;color:rgba(255,255,255,.82)">Make your life easier</div>
${badges ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:16px auto 0"><tr>${badges}</tr></table>` : ""}
${social.length ? `<div style="margin-top:16px;font-size:14px;line-height:20px;font-weight:600">${social.map(([n, u]) => `<a href="${esc(u)}" style="color:${C.lime};text-decoration:none;padding:0 9px">${n}</a>`).join("")}</div>` : ""}
</td></tr></table></td></tr>`;

  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light">
<link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;600;700;800&display=swap" rel="stylesheet">
<style>@media (max-width:520px){ .cp{padding-left:18px!important;padding-right:18px!important} .h1{font-size:26px!important;line-height:34px!important} }</style></head>
<body style="margin:0;padding:0;background:${canvas};font-family:${M};color:${ink};-webkit-font-smoothing:antialiased">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(items[0] ?? "What's new on Mahi Man this week.")}&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${canvas}"><tr><td align="center" style="padding:20px 12px 28px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="padding:2px 6px 14px">
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td valign="middle"><img src="${site}/mahi-head.png" width="30" height="30" alt="" style="display:block;border:0"></td>
<td valign="middle" style="padding-left:8px;font-size:19px;font-weight:800;letter-spacing:-0.25px;color:${ink}">Mahi Man</td></tr></table></td></tr>
${hero}${week}${help}${band}
<tr><td align="center" style="padding:16px 0 0;font-size:13px;line-height:20px;font-weight:400;color:${grey}"><a href="${esc(unsub)}" style="color:${grey}">Stop weekly emails</a></td></tr>
</table></td></tr></table></body></html>`;
  return { subject: d.title ? `Mahi Man: ${d.title}` : "What's new on Mahi Man this week", html };
}
