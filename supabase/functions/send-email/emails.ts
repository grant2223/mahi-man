// Mahi Man emails. One layout for all of them: an emerald header with the mascot and the one thing the email is about,
// a short white body with a single clear button, and a plain footer. Invoices and receipts are PDFs attached to the
// email; the email itself only says what's attached, what's owed and how to pay.

export type Pay = { gst?: string; trading_name?: string; legal_name?: string; abn?: string; payid?: string; bsb?: string; account?: string; account_name?: string };
export type Ctx = { site: string; pay: Pay; testflight?: string; play?: string; appStore?: string; social?: { facebook?: string; instagram?: string; tiktok?: string; group?: string } };

const C = { emerald: "#0b6b4f", deep: "#064230", hi: "#1a9c72", lime: "#d2e34a", ink: "#2a2d32", body: "#4a4f4c", muted: "#6f7873", ground: "#edf1ef", line: "#e1e8e4" };
const FONT = `'Montserrat',-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif`;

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
<link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;600;700;800&display=swap" rel="stylesheet">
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

// The footer on every Mahi Man email (Grant, 29 Dec: "where's the social media and the links?"): the lockup and the
// locked line, the store badges, the ways into the website, the socials as icons, and why they get it with email settings.
export function footer(site: string, o: { badges?: string; social?: [string, string][]; group?: string; unsub?: string; why?: string; biz?: boolean }) {
  const small = `font-size:12px;line-height:18px;font-weight:400;color:#9fb5aa`;
  return `<tr><td class="px" style="padding:36px 32px 32px;background:#0a2a1e;background-image:radial-gradient(110% 120% at 100% 0%,#13704f 0%,#0a2a1e 55%,#061a12 100%)">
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

// Pieces
const p = (t: string, extra = "") => `<p style="margin:0 0 16px;font-size:16px;line-height:1.55;font-weight:300;color:${C.body};${extra}">${t}</p>`;
const btn = (href: string, label: string, kind: "primary" | "quiet" = "primary") =>
  `<a href="${esc(href)}" style="display:inline-block;padding:15px 24px;border-radius:12px;font-size:16px;font-weight:500;line-height:1;text-decoration:none;${kind === "primary" ? `background:${C.emerald};color:#ffffff` : `background:${C.ground};color:${C.ink}`}">${label}</a>`;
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
      + p(d.intro ? `Hi ${first}, ${esc(d.intro)} Your invoice is attached.` : `Hi ${first}, here is your invoice for ${n} item${n === 1 ? "" : "s"}. It's attached.`)
      + `<div style="margin:4px 0 26px">${btn(`${site}${d.link ?? "/work?pay=fees"}`, "View and pay")}</div>`
      + payBlock(ctx.pay, d.number);
    return { subject: `Invoice ${d.number}: ${money(total)} due ${d.due}`, html: layout(ctx, `${money(total)} due ${d.due}. Your invoice is attached.`, { eyebrow: `Invoice ${esc(d.number)}`, title: `${money(total)}<br><span style="color:${C.lime}">due ${esc(d.due)}</span>` }, body) };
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

  if (kind === "biz_app") return bizApp(d, ctx);

  if (kind === "weekly_update") return weekly(d, ctx);
  // A new version in the store: the weekly email's look for their side, with Update now in place of the news.
  if (kind === "app_update") return weekly(d, ctx);
  if (kind === "welcome") return weekly({ ...d, welcome: d.welcome ?? {} }, ctx);
  // The second email for workers, once they're set up and verified: how jobs come to them.
  if (kind === "welcome_ready") return weekly({ ...d, side: "work", welcome: d.welcome ?? {}, ready: true }, ctx);
  // A reminder for workers who haven't verified yet: a few hours after email 1, then two days later (d.n = 1 or 2).
  if (kind === "verify_reminder") return weekly({ ...d, side: "work", welcome: d.welcome ?? {}, nudge: Number(d.n) || 1 }, ctx);

  throw new Error(`Unknown email: ${kind}`);
}

// The Monday update (29 Dec, to BRAND.md 5 and 6). Three sides, each in its own colours: people getting help (emerald band,
// lime button), workers (lime band, emerald button) and tradies, who work in Mahi Man for Business (dark band, lime button).
// Short and about what they want: the band (lockup, headline, line, open the app, store badges), a photo, then for people
// getting help the people and the offer near them; for workers and tradies the Plus or Premium offer and their one next step.
// Plus or Premium is on every email unless they have it. Social links are icons. Montserrat only, on the BRAND.md scale.
// deno-lint-ignore no-explicit-any
function weekly(d: Record<string, any>, ctx: Ctx): { subject: string; html: string } {
  const site = ctx.site, M = `'Montserrat',-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif`;
  const ink = "#101828", grey = "#667085", line = "#e6e9ed";
  const biz = d.side === "biz", work = d.side === "work" || biz;
  // The update email (app_update): which app, the version and its store page.
  const up: { app: string; store: string; url: string; version?: string; notes?: { items?: any[]; fixes?: string[] } | null } | null = d.update?.url ? d.update : null;
  const news: { t: string; s: string; img?: string }[] = (up?.notes?.items ?? []).filter((x: any) => x?.t).slice(0, 4);
  const fixes: string[] = (up?.notes?.fixes ?? []).filter((x: string) => x?.trim()).slice(0, 4);
  const appName = up?.app === "business" ? "Mahi Man for Business" : "Mahi Man";
  const T = biz
    ? { band: `background:${ink};background-image:radial-gradient(120% 120% at 85% 0%,#24343a 0%,${ink} 60%)`, on: "#ffffff", sub: "#c5ccd6",
        btnBg: C.lime, btnInk: ink, btn: "Open Mahi Man for Business", tint: "#f8fbe6", dot: C.lime, dotInk: ink, label: "",
        photo: "hero/plumbing.jpg", head: "Trade work you can quote",
        kinds: [["hero/electrical.jpg", "Electrical"], ["work/painting.jpg", "Painting"], ["work/fencing.jpg", "Fencing"], ["work/tiling.jpg", "Tiling"], ["work/trees.jpg", "Trees"], ["work/aircon.jpg", "Air con"]] }
    : d.side === "work"
    ? { band: `background:${C.lime};background-image:linear-gradient(135deg,#e2ef6a 0%,${C.lime} 55%,#bccf2e 100%)`, on: ink, sub: "#3f4a12",
        btnBg: C.emerald, btnInk: "#ffffff", btn: "Open the app", tint: "#f8fbe6", dot: C.lime, dotInk: ink, label: "DO WORK",
        photo: "hero/delivery.jpg", head: "Work you can offer",
        kinds: [["hero/moving.jpg", "Moving"], ["hero/barber.jpg", "Barbering"], ["hero/training.jpg", "Training"], ["work/dogtraining.jpg", "Pets"], ["work/hospitality.jpg", "Hospitality"], ["work/tutoring.jpg", "Tutoring"]] }
    : { band: `background:${C.emerald};background-image:radial-gradient(120% 120% at 85% 0%,${C.hi} 0%,${C.emerald} 50%,${C.deep} 100%)`, on: "#ffffff", sub: "rgba(255,255,255,.82)",
        btnBg: C.lime, btnInk: ink, btn: "Open the app", tint: "#eef7f2", dot: C.emerald, dotInk: "#ffffff", label: "GET HELP",
        photo: "hero/home-help.jpg", head: "Ideas to book",
        kinds: [["hero/barber.jpg", "Barbers"], ["hero/training.jpg", "Trainers"], ["work/dogtraining.jpg", "Pets"], ["work/tutoring.jpg", "Tutors"], ["hero/cleaning.jpg", "Cleaning"], ["hero/moving.jpg", "Moving"]] };
  const items: string[] = (up || d.welcome ? [] : Array.isArray(d.items) ? d.items : []).filter((t: string) => t?.trim()).slice(0, 3);
  const head = (t: string) => `<div style="margin:0 0 4px;font-size:18px;line-height:24px;font-weight:800;letter-spacing:0.7px;text-transform:uppercase;color:${ink}">${t}</div>`;
  const row = (t: string, i: number) => { const c = t.indexOf(":"); const ti = c > 0 ? t.slice(0, c).trim() : t.trim(), sub = c > 0 ? t.slice(c + 1).trim() : "";
    const top = i ? `border-top:1px solid ${line};` : "";
    return `<tr><td valign="top" width="44" style="padding:16px 0;${top}"><div style="width:30px;height:30px;border-radius:15px;background:${T.dot};color:${T.dotInk};font-size:14px;line-height:30px;font-weight:700;text-align:center">${i + 1}</div></td>
<td valign="top" style="padding:16px 0;${top}"><div style="font-size:16px;line-height:24px;font-weight:600;color:${ink}">${esc(ti)}</div>
${sub ? `<div style="margin-top:2px;font-size:14px;line-height:20px;font-weight:400;color:${grey}">${esc(sub)}</div>` : ""}</td></tr>`; };
  const tile = ([img, label]: string[]) => `<td valign="top" width="33%" style="padding:0 4px 16px"><a href="${site}/" style="text-decoration:none">
<img src="${site}/${img}" width="170" alt="${label}" style="display:block;border:0;width:100%;height:auto">
<div style="margin-top:8px;font-size:14px;line-height:20px;font-weight:600;color:${ink}">${label}</div></a></td>`;
  const social = socials(ctx, d);
  const unsub = d.token ? `${site}/unsubscribe?t=${encodeURIComponent(d.token)}` : `${site}/`;
  const apple = ctx.appStore ? { href: ctx.appStore, img: "app-store", w: 128 } : ctx.testflight ? { href: ctx.testflight, img: "testflight", w: 116 } : null;
  const badge = (b: { href: string; img: string; w: number }) => `<td style="padding:0 5px"><a href="${esc(b.href)}"><img src="${site}/email/${b.img}.png" width="${b.w}" height="38" alt="" style="display:block;border:0"></a></td>`;
  const badges = (biz
    ? [d.biz_ios && badge({ href: d.biz_ios, img: "app-store", w: 128 }), d.biz_android && badge({ href: d.biz_android, img: "google-play", w: 130 })]
    : [apple && badge(apple), ctx.play && badge({ href: ctx.play, img: "google-play", w: 130 })]).filter(Boolean).join("");
  // The welcome email (welcome), sent when someone signs up. They already have the app (you can't sign up without it),
  // so it never asks them to get it. Customers: thanks, share it, follow us. Workers: fill in everything to get the most work.
  const wel: Record<string, boolean> | null = d.welcome ?? null;
  const ready = !!wel && !!d.ready, nudge = wel ? Number(d.nudge) || 0 : 0;
  const st = nudge ? (nudge > 1 ? (d.first ? `Jobs are waiting, ${d.first}` : "Jobs are waiting") : (d.first ? `Get verified, ${d.first}` : "Get verified")) : ready ? (d.first ? `You're ready, ${d.first}` : "You're ready for work") : wel ? (d.first ? `Welcome, ${d.first}` : "Welcome") : up ? `Update ${appName}` : biz ? (d.title_biz || "Get trade leads near you") : work ? (d.title_work || "Pick up work near you") : (d.title || "Get Help On Demand");
  const title = esc(st);
  // The locked line: "Get Help On Demand" always has "Make your life easier" under it.
  const eyebrow = nudge ? "ONE STEP LEFT" : ready ? "YOU'RE VERIFIED" : wel ? (work ? "YOU'RE ON THE TEAM" : "WELCOME TO MAHI MAN") : "";
  const subline = nudge ? (nudge > 1 ? "Verify your ID and you can start taking jobs near you." : "It takes two minutes, then you can start taking jobs.") : ready ? "Here's how jobs come to you." : wel ? (work ? "Thanks for joining us. We're here to help you thrive." : "We're so glad you're here. Good local people, whenever you need a hand.") : up ? `Version ${up.version ?? "new"} is in ${up.store}. Here is what you get.` : biz ? (d.title_biz ? "" : "Leads, quotes and billing, all in Mahi Man for Business.") : work ? (d.title_work ? "" : "Jobs near you come straight to your phone.") : (d.title ? "" : "Make your life easier");
  const px = `class="px" style="padding-left:32px;padding-right:32px`;
  const sec = (bg: string, inner: string, pt = 32, pb = 24) => `<tr><td ${px};${bg ? `background:${bg};` : ""}padding-top:${pt}px;padding-bottom:${pb}px">${inner}</td></tr>`;
  const go = (href: string, label: string) => `<a href="${href}" style="display:inline-block;margin-top:12px;padding:12px 22px;border-radius:12px;background:${C.emerald};font-size:14px;line-height:20px;font-weight:600;color:#ffffff;text-decoration:none">${label}</a>`;
  const rowsOf = (r: string[]) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${r.join("")}</table>`;
  const sep = (i: number) => i ? `border-top:1px solid ${line};` : "";

  // People getting help: new people near them, the newest local offer.
  const people: any[] = Array.isArray(d.spotlight) ? d.spotlight : [];
  const person = (w: any, i: number) => `<tr><td valign="middle" width="72" style="padding:14px 0;${sep(i)}"><img src="${esc(w.photo)}" width="56" height="56" alt="" style="display:block;border:0;width:56px;height:56px;border-radius:28px;object-fit:cover"></td>
<td valign="middle" style="padding:14px 0;${sep(i)}"><div style="font-size:16px;line-height:24px;font-weight:600;color:${ink}">${esc(w.name)}</div>
<div style="font-size:14px;line-height:20px;font-weight:400;color:${grey}">${esc([w.does, w.suburb].filter(Boolean).join(", "))}</div></td>
<td valign="middle" align="right" style="padding:14px 0;${sep(i)};font-size:14px;line-height:20px;font-weight:600;color:${ink};white-space:nowrap">${Number(w.reviews) > 0 ? `&#9733; ${esc(w.rating)} <span style="font-weight:400;color:${grey}">(${esc(w.reviews)})</span>` : `<span style="color:${C.emerald}">New</span>`}</td></tr>`;
  const meet = !work && people.length ? sec("", head("New near you") + rowsOf(people.map(person)) + go(`${site}/find`, "Find people near you")) : "";
  const o = !work && d.offer ? d.offer : null;
  const offer = o ? sec("#fff8db", `${head("Local offer")}
${o.photo ? `<img src="${esc(o.photo)}" width="536" alt="" style="display:block;border:0;width:100%;height:auto;margin:8px 0 16px">` : ""}
<div style="font-size:12px;line-height:16px;font-weight:600;letter-spacing:0.6px;text-transform:uppercase;color:${grey}">${esc(o.business)}${o.suburb ? `, ${esc(o.suburb)}` : ""}</div>
<div style="margin-top:4px;font-size:20px;line-height:28px;font-weight:800;color:${ink}">${esc(o.title)}</div>
<div style="margin-top:4px;font-size:14px;line-height:20px;font-weight:400;color:${grey}">${o.plus ? "Show your Plus pass when you go." : "For Plus members."}</div>
${go(`${site}/offers`, "See the offer")}`) : "";

  // Workers: the basics, from their own profile. What still needs doing comes first.
  const b = work && d.basics ? d.basics : null;
  const gear: string[] = b && Array.isArray(b.gear) ? b.gear : [], cards: string[] = b && Array.isArray(b.cards) ? b.cards : [];
  const lic: string[] = b && Array.isArray(b.licences) ? b.licences : [];
  const steps: [boolean, string, string][] = b && biz ? [
    [!!b.biz_app, b.biz_app ? "You have Mahi Man for Business" : "Get Mahi Man for Business", b.biz_app ? "Leads near you come straight to it." : "Leads near you, quotes and billing, in one app. Free to get."],
    [Number(b.trades) > 0, Number(b.trades) > 0 ? `${b.trades} trade${Number(b.trades) === 1 ? "" : "s"} listed` : "Add your trades", "You get leads for the trades you list."],
    [!!b.abn, b.abn ? "Your ABN is on file" : "Add your ABN", b.abn ? "Customers see you're a real business." : "Customers pick traders with an ABN."],
    [!!b.insured, b.insured ? "You're insured" : "Add your insurance", b.insured ? "Your public liability is on file." : "Add public liability. Customers see you're covered."],
    [lic.length > 0, lic.length ? `Your licences: ${lic.join(", ")}` : "Add your licences", lic.length ? "Add any others you hold." : "QBCC, electrical, plumbing, gas: add the ones you hold."],
    [!!b.hours, b.hours ? "Your hours are set" : "Set your hours", b.hours ? "Leads reach you in the hours you work." : "Pick the days and times you work."],
  ].sort((x, y) => Number(x[0]) - Number(y[0])) as [boolean, string, string][] : b ? [
    [!!b.hours, b.hours ? "Your hours are set" : "Set your hours", b.hours ? "Jobs reach you in the hours you work." : "Pick the days and times you work. Jobs reach you then."],
    [Number(b.skills) >= 3, Number(b.skills) >= 3 ? `${b.skills} skills listed` : "Add more skills", "The more you list, the more jobs you see."],
    [gear.length > 0, gear.length ? `You bring: ${gear.join(", ")}` : "Add what you bring", gear.length ? "Customers see it on your profile." : "A trailer, a ute, your own tools or kit. Customers pick people who come ready."],
    [!!b.insured, b.insured ? "You're insured" : "Add your insurance", b.insured ? "Your public liability is on file." : "Add public liability. Customers see you're covered."],
    [cards.length > 0, cards.length ? `Your cards: ${cards.join(", ")}` : "Add your cards", cards.length ? "Add any others you hold." : "White Card, Blue Card, first aid, driver licence: add the ones you hold."],
  ].sort((x, y) => Number(x[0]) - Number(y[0])) as [boolean, string, string][] : [];
  // Just the one next thing to do, not a list.
  const next = steps.find((x) => !x[0]);
  const basics = next ? sec("", `<div style="font-size:12px;line-height:16px;font-weight:600;letter-spacing:0.6px;color:${grey}">YOUR NEXT STEP</div>
<div style="margin-top:6px;font-size:18px;line-height:24px;font-weight:800;color:${ink}">${esc(next[1])}</div>
<div style="margin-top:4px;font-size:14px;line-height:20px;font-weight:400;color:${grey}">${esc(next[2])}</div>${go(`${site}/${biz && !b?.biz_app ? "get?app=business" : "work"}`, "Do it now")}`) : "";

  // Plus (customers and workers) or Premium (tradies), on every email unless they already have it, in the app's own
  // designs: the Plus band (deep emerald, the gold member card, Join Plus) and the Premium band (gold, a trade photo).
  const dol = (c: unknown) => `$${Math.round(Number(c) / 100).toLocaleString("en-AU")}`;
  const plusBand = (t: string) => `<tr><td bgcolor="#063a2a" align="center" style="padding:36px 32px 40px;background:#063a2a;background-image:radial-gradient(90% 120% at 100% 0%,#0f7a57 0%,#063a2a 50%,#021a12 100%)">
<a href="${site}/plus" style="display:block;text-decoration:none"><img src="${site}/email/plus-card.png" width="260" alt="Mahi Man Plus member card" style="display:block;margin:0 auto;border:0;width:260px;max-width:80%;height:auto">
<div style="margin-top:20px;font-size:28px;line-height:34px;font-weight:800;letter-spacing:-0.4px;color:#ffffff;text-align:center">${t.replace("<br>", " ")}</div>
<span style="display:inline-block;margin-top:20px;padding:14px 24px;border-radius:12px;background:#f5c518;font-size:16px;line-height:20px;font-weight:600;color:#14211c">Join Plus${Number(d.plus_year) ? ` for ${dol(d.plus_year)} a year` : ""}</span></a></td></tr>`;
  const premiumBand = `<tr><td bgcolor="#f6d98a" ${px};padding-top:24px;padding-bottom:24px;background:#f6d98a;background-image:linear-gradient(140deg,#fff3cf,#f6d98a)">
<a href="${site}/business" style="display:block;text-decoration:none"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td valign="middle" width="90" style="padding-right:14px"><img src="${site}/hero/electrical.jpg" width="76" height="76" alt="" style="display:block;border:0;width:76px;height:76px;border-radius:18px;object-fit:cover"></td>
<td valign="middle"><div style="font-size:12px;line-height:16px;font-weight:800;letter-spacing:0.96px;color:#8a5a00">PREMIUM</div>
<div style="margin-top:2px;font-size:17px;line-height:22px;font-weight:800;color:#3b2a00">No lead fees, and jobs of ${dol(Number(d.premium_over) + 1)} and up</div>
${Number(d.premium_year) ? `<div style="margin-top:2px;font-size:14px;line-height:20px;font-weight:400;color:#6b4e10">${dol(d.premium_year)} a year</div>` : ""}
<span style="display:inline-block;margin-top:10px;padding:8px 14px;border-radius:12px;background:#3b2a00;font-size:14px;line-height:20px;font-weight:600;color:#ffffff">See Premium</span></td>
</tr></table></a></td></tr>`;
  // The update email: each new thing with a picture of that screen, then the fixes, so people know why to update.
  const feat = (x: { t: string; s: string; img?: string }, i: number) => `<tr>${x.img ? `<td valign="middle" width="136" style="padding:18px 0;${sep(i)}"><img src="${site}/${esc(x.img)}" width="120" height="120" alt="" style="display:block;border:0;width:120px;height:120px;border-radius:18px;box-shadow:0 6px 16px rgba(11,107,79,.18)"></td>` : ""}
<td valign="middle" style="padding:18px 0;${sep(i)}"><div style="font-size:17px;line-height:24px;font-weight:700;color:${ink}">${esc(x.t)}</div>
<div style="margin-top:4px;font-size:15px;line-height:22px;font-weight:400;color:${grey}">${esc(x.s)}</div></td></tr>`;
  const whatsNew = up && news.length ? sec("", head(`What's new in ${esc(up.version ?? "this version")}`) + rowsOf(news.map(feat))
    + (fixes.length ? `<div style="margin-top:20px;font-size:12px;line-height:16px;font-weight:600;letter-spacing:0.6px;color:${grey}">SMALL FIXES</div>
<table role="presentation" cellpadding="0" cellspacing="0">${fixes.map((f) => `<tr><td valign="top" width="26" style="padding-top:8px;font-size:15px;line-height:22px;font-weight:700;color:${C.emerald}">&#10003;</td><td valign="top" style="padding-top:8px;font-size:15px;line-height:22px;font-weight:400;color:${ink}">${esc(f)}</td></tr>`).join("")}</table>` : "")
    , 32, 32) : "";
  const upgrade = biz ? (d.premium ? "" : premiumBand)
    : d.plus ? "" : plusBand("Get the best.<br>Go Plus.");

  // Thirty kinds of work, everyday to professional, so people see Mahi Man helps with anything (BRAND.md 2).
  const jobs: [string, string][] = [["hero/errands.jpg", "Grocery runs"], ["hero/cleaning.jpg", "Cleaning"], ["hero/assembly.jpg", "Flat-pack"],
    ["hero/moving.jpg", "Moving"], ["work/laundry.jpg", "Ironing"], ["hero/barber.jpg", "Barbers"], ["hero/training.jpg", "Trainers"],
    ["work/dogtraining.jpg", "Dog training"], ["work/housesit.jpg", "House sitting"], ["work/tutoring.jpg", "Tutors"], ["work/music.jpg", "Music"],
    ["work/swim.jpg", "Swim lessons"], ["work/dance.jpg", "Dance"], ["work/entertainment.jpg", "Face painting"], ["work/hospitality.jpg", "Baristas"],
    ["work/bakers.jpg", "Cakes"], ["work/florist.jpg", "Flowers"], ["work/weddings.jpg", "Weddings"], ["work/painting.jpg", "Painting"],
    ["site/trade-landscaping.jpg", "Gardening"], ["hero/plumbing.jpg", "Plumbing"], ["hero/electrical.jpg", "Electrical"], ["hero/mechanic.jpg", "Mechanics"],
    ["work/driving.jpg", "Driving"]];
  const pic = ([img, label]: [string, string]) => `<td valign="top" width="33%" align="center" style="padding:0 8px 18px"><img src="${site}/${img}" width="160" height="84" alt="${label}" style="display:block;border:0;width:100%;height:84px;object-fit:cover;border-radius:14px">
<div style="margin-top:8px;font-size:14px;line-height:20px;font-weight:600;color:${ink};text-align:center;white-space:nowrap">${label}</div></td>`;
  const grid = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:20px -8px 0;width:calc(100% + 16px);table-layout:fixed">${jobs.map((_, i) => i % 3 ? "" : `<tr>${jobs.slice(i, i + 3).map(pic).join("")}</tr>`).join("")}</table>`;
  const shareText = encodeURIComponent(`Have a look at Mahi Man. Get help with anything, or earn helping people near you: ${site}`);
  const more = (t: string) => `<div style="margin-top:2px;font-size:16px;line-height:24px;font-weight:400;color:${grey}">${t}</div>`;
  // The welcome email, in sections (1 Jan 2027, Grant: "sectioned off, easy to focus on, mostly visual, few words"):
  // each section is its own white card on the soft grey canvas, the title is always the biggest words in it, then
  // pictures (photos or the app's bare line icons) with a word or two each. No paragraphs.
  const gap = `<tr><td style="height:12px;line-height:12px;font-size:0;background:#eef2f6">&nbsp;</td></tr>`;
  const card = (inner: string) => `<tr><td ${px};background:#ffffff;padding-top:40px;padding-bottom:40px">${inner}</td></tr>`;
  const section = (t: string, line: string, inner: string) => `<tr><td ${px};${T.band};padding-top:28px;padding-bottom:28px">
<div style="font-size:26px;line-height:32px;font-weight:800;letter-spacing:-0.4px;color:${T.on}">${t}</div>
${line ? `<div style="margin-top:6px;font-size:16px;line-height:24px;font-weight:400;color:${T.sub}">${line}</div>` : ""}</td></tr>
<tr><td ${px};background:#ffffff;padding-top:8px;padding-bottom:40px">${inner}</td></tr>`;
  // Each step shows the real app screen for it, with the step, a title and one line beside it.
  const screen = (n: number, img: string, t: string, line: string) => { const right = n > 0 && n % 2 === 0;
    const pic = `<td valign="middle" width="160" style="width:160px"><img src="https://srcbzszaiorjztprleux.supabase.co/storage/v1/object/public/brand/email/${img}.png" width="160" alt="" style="display:block;border:0;width:160px;height:auto"></td>`;
    const words = `<td valign="middle" style="${right ? "padding-right:12px" : "padding-left:12px"}">
${n ? `<div style="font-size:12px;line-height:16px;font-weight:800;letter-spacing:0.96px;color:${work ? "#5f6b12" : C.emerald}">STEP ${n}</div>` : ""}
<div style="margin-top:${n ? 4 : 0}px;font-size:20px;line-height:26px;font-weight:800;color:${ink}">${t}</div>
<div style="margin-top:6px;font-size:16px;line-height:24px;font-weight:400;color:#2a2d32">${line}</div></td>`;
    return `<tr><td style="padding-top:${n > 1 ? 24 : 20}px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${right ? words + pic : pic + words}</tr></table></td></tr>`; };
  const screens = (xs: [string, string, string][]) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${xs.map((x, k) => screen(xs.length > 1 ? k + 1 : 0, ...x)).join("")}</table>`;
  const signoff = card(`<table role="presentation" cellpadding="0" cellspacing="0"><tr><td valign="middle" style="padding-right:14px"><img src="${site}/mahi-head.png" width="56" height="56" alt="" style="display:block;border:0"></td>
<td valign="middle"><div style="font-size:16px;line-height:24px;font-weight:400;color:#2a2d32">${work ? "We can't wait to see you thrive." : "We're here whenever you need a hand."} Questions? Just reply to this email.</div>
<div style="margin-top:6px;font-size:16px;line-height:24px;font-weight:700;color:${ink}">The Mahi Man team</div></td></tr></table>`);
  // Workers get two emails: on sign-up, welcome and get set up (photo, ID, skills), then the popular jobs; once
  // they're set up and verified, You're ready for work, which shows how jobs come to them. Customers get one.
  const cta = (href: string, label: string) => `<div style="margin-top:28px"><a href="${href}" style="display:inline-block;padding:16px 28px;border-radius:12px;background:${work ? C.lime : C.emerald};font-size:16px;line-height:20px;font-weight:700;color:${work ? ink : "#ffffff"};text-decoration:none">${label}</a></div>`;
  const setUp = section("Get set up", "Do these first, so you can start taking jobs.", screens([
    ["iphone-work-setup", "Photo and ID", "Add your photo and verify your ID. We usually check it within a few hours."],
    ["iphone-work-skills", "Pick your skills", "Tick the work you're happy to do, and add cards like a White Card."]]) + cta(`${site}/work`, "Set up my profile"));
  const readyFor = section("How jobs come to you", "From going online to getting paid.", screens([
    ["iphone-work-online", "Go online", "Tap the switch at the top of Do work. Go offline whenever you like."],
    ["iphone-work-jobs", "Jobs come to you", "Jobs near you buzz your phone, with the pay and the suburb."],
    ["iphone-work-job", "Tap I'm available", "See what they need first. If they pick you, you get the address."],
    ["iphone-work-paid", "Keep 100%", "Get paid in cash or by bank. No fees, ever."]]) + cta(`${site}/work`, "Go online now"));
  const verify = section("Two minutes, then you're in", "You can take jobs once your ID is verified.", screens([
    ["iphone-work-setup", "Photo and ID", "Add your photo, then your passport or driver licence and a selfie. We usually check it within a few hours."]]) + cta(`${site}/work`, "Verify my ID"));
  const welcome = !wel ? "" : gap + (nudge ? verify + gap + signoff : ready ? readyFor + gap + signoff : work
    ? setUp + gap + section("Popular jobs", "Pick up work you're good at.", grid + more("And hundreds more, from standing in line to bookkeeping.")) + gap + signoff
    : section("How it works", "Help in three easy steps.", screens([
        ["iphone-help-post", "Post your job", "A few words and a photo. You set the price."],
        ["iphone-help-pick", "Pick who you like", "See who's free, their photos, reviews and ID check."],
        ["iphone-help-pay", "Pay when it's done", "Check the work, then pay them directly."]]) + cta(`${site}/`, "Post my first job"))
      + gap + section("Popular jobs", "Whatever you need, someone's near.", grid + more("And hundreds more, from standing in line to accountants."))
      + gap + section("Know someone who needs a hand?", "Send them Mahi Man. It's free to join.", `<img src="${site}/work/eldercare.jpg" width="536" alt="" style="display:block;border:0;width:100%;height:auto;border-radius:16px;margin-top:16px">
<a href="sms:&body=${shareText}" style="display:inline-block;margin-top:20px;padding:14px 24px;border-radius:12px;background:${C.emerald};font-size:16px;line-height:20px;font-weight:600;color:#ffffff;text-decoration:none">Send it to a friend</a>`)
      + gap + signoff);
  const welPlus = wel ? upgrade : "";
  const welFollow = wel && social.length ? gap + section("Follow us", "", `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:16px 0 0 -6px"><tr>${social.map(([n, u]) => `<td style="padding:0 6px"><a href="${esc(u)}"><img src="${site}/email/${n.toLowerCase()}.png" width="48" height="48" alt="Mahi Man on ${n}" style="display:block;border:0"></a></td>`).join("")}</tr></table>`) : "";
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light">
<link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;600;700;800&display=swap" rel="stylesheet">
<style>@media (max-width:520px){ .px{padding-left:20px!important;padding-right:20px!important} .h1{font-size:28px!important;line-height:36px!important} .pbt{font-size:21px!important;line-height:26px!important} }</style></head>
<body style="margin:0;padding:0;background:#eef2f6;font-family:${M};color:${ink};-webkit-font-smoothing:antialiased">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(up ? (news.length ? news.map((x) => x.t).join(", ") + "." : `The new version of ${appName} is ready.`) : d.nudge ? "Verify your ID in two minutes, then start taking jobs near you." : d.ready ? "You're all set up and verified. Here's how jobs come to you." : d.welcome ? (work ? "Thanks for joining us. We're here to help you thrive." : "We're so glad you're here. Good local people, whenever you need a hand.") : items[0] ?? "What's new on Mahi Man this week.")}&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef2f6"><tr><td align="center" style="padding:0">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff">
${up ? `<tr><td ${px};padding-top:24px;padding-bottom:20px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td valign="middle"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td valign="middle"><img src="${site}/mahi-head.png" width="32" height="32" alt="" style="display:block;border:0"></td>
<td valign="middle" style="padding-left:9px;font-size:20px;font-weight:800;letter-spacing:-0.26px;color:${ink}">Mahi Man</td></tr></table></td>
<td valign="middle" align="right" style="font-size:14px;line-height:20px;font-weight:600;color:${grey}">Hi ${esc(d.first || "there")}</td></tr></table></td></tr>
<tr><td class="px" style="padding:0 20px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-radius:24px;overflow:hidden;background:#0b6b4f;background-image:radial-gradient(120% 100% at 85% 0%,#1fa77a 0%,#0b6b4f 45%,#063a2a 100%);border-top:2px solid #7fd3a9;box-shadow:0 14px 30px rgba(11,107,79,.28)"><tr>
<td style="padding:30px 26px 0">
<div style="font-size:12px;line-height:16px;font-weight:800;letter-spacing:0.96px;color:${C.lime}">VERSION ${esc(up.version ?? "")}</div>
<div class="h1" style="margin-top:8px;font-size:30px;line-height:36px;font-weight:800;letter-spacing:-0.5px;color:#ffffff">${esc(appName)} just got better</div>
<div style="margin-top:8px;font-size:16px;line-height:24px;font-weight:400;color:rgba(255,255,255,.85)">It's in ${esc(up.store)} now.</div>
<div style="margin-top:22px"><a href="${esc(up.url)}" style="display:inline-block;padding:14px 28px;border-radius:14px;background:${C.lime};font-size:16px;line-height:20px;font-weight:700;color:${ink};text-decoration:none">Update now</a></div>
<div style="margin-top:28px;line-height:0;text-align:center"><img src="${site}/email/app-${biz ? "biz" : work ? "work" : "help"}.png" width="260" alt="The new ${esc(appName)} app" style="display:inline-block;border:0;width:260px;max-width:78%;height:auto"></div>
</td></tr></table></td></tr>` : `<tr><td ${px};${T.band};padding-top:24px;padding-bottom:${wel ? 0 : 32}px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td valign="middle"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td valign="middle"><img src="${site}/mahi-head.png" width="32" height="32" alt="" style="display:block;border:0"></td>
<td valign="middle" style="padding-left:9px;font-size:20px;font-weight:800;letter-spacing:-0.26px;color:${T.on}">Mahi Man</td></tr></table></td>
${wel ? "" : `<td valign="middle" align="right" style="font-size:14px;line-height:20px;font-weight:600;color:${T.sub}">Hi ${esc(d.first || "there")}</td>`}</tr></table>
${wel ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:20px"><tr><td valign="middle" style="padding-bottom:28px">
<div style="font-size:12px;line-height:16px;font-weight:800;letter-spacing:0.96px;color:${T.sub}">${eyebrow}</div>
<div class="h1" style="margin-top:6px;font-size:34px;line-height:40px;font-weight:800;letter-spacing:-0.6px;color:${T.on}">${title}</div>
<div style="margin-top:8px;font-size:16px;line-height:24px;font-weight:400;color:${T.sub}">${esc(subline)}</div></td>
<td valign="bottom" width="120" style="width:120px;line-height:0"><img src="${site}/mascot.png" width="120" alt="" style="display:block;border:0;width:120px;height:auto"></td></tr></table>` : `<div class="h1" style="margin-top:36px;font-size:32px;line-height:40px;font-weight:800;letter-spacing:-0.5px;color:${T.on}">${title}</div>
${subline ? `<div style="margin-top:8px;font-size:16px;line-height:24px;font-weight:400;color:${T.sub}">${esc(subline)}</div>` : ""}`}
${wel ? "" : `<div style="margin-top:24px"><a href="${up ? esc((up as { url: string }).url) : `${site}/get${biz ? "?app=business" : ""}`}" style="display:inline-block;padding:14px 26px;border-radius:12px;background:${T.btnBg};font-size:16px;line-height:20px;font-weight:600;color:${T.btnInk};text-decoration:none">${T.btn}</a></div>`}
${badges && !up && !wel ? `<div style="margin-top:16px;font-size:12px;line-height:16px;font-weight:600;letter-spacing:0.6px;color:${T.sub}">NOT ON YOUR PHONE YET?</div><table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 0 -5px"><tr>${badges}</tr></table>` : ""}
</td></tr>
`}
${up || wel ? "" : `<tr><td style="padding:0;line-height:0"><img src="${site}/${T.photo}" width="600" alt="" style="display:block;border:0;width:100%;height:auto"></td></tr>`}
${wel ? welcome + welPlus + welFollow : up ? whatsNew + upgrade : work ? upgrade + basics : meet + offer + upgrade}
${items.length ? sec(work ? "" : T.tint, head(biz ? "New for tradies" : work ? "New for workers" : "New on Mahi Man") + rowsOf(items.map(row)), 32, 16) : ""}
${work || up || wel ? "" : `<tr><td ${px};padding-top:32px;padding-bottom:8px"><div style="padding:0 0 16px">${head(T.head)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 -4px;width:calc(100% + 8px)"><tr>${T.kinds.slice(0, 3).map(tile).join("")}</tr><tr>${T.kinds.slice(3).map(tile).join("")}</tr></table></td></tr>`}
${footer(site, { biz, badges: wel ? "" : badges, social: wel ? [] : social, group: ctx.social?.group, unsub, why: up || wel ? "You get this email because you joined Mahi Man." : "You get this weekly email because you use Mahi Man." })}
</table></td></tr></table></body></html>`;
  // The subject leads with the first piece of news, so it says what is actually new.
  const lead = items[0] ? items[0].split(":")[0].trim() : "";
  return { subject: nudge ? (nudge > 1 ? `Jobs near you are waiting, ${d.first || "there"}` : `One step left: verify your ID, ${d.first || "there"}`) : ready ? `You're ready for work, ${d.first || "there"}` : wel ? `Welcome to ${work ? "the team" : "Mahi Man"}, ${d.first || "there"}` : up ? (news[0] ? `Update ${appName}: ${news[0].t.charAt(0).toLowerCase()}${news[0].t.slice(1)}` : `Update ${appName}: the new version is ready`) : lead ? `New on Mahi Man: ${lead}` : `Mahi Man: ${st}`, html };
}

// Tells a sole trader or business to get Mahi Man for Business (29 Dec, in the tradie weekly email's look): the dark
// Business band with the headline, one lime button and the Business app's own store badges, a trade photo, one line
// about keeping Mahi Man, and a dark footer. Montserrat only, square corners.
// deno-lint-ignore no-explicit-any
function bizApp(d: Record<string, any>, ctx: Ctx): { subject: string; html: string } {
  const site = ctx.site, M = `'Montserrat',-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif`, ink = "#101828", grey = "#667085";
  const px = `class="px" style="padding-left:32px;padding-right:32px`;
  const badge = (href: string, img: string, w: number, alt: string) => `<td style="padding:0 5px"><a href="${esc(href)}"><img src="${site}/email/${img}.png" width="${w}" height="38" alt="${alt}" style="display:block;border:0"></a></td>`;
  const badges = [d.ios && badge(d.ios, "app-store", 128, "Get Mahi Man for Business on iPhone"), d.android && badge(d.android, "google-play", 130, "Get Mahi Man for Business on Google Play")].filter(Boolean).join("");
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light">
<link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;600;700;800&display=swap" rel="stylesheet">
<style>@media (max-width:520px){ .px{padding-left:20px!important;padding-right:20px!important} .h1{font-size:28px!important;line-height:36px!important} }</style></head>
<body style="margin:0;padding:0;background:#eef2f6;font-family:${M};color:${ink};-webkit-font-smoothing:antialiased">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">Leads near you, quotes and billing, all in one app. Free to get.&#8203;&nbsp;&#8203;&nbsp;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef2f6"><tr><td align="center" style="padding:0">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff">
<tr><td ${px};background:${ink};background-image:radial-gradient(120% 120% at 85% 0%,#24343a 0%,${ink} 60%);padding-top:24px;padding-bottom:32px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td valign="middle"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td valign="middle"><img src="${site}/mahi-head.png" width="32" height="32" alt="" style="display:block;border:0"></td>
<td valign="middle" style="padding-left:9px;font-size:20px;font-weight:800;letter-spacing:-0.26px;color:#ffffff">Mahi Man</td></tr></table></td>
<td valign="middle" align="right" style="font-size:14px;line-height:20px;font-weight:600;color:#c5ccd6">Hi ${esc(d.first || "there")}</td></tr></table>
<div class="h1" style="margin-top:36px;font-size:32px;line-height:40px;font-weight:800;letter-spacing:-0.5px;color:#ffffff">Get trade leads near you</div>
<div style="margin-top:8px;font-size:16px;line-height:24px;font-weight:400;color:#c5ccd6">Your trade work now has its own app: Mahi Man for Business. Leads, quotes and billing in one place, free to get.</div>
<div style="margin-top:24px"><a href="${site}/get?app=business" style="display:inline-block;padding:14px 26px;border-radius:12px;background:${C.lime};font-size:16px;line-height:20px;font-weight:600;color:${ink};text-decoration:none">Get Mahi Man for Business</a></div>
${badges ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:16px 0 0 -5px"><tr>${badges}</tr></table>` : ""}
</td></tr>
<tr><td style="padding:0;line-height:0"><img src="${site}/hero/plumbing.jpg" width="600" alt="" style="display:block;border:0;width:100%;height:auto"></td></tr>
<tr><td ${px};padding-top:28px;padding-bottom:28px">
<div style="font-size:12px;line-height:16px;font-weight:600;letter-spacing:0.6px;color:${grey}">KEEP MAHI MAN TOO</div>
<div style="margin-top:6px;font-size:16px;line-height:24px;font-weight:400;color:${ink}">Everyday jobs near you still come in there.</div></td></tr>
${footer(site, { badges, biz: true, social: socials(ctx, d), group: ctx.social?.group })}
</table></td></tr></table></body></html>`;
  return { subject: "Get Mahi Man for Business", html };
}

