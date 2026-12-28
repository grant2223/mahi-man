import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { brandUrl, rpc, errText, avatarUrl } from "../lib/supabase";
import { go } from "../lib/router";
import { useArea } from "../lib/area";
import { Empty, Icon, Loading, useToast } from "./kit";
import { useSession } from "../lib/session";
import { MemberCard } from "./MemberCard";
import { inviteText, shareLink, SITE } from "../lib/share";
import { TabBar } from "./TabBar";
import { ActionBar } from "./Completion";

/* Local offers: local businesses thanking the people who help each other. People helping people.
   Offers are one Plus benefit: anyone on Plus, customer or worker, sees the live offers in the area they are in, nearest first.
   Featured partners sit at the top. Offers live only on the Offers page, never in the Do work or Get help feeds.
   Offers are discounts on real-world goods and services, used in store or when booking. */

export interface PartnerOffer {
  id: number; business: string; title: string; terms: string[]; until: string | null; audience: "customers" | "workers" | "both"; featured: boolean;
  type: string; photo: string | null; address: string | null; suburb: string | null; lat: number | null; lng: number | null; phone: string; website: string | null;
  after_line: string | null; km: number | null; code?: string | null;
}

const S = { fill: "none", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
export const TagIcon = ({ c = "#fff", s = 26 }: { c?: string; s?: number }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" {...S} stroke={c} aria-hidden="true"><path d="M3 12V4h8l10 10-8 8z" /><circle cx="7.5" cy="8.5" r="1.4" /></svg>
);

const where = (o: PartnerOffer) => [o.business, o.km != null ? `${o.km} km` : o.suburb].filter(Boolean).join(", ");
const Pic = ({ o, w, h }: { o: PartnerOffer; w: number | string; h: number }) => {
  const url = brandUrl(o.photo);
  return url ? <img src={url} alt="" style={{ width: w, height: h, objectFit: "cover", display: "block", borderRadius: 4, flex: "none" }} />
    : <span style={{ display: "block", width: w, height: h, borderRadius: 4, background: "var(--stone-2)", flex: "none" }} />;
};

// 1. The Offers page (16 Dec redesign): a short brand bar, the featured offer as the one big photo, the rest as photo rows,
//    three steps on how an offer works, and Invite a mate as a plain row at the end.
export function OffersPage() {
  // The offers in the area they are in now, nearest first. Plus only, for customers and workers alike.
  const { profile } = useSession();
  const plus = !!profile?.plus_until && new Date(profile.plus_until) > new Date();
  const locked = !plus;
  const toast = useToast();
  const { area } = useArea();
  const [list, setList] = useState<PartnerOffer[] | null>(null);
  const [q, setQ] = useState("");
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (locked) return;
    setFailed(false);
    rpc<PartnerOffer[]>("partner_offers", { p_side: "help", p_area: area?.id ?? null }).then((r) => setList(r ?? [])).catch(() => setFailed(true));
  }, [area?.id, tries, locked]);
  const shown = (list ?? []).filter((o) => !q || `${o.title} ${o.business} ${o.type}`.toLowerCase().includes(q.toLowerCase()));
  const featured = shown.find((o) => o.featured) ?? (q ? undefined : shown[0]);
  const rest = shown.filter((o) => o !== featured);
  const invite = async () => { try { const r = await shareLink(inviteText, SITE); if (r === "copied") toast("Link copied. Paste it in a message."); } catch (e) { toast(errText(e), "err"); } };
  return (
    <div className="app lo-page">
      <header className="tab-head"><h1>Local offers</h1></header>
      {locked ? (
        <section className="lo-plus">
          <span className="pr-card lo-card" aria-hidden="true"><img src="/mascot.png" alt="" /><i>Plus</i></span>
          <h2>Local offers come with Plus</h2>
          <p>Local businesses saying thanks to the people who help each other.</p>
          <button className="btn primary pr-go lo-go" onClick={() => go("/plus")}>Go Plus</button>
        </section>
      ) : !list ? <Loading failed={failed} onRetry={() => setTries((n) => n + 1)} /> : !list.length ? (
        <Empty title="No offers here yet" line="Local businesses will add their thanks here soon." />
      ) : (
        <>
          {list.length > 4 && <div className="lo-search"><label className="search"><span>{Icon.search("var(--muted)")}</span><input aria-label="Search offers" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="Search offers" value={q} onChange={(e) => setQ(e.target.value)} /></label></div>}
          {featured && (
            <button className="lo-feat" onClick={() => go(`/offers/${featured.id}`)}>
              <Pic o={featured} w="100%" h={210} />
              <span className="lo-feat-t">{featured.title}</span>
              <span className="lo-where">{Icon.pin("var(--emerald)")}{where(featured)}</span>
            </button>
          )}
          {/* More offers: a sideways row of photo cards (Airbnb's listing rows), each with its own photo, never a list of text rows. */}
          {rest.length > 0 && <h2 className="lo-h">More near you</h2>}
          {rest.length > 0 && (
            <div className="lo-rail">
              {rest.map((o) => (
                <button key={o.id} className="lo-card2" onClick={() => go(`/offers/${o.id}`)}>
                  <Pic o={o} w="100%" h={150} />
                  <b>{o.title}</b>
                  <span>{where(o)}</span>
                </button>
              ))}
            </div>
          )}
          {!shown.length && <p className="lo-none">No offers match your search.</p>}
          <h2 className="lo-h">How it works</h2>
          <ol className="lo-steps">
            <li><i>1</i><span>Pick an offer</span></li>
            <li><i>2</i><span>Show your Plus pass</span></li>
            <li><i>3</i><span>Save on the spot</span></li>
          </ol>
        </>
      )}
      <button className="lo-invite" onClick={invite}>
        {Icon.share("var(--emerald)")}
        <span className="lo-row2-t"><b>Invite a mate</b><span>Send a friend the link to Mahi Man</span></span>
        {Icon.chevron("var(--faint)")}
      </button>
      <TabBar on="offers" />
    </div>
  );
}

// 2. One offer: the photo, what it is and where, the code on the gold Plus card, then how to use it.
export function OfferDetail({ id }: { id: number }) {
  const [o, setO] = useState<PartnerOffer | null>(null);
  const [err, setErr] = useState("");
  const [pass, setPass] = useState(false);
  useEffect(() => { rpc<PartnerOffer>("partner_offer", { p_id: id }).then(setO).catch((e) => setErr(errText(e))); }, [id]);
  const used = () => { rpc("partner_used", { p_id: id }).catch(() => {}); };
  const back = () => (history.length > 1 ? history.back() : go("/offers"));
  if (err) return <div className="app lo-detail"><div className="screen-head brand"><button className="back" onClick={back} aria-label="Back">{Icon.back("#fff")}</button><h3>Offer</h3></div>{/plus/i.test(err) ? <PlusLocked /> : <p className="t17 light" style={{ padding: 20 }}>{err}</p>}</div>;
  if (!o) return <div className="app"><Loading /></div>;
  const until = o.until ? new Date(o.until + "T00:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric" }) : null;
  const mapQ = encodeURIComponent([o.business, o.address, o.suburb].filter(Boolean).join(", "));
  const place = [[o.address, o.suburb].filter(Boolean).join(", "), o.km != null ? `${o.km} km away` : null].filter(Boolean).join(", ");
  const maps = Capacitor.getPlatform() === "android" ? `https://www.google.com/maps/search/?api=1&query=${mapQ}` : `https://maps.apple.com/?q=${mapQ}`;
  return (
    <div className="app lo-detail">
      <div className="screen-head brand" style={{ position: "sticky", top: 0, zIndex: 2 }}><button className="back" onClick={back} aria-label="Back">{Icon.back("#fff")}</button><h3>{o.business}</h3></div>
      <Pic o={o} w="100%" h={240} />
      <section className="lo-d-top">
        <h1>{o.title}</h1>
        {o.type && <span className="lo-where">{<TagIcon c="var(--emerald)" s={20} />}{o.type}</span>}
      </section>
      <a className="lo-link" href={maps} target="_blank" rel="noreferrer" onClick={used}>{Icon.pin("var(--emerald)")}<span><b>Directions</b>{place}</span>{Icon.chevron("var(--faint)")}</a>
      <a className="lo-link" href={`tel:${o.phone.replace(/[^\d+]/g, "")}`} onClick={used}><PhoneIcon /><span><b>Call {o.business}</b>{o.phone}</span>{Icon.chevron("var(--faint)")}</a>
      <section className="lo-how">
        <h2 className="lo-h">Good to know</h2>
        {o.terms.map((t) => <div key={t} className="lo-term">{Icon.tick("var(--emerald)", 22)}<span>{t}</span></div>)}
        {until && <div className="lo-term">{Icon.cal("var(--emerald)")}<span>Valid until {until}</span></div>}
      </section>
      <ActionBar>
        <button className="btn primary" style={{ flex: 1 }} onClick={() => { used(); setPass(true); }}>Show my Plus pass</button>
      </ActionBar>
      {pass && <PlusPass onClose={() => setPass(false)} />}
    </div>
  );
}

const PhoneIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" {...S} stroke="var(--emerald)" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" /></svg>
);

// Not on Plus: the same section the Offers page shows.
function PlusLocked() {
  return (
    <section className="lo-plus">
      <span className="pr-card lo-card" aria-hidden="true"><img src="/mascot.png" alt="" /><i>Plus</i></span>
      <h2>Local offers come with Plus</h2>
      <p>Local businesses saying thanks to the people who help each other.</p>
      <button className="btn primary pr-go lo-go" onClick={() => go("/plus")}>Go Plus</button>
    </section>
  );
}

// The Plus pass (16 Dec). Built from how real member cards work (Costco's in-app card, ID123, Apple Wallet store cards):
// - a live clock on the card's top strip and a moving hologram band, so a screenshot is frozen and wrong at a glance;
// - an ID-style portrait photo, name and member number, so staff can match the person;
// - Active with Valid until, so a lapsed member is plain to see; the card is the brand's gold Plus card.
// Under it, three bare icons tell counter staff what to check. Membership only, no discount on it.
function PlusPass({ onClose }: { onClose: () => void }) {
  const { profile } = useSession();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  const live = !!profile?.plus_until && new Date(profile.plus_until) > now;
  const pic = avatarUrl(profile?.photo_path);
  const no = (profile?.id ?? "").replace(/-/g, "").slice(0, 8).toUpperCase().replace(/(.{4})/, "$1 ");
  const time = now.toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit", second: "2-digit" });
  const day = now.toLocaleDateString("en-AU", { day: "numeric", month: "short" });
  const name = profile?.full_name || "Member";
  // Plus runs a year at a time (plus_yearly_99), so this year's card was issued a year before it runs out.
  const issued = profile?.plus_until ? (() => { const x = new Date(profile.plus_until); x.setFullYear(x.getFullYear() - 1); return x.toISOString(); })() : null;
  const me = profile as { nationality?: string | null; id_status?: string | null } | null;
  const nat = me?.nationality && me.nationality !== "Other" ? me.nationality : null;
  return (
    <div className="lo-pass" role="dialog" aria-modal="true" aria-label="Your Plus pass">
      <button className="lo-pass-x" onClick={onClose} aria-label="Close">{Icon.x("#101828", 24)}</button>
      <h1 className="pp-h">Your Plus pass</h1>
      <p className="pp-sub">{live ? "Show this at the counter." : "Your Plus has ended."}</p>
      {/* Plus member card (16 Dec, Grant chose option D): ID-1 size, emerald, fine tone-on-tone herringbone weave, gold foil
          the brand lockup exactly as everywhere else (head mark and Mahi Man in Montserrat 800), gold hairlines, photo with a gold edge. */}
      <MemberCard kind="PLUS" name={name} photo={pic} no={no} issued={issued} until={profile?.plus_until} live={live}
        since={profile?.created_at ? new Date(profile.created_at).getFullYear() : null} nat={nat} verified={me?.id_status === "verified"} />
      <span className={`rid-live${live ? "" : " off"}`}>{live ? <><i aria-hidden="true" />Live, {day}, {time}</> : "Not active"}</span>
      {live ? (
        <>
          <h2 className="pp-check-h">HOW STAFF CHECK IT</h2>
          <ul className="pp-check">
            <li><span className="pp-ic"><svg viewBox="0 0 24 24" {...S} stroke="var(--emerald)" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3" /><circle cx="9" cy="11" r="2.5" /><path d="M5.5 17c.8-1.8 2-2.6 3.5-2.6s2.7.8 3.5 2.6M15 10h3M15 13.5h3" /></svg></span><span><b>The photo matches</b>The person showing it is the member.</span></li>
            <li><span className="pp-ic"><svg viewBox="0 0 24 24" {...S} stroke="var(--emerald)" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg></span><span><b>The clock is ticking</b>A screenshot stands still.</span></li>
            <li><span className="pp-ic"><svg viewBox="0 0 24 24" {...S} stroke="var(--emerald)" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="3" /><path d="M8 3v4M16 3v4M3.5 10h17M9 15l2 2 4-4" /></svg></span><span><b>It says Active</b>With a Valid until date still to come.</span></li>
          </ul>
        </>
      ) : (
        <button className="btn primary pp-go" onClick={() => go("/plus")}>Go Plus</button>
      )}
    </div>
  );
}

// 3. After a matching job: one offer on the done screen.
export function AfterJobOffer({ jobId }: { jobId: string }) {
  const [o, setO] = useState<PartnerOffer | null>(null);
  useEffect(() => { rpc<PartnerOffer | null>("partner_after_job", { p_job: jobId }).then(setO).catch(() => {}); }, [jobId]);
  if (!o) return null;
  return (
    <button className="row" onClick={() => go(`/offers/${o.id}`)} style={{ gap: 14, padding: 16, width: "100%", border: 0, background: "var(--card)", alignItems: "center", textAlign: "left", cursor: "pointer" }}>
      <Pic o={o} w={64} h={64} />
      <span className="stack" style={{ gap: 2, flex: 1, minWidth: 0 }}>
        <span className="small em">Offer for you</span>
        <span style={{ fontSize: 17, fontWeight: 500, color: "var(--ink)" }}>{o.after_line ? `${o.after_line} ${o.title.charAt(0).toLowerCase() + o.title.slice(1)}` : o.title}</span>
        <span className="t15 light muted">{where(o)}</span>
      </span>
      {Icon.chevron("var(--faint)")}
    </button>
  );
}

