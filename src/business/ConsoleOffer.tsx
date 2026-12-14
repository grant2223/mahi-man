import { useEffect, useState } from "react";
import { brandUrl, rpc, sb, errText } from "../lib/supabase";
import { shrinkImage } from "../lib/format";
import { useSession } from "../lib/session";
import { Icon, Loading, sure, useToast } from "../ui/kit";
import { BankPay, claimArgs, type PayDetails } from "../ui/Payments";

/* Your offer (console, both modes). A business on Get work Premium or Mahi Man for Business lists one offer for free;
   Plus members see it in Local offers, nearest first. Featuring it is an add-on, paid by the month. */

interface Invoice { id: number; reference: string; amount: number; pay: PayDetails }
interface MyOffer {
  id: number; business_name: string; business_type: string | null; phone: string; website: string | null; address: string | null; suburb_id: number | null;
  offer_title: string; offer_terms: string[]; offer_code: string | null; offer_until: string | null; photo_path: string | null; status: string; note?: string | null;
  showing: boolean; featured: boolean; featured_until: string | null; feature_on: boolean; views_30: number; taps_30: number; uses_30: number;
}
interface State { member: boolean; feature_cents: number; offer: MyOffer | null; invoice: Invoice | null }
type Form = { business_name: string; business_type: string; phone: string; website: string; address: string; suburb_id: number | null; offer_title: string; terms: string; offer_code: string; offer_until: string; photo_path: string };

const $ = (c: number) => `$${(c / 100).toFixed(c % 100 ? 2 : 0)}`;
const day = (d: string) => new Date(d).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });

export function OfferPage({ defaults, onUpgrade, upgradeLabel }: { defaults: { name: string; phone?: string; address?: string; website?: string }; onUpgrade: () => void; upgradeLabel: string }) {
  const toast = useToast();
  const { session } = useSession();
  const [s, setS] = useState<State | null>(null);
  const [failed, setFailed] = useState(false);
  const [f, setF] = useState<Form | null>(null);
  // Suburbs: 17,000 of them, so they're searched as you type, never loaded as one list.
  const [subName, setSubName] = useState("");
  const [subQ, setSubQ] = useState<string | null>(null);
  const [subHits, setSubHits] = useState<{ id: number; name: string; postcode: string | null; area: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [paying, setPaying] = useState<Invoice | null>(null);
  const load = () => {
    setFailed(false);
    rpc<State>("my_offer").then(async (x) => {
      const o = x.offer;
      // No phone saved for the business yet: start with the mobile on this account.
      let mine = "";
      if (!o?.phone && !defaults.phone) {
        const { data } = await sb.from("profile_contact").select("phone").maybeSingle();
        mine = data?.phone ?? "";
      }
      setS(x);
      setF({ business_name: o?.business_name ?? defaults.name, business_type: o?.business_type ?? "", phone: o?.phone ?? defaults.phone ?? mine, website: o?.website ?? defaults.website ?? "",
        address: o?.address ?? defaults.address ?? "", suburb_id: o?.suburb_id ?? null, offer_title: o?.offer_title ?? "", terms: (o?.offer_terms ?? []).join("\n"),
        offer_code: o?.offer_code ?? "", offer_until: o?.offer_until ?? "", photo_path: o?.photo_path ?? "" });
    }).catch(() => setFailed(true));
  };
  useEffect(load, []); // eslint-disable-line react-hooks/exhaustive-deps
  const subId = f?.suburb_id ?? null;
  useEffect(() => {
    if (!subId) { setSubName(""); return; }
    sb.from("suburbs").select("name,postcode,areas(name)").eq("id", subId).maybeSingle().then(({ data }) => {
      const d = data as unknown as { name: string; postcode: string | null } | null;
      setSubName(d ? `${d.name}${d.postcode ? ` ${d.postcode}` : ""}` : "");
    });
  }, [subId]);
  useEffect(() => {
    const t = (subQ ?? "").trim();
    if (t.length < 2) { setSubHits([]); return; }
    const h = setTimeout(() => {
      sb.from("suburbs").select("id,name,postcode,areas(name)").ilike("name", `${t.replace(/[%_]/g, "")}%`).order("name").limit(8).then(({ data }) =>
        setSubHits(((data ?? []) as unknown as { id: number; name: string; postcode: string | null; areas: { name: string } | null }[]).map((x) => ({ id: x.id, name: x.name, postcode: x.postcode, area: x.areas?.name ?? "" }))));
    }, 200);
    return () => clearTimeout(h);
  }, [subQ]);
  if (!s || !f) return <Loading failed={failed} onRetry={load} />;

  // Not on a plan yet: what an offer does for them, how it works, how Plus members see it, and what it costs.
  if (!s.member) return (
    <div className="of2">
      <section className="of2-hero">
        <span><small>YOUR OFFER</small><b>Bring in new customers with an offer</b>
          <p>Mahi Man Plus members near you see your offer in Local offers, then show your code when they come to you.</p>
          <button className="btn of2-go" onClick={onUpgrade}>{upgradeLabel}{Icon.arrow("currentColor")}</button></span>
        <img src="/work/retail.jpg" alt="" />
      </section>
      <div className="of2-two">
        <section className="ov-list">
          <h2>How it works</h2>
          {[["Write your offer", upgradeLabel === "Go Premium" ? "Something worth a visit, like 10% off a first job or a free check with any service." : "Something worth a visit, like a free coffee on a first visit or 10% off a first order."],
            ["Plus members nearby see it", "It shows in Local offers with your business name and photo, nearest first."],
            ["They show your code", "They come to you, show the code, and you give them the offer."]].map(([t, d], i) => (
            <div key={t} className="of2-step"><span className="of2-n">{i + 1}</span><span><b>{t}</b><small>{d}</small></span></div>))}
        </section>
        <section className="ov-list">
          <h2>How Plus members see it</h2>
          <div className="of2-phone">
            <small className="of2-lbl">LOCAL OFFERS</small>
            <div className="of2-row"><img src={upgradeLabel === "Go Premium" ? "/tradies/plumbing.jpg" : "/work/hospitality.jpg"} alt="" /><span><b>{upgradeLabel === "Go Premium" ? "10% off your first job" : "Free coffee on your first visit"}</b><small>{defaults.name}, 2 km</small></span>{Icon.chevron("#98a2b3")}</div>
            <p className="of2-note">An example, with your business name. You write your own offer.</p>
          </div>
          <div className="of2-cost">
            <span><b>Free</b><small>with {upgradeLabel === "Go Premium" ? "Get work Premium" : "Mahi Man for Business"}</small></span>
            <span><b>{$(s.feature_cents)}</b><small>a month to feature it at the top</small></span>
          </div>
        </section>
      </div>
    </div>
  );

  const o = s.offer;
  const set = (p: Partial<Form>) => setF({ ...f, ...p });
  const save = async () => {
    setBusy(true); setErr("");
    try {
      await rpc("my_offer_save", { p: { ...f, offer_code: f.offer_code.toUpperCase(), offer_terms: f.terms.split("\n").map((x) => x.trim()).filter(Boolean), suburb_id: f.suburb_id ?? "" } });
      toast(o ? "Saved. Your offer is updated." : "Your offer is live for Plus members.");
      load();
    } catch (e) { setErr(errText(e)); }
    setBusy(false);
  };
  const photo = async (file: File) => {
    try {
      const blob = await shrinkImage(file, 1600);
      const path = `offer-${session!.user.id}/${Date.now()}.jpg`;
      const { error } = await sb.storage.from("brand").upload(path, blob, { contentType: "image/jpeg" });
      if (error) throw error;
      set({ photo_path: path });
    } catch (e) { toast(errText(e), "err"); }
  };
  const feature = async () => {
    try { setPaying(await rpc<Invoice>("my_offer_feature", { p_on: true })); } catch (e) { toast(errText(e), "err"); }
  };
  const unfeature = async () => {
    if (!(await sure({ title: "Stop featuring?", body: o?.featured_until ? `It stays featured until ${day(o.featured_until)}, then goes back to a normal offer. No more invoices.` : "No more invoices for featuring.", yes: "Yes, stop featuring", no: "Keep it featured" }))) return;
    try { await rpc("my_offer_feature", { p_on: false }); toast("Featuring stopped"); load(); } catch (e) { toast(errText(e), "err"); }
  };
  const onOff = async (on: boolean) => {
    if (!on && !(await sure({ title: "Take your offer down?", body: "Plus members stop seeing it straight away. You can put it back up at any time.", yes: "Yes, take it down", no: "Keep it up" }))) return;
    try { await rpc("my_offer_stop", { p_on: on }); toast(on ? "Your offer is back up" : "Your offer is down"); load(); } catch (e) { toast(errText(e), "err"); }
  };
  const In = ({ k, label, ph, type }: { k: keyof Form; label: string; ph?: string; type?: string }) => (
    <label className="bz-f"><span>{label}</span><input type={type} value={String(f[k] ?? "")} placeholder={ph}
      onChange={(e) => set({ [k]: k === "offer_code" ? e.target.value.toUpperCase().replace(/\s/g, "") : e.target.value } as Partial<Form>)} /></label>
  );

  if (paying) return (
    <div className="cx-panel cx-pad bz-pay">
      <button className="btn stone small" style={{ alignSelf: "flex-start" }} onClick={() => setPaying(null)}>{Icon.back("var(--ink)")}Back</button>
      <BankPay title="Featured offer" sub={`One month, ${paying.reference}`} amount={paying.amount} pay={paying.pay} reference={paying.reference}
        note="Your offer is featured as soon as you confirm your payment. We check it within 24 hours."
        onConfirm={async (c) => { await rpc("my_offer_feature_claim", { p_id: paying.id, ...claimArgs(c) }); setPaying(null); toast("Your offer is featured. We'll confirm your payment within 24 hours."); load(); }} />
    </div>
  );

  const stoppedByUs = o?.status === "stopped" && o.note === "Stopped by Mahi Man";
  return (<>
    {o && (
      <section className="cx-kfig">
        <div><small>Your offer</small><b>{o.showing ? (o.featured ? "Featured" : "Live") : "Down"}</b><span>{o.showing ? (o.featured && o.featured_until ? `Featured until ${day(o.featured_until)}` : "Plus members can see it") : stoppedByUs ? "Taken down by Mahi Man" : "Nobody can see it"}</span></div>
        <div><small>Seen</small><b>{o.views_30}</b><span>Last 30 days</span></div>
        <div><small>Opened</small><b>{o.taps_30}</b><span>Last 30 days</span></div>
        <div><small>Used</small><b>{o.uses_30}</b><span>Called, got directions or copied the code</span></div>
      </section>
    )}
    <div className="bz-cols">
      <section className="bz-card">
        <h2 className="sh">The offer</h2>
        <p className="bz-meta">Free with your plan. Plus members see it in Local offers, nearest first. The code shows once they open it.</p>
        <label className="bz-f co-photo"><span>Photo</span>
          {brandUrl(f.photo_path) ? <><img src={brandUrl(f.photo_path)!} alt="" /><em className="chg">Change photo</em></> : <em>{Icon.plus("var(--emerald)")}Add a photo</em>}
          <input type="file" accept="image/*" hidden onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) photo(file); }} />
        </label>
        {In({ k: "offer_title", label: "Offer", ph: "10% off any job" })}
        {In({ k: "offer_code", label: "Code people quote", ph: "MAHI10" })}
        <label className="bz-f"><span>Terms, one per line</span><textarea rows={3} value={f.terms} placeholder={"Call to book and quote the code\nOne use per customer"} onChange={(e) => set({ terms: e.target.value })} /></label>
        {In({ k: "offer_until", label: "Ends", type: "date" })}
      </section>
      <section className="bz-card">
        <h2 className="sh">Where people find you</h2>
        <p className="bz-meta">Call and Directions on the offer use these.</p>
        {In({ k: "business_name", label: "Business name" })}
        {In({ k: "business_type", label: "Type of business", ph: "Plumbing, cafe, tours" })}
        {In({ k: "phone", label: "Phone", type: "tel" })}
        {In({ k: "address", label: "Street address", ph: "14 Grafton St" })}
        <div className="bz-f co-sub"><span>Suburb</span>
          <input value={subQ ?? subName} placeholder="Start typing your suburb" onFocus={() => setSubQ(subQ ?? "")} onChange={(e) => setSubQ(e.target.value)}
            onBlur={() => setTimeout(() => setSubQ(null), 150)} />
          {subQ !== null && subHits.length > 0 && (
            <ul>{subHits.map((x) => <li key={x.id}><button onMouseDown={(e) => e.preventDefault()} onClick={() => { set({ suburb_id: x.id }); setSubQ(null); }}>
              <b>{x.name}{x.postcode ? ` ${x.postcode}` : ""}</b><small>{x.area}</small></button></li>)}</ul>
          )}
        </div>
        {In({ k: "website", label: "Website", ph: "Optional" })}
      </section>
    </div>
    <div className="bz-savebar co-save">{err && <span className="err">{err}</span>}<button className="btn primary" disabled={busy} onClick={save}>{Icon.tick("#fff")}{busy ? "Saving" : o ? "Save" : "Put my offer live"}</button></div>
    {o && (
      <section className="cx-panel">
        <header><span><h2>Feature it</h2><small>The top spot in Local offers, and an alert to Plus members near you when it starts. {$(s.feature_cents)} a month, stop at any time.</small></span>
          {s.invoice ? <button className="btn primary" onClick={() => setPaying(s.invoice)}>Pay {$(s.invoice.amount)}</button>
            : o.feature_on ? <button className="btn stone" onClick={unfeature}>Stop featuring</button>
            : <button className="btn primary" onClick={feature}>Feature it for {$(s.feature_cents)} a month</button>}
        </header>
      </section>
    )}
    {o && !stoppedByUs && (
      <section className="cx-panel">
        <header><span><h2>{o.status === "stopped" ? "Your offer is down" : "Take it down"}</h2><small>{o.status === "stopped" ? "Plus members can't see it. Put it back up at any time." : "Stop showing it to Plus members. You can put it back up at any time."}</small></span>
          {o.status === "stopped" ? <button className="btn primary" onClick={() => onOff(true)}>Put my offer back up</button> : <button className="btn stone" onClick={() => onOff(false)}>Take my offer down</button>}</header>
      </section>
    )}
  </>);
}
