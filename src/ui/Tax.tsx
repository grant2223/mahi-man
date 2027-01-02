import { useCallback, useEffect, useState, type ReactNode } from "react";
import { rpc, sb, errText } from "../lib/supabase";
import { areaSuburbs } from "../lib/suburbs";
import { inPhoneApp } from "../lib/exits";
import { Icon, Loading, Screen, SearchPicker, useToast, WhyScreen } from "./kit";

/* Tax details for workers and tradies. Mahi Man reports what they earn to the ATO twice a year (Sharing Economy Reporting Regime).
   Name and date of birth come from the ID check; bank details from Getting paid. Only the home address and ABN are asked for here. Never a TFN. */
export interface MyTax {
  first_name: string | null; last_name: string | null; birth_date: string | null; verified: boolean;
  street: string | null; suburb_id: number | null; suburb: string | null; state: string | null; postcode: string | null; area_id: number | null;
  abn: string | null; abn_name: string | null; abn_status: string | null; tradie: boolean;
  bsb: string | null; account_end: string | null; payid: string | null; missing: string[];
}
export function useTax() {
  const [t, setT] = useState<MyTax | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => { setFailed(false); rpc<MyTax | null>("my_tax").then(setT).catch(() => setFailed(true)); }, []);
  useEffect(load, [load]);
  return { tax: t, reload: load, failed };
}
const fmtAbn = (v: string) => { const d = v.replace(/\D/g, ""); return d.length === 11 ? `${d.slice(0, 2)} ${d.slice(2, 5)} ${d.slice(5, 8)} ${d.slice(8)}` : v; };
const dob = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });

export function TaxDetails({ onBack, onBank }: { onBack: () => void; onBank: () => void }) {
  const { tax: t, reload, failed } = useTax();
  const [info, setInfo] = useState(false);
  const [addr, setAddr] = useState(false);
  const [abnOpen, setAbnOpen] = useState(false);
  if (!t) return <Screen title="Tax details" onBack={onBack}><Loading failed={failed} onRetry={reload} /></Screen>;
  const name = [t.first_name, t.last_name].filter(Boolean).join(" ");
  const address = t.street && t.suburb ? `${t.street}, ${t.suburb}${t.postcode ? ` ${t.postcode}` : ""}` : null;
  const bank = t.bsb ? `BSB ${t.bsb.replace(/^(\d{3})(\d{3})$/, "$1-$2")}${t.account_end ? `, ending ${t.account_end}` : ""}` : t.payid ? `PayID ${t.payid}` : null;
  const need = t.missing.length ? `${t.missing[0].replace(/^./, (c) => c.toUpperCase())} needed` : null;
  // Tax details, built to BRAND.md 4 (Grant, 2 Jan 2027) and Airbnb's Personal info: the state on the dark card, then one row
  // per detail: a bare icon, a small grey capital label, the value dark and heavier under it, and Edit (or where it comes from).
  // Each detail changes on its own screen, so there is no Save bar and no field inside a row.
  const ic = (d: ReactNode) => <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
  const row = (icon: ReactNode, k: string, v: string | null, empty: string, go?: () => void, from?: string, optional = false) => {
    const inner = <>{ic(icon)}<span className="t"><small>{k}</small><b className={v ? "" : optional ? "soft" : "need"}>{v ?? empty}</b></span>{go ? <em>{v ? "Edit" : "Add"}</em> : <i className="from">{from}</i>}</>;
    return go ? <button className="tx2-r" onClick={go}>{inner}</button> : <div className="tx2-r">{inner}</div>;
  };
  return (
    <Screen title="Tax details" onBack={onBack} right={<button className="of-i" onClick={() => setInfo(true)} aria-label="Why we ask">{Icon.info("#fff", 22)}</button>}>
      <div className="screen-body tx2">
        <section className="w2-dark tx-top">
          <img className="w2-mas" src="/mascot.png" alt="" />
          <b className="big">{need ?? "All done"}</b>
          <span className="w2-sub">{need ? "Add it so you can keep taking jobs." : "Sent to the ATO twice a year."}</span>
        </section>
        <div className="tx2-list">
          {row(<><circle cx="12" cy="8" r="4" /><path d="M4 21c1-4.5 4.2-7 8-7s7 2.5 8 7" /></>, "Legal name", name || null, "After your ID check", undefined, "From your ID")}
          {row(<path d="M4 21h16M5 21v-8h14v8M12 13V9M12 6.5a1.5 1.5 0 0 0 0-3" />, "Date of birth", t.birth_date ? dob(t.birth_date) : null, "After your ID check", undefined, "From your ID")}
          {row(<><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></>, "Home address", address, "Not added yet", () => setAddr(true))}
          {row(<><path d="M6 3h9l4 4v14H6z" /><path d="M9 11h7M9 15h7" /></>, t.tradie ? "ABN" : "ABN, if you have one", t.abn ? `${fmtAbn(t.abn)}${t.abn_name ? `, ${t.abn_status === "active" ? "active" : "cancelled"}` : ""}` : null, t.tradie ? "Needed for licensed jobs" : "Not added", () => setAbnOpen(true), undefined, !t.tradie)}
          {row(<><rect x="2.5" y="6" width="19" height="13" rx="2" /><path d="M2.5 10h19M6.5 15h4" /></>, "Paid into", bank, "Not added yet", onBank)}
        </div>
      </div>
      {info && <Screen title="Why we ask" onBack={() => setInfo(false)}><div className="screen-body of-info">
        <p>Mahi Man reports what you earn on jobs to the ATO twice a year, as the law requires. Every job platform in Australia does this.</p>
        <p>You work for yourself, so you're responsible for your own tax. We never ask for your tax file number.</p>
      </div></Screen>}
      {addr && <AddressScreen t={t} onBack={() => setAddr(false)} onSaved={() => { setAddr(false); reload(); }} />}
      {abnOpen && <AbnScreen t={t} onBack={() => setAbnOpen(false)} onSaved={() => { setAbnOpen(false); reload(); }} />}
    </Screen>
  );
}

// The ABN on its own screen: one field, checked with the ABR once saved. No ABN: where to get one free (the app never opens a website).
function AbnScreen({ t, onBack, onSaved }: { t: MyTax; onBack: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [abn, setAbn] = useState(t.abn ? fmtAbn(t.abn) : "");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const d = abn.replace(/\D/g, "");
    if (d && d.length !== 11) return toast("An ABN has 11 digits", "err");
    setBusy(true);
    try {
      await rpc("save_tax", { p_street: null, p_suburb: null, p_postcode: null, p_abn: abn });
      if (d.length === 11) await sb.functions.invoke("abn-check", { body: {} }).catch(() => {});
      toast("Saved"); onSaved();
    } catch (e) { toast(errText(e), "err"); } finally { setBusy(false); }
  };
  const web = !(import.meta.env.VITE_TARGET === "app" || import.meta.env.VITE_APP === "business" || inPhoneApp());
  return (
    <Screen title="ABN" onBack={onBack}>
      <div className="screen-body tx2">
        <section className="w2-dark tx-top">
          <img className="w2-mas" src="/mascot.png" alt="" />
          <b className="big">{t.tradie ? "Your ABN" : "Got an ABN?"}</b>
          <span className="w2-sub">{t.tradie ? "Needed for licensed jobs." : "Optional. We check it with the ABR."}</span>
        </section>
        <label className="field"><span className="k">ABN</span>
          <input inputMode="numeric" value={abn} placeholder="11 digits" maxLength={14} onChange={(e) => setAbn(e.target.value.replace(/[^\d ]/g, ""))} /></label>
        {web ? <button className="arrow-link tx-get" onClick={() => window.open("https://www.abr.gov.au/business-super-funds-charities/applying-abn", "_blank")}>Get a free ABN {Icon.arrow("currentColor")}</button>
          : <p className="tx-get muted light">No ABN? You can get one free at abr.gov.au.</p>}
      </div>
      <div className="mn-foot ps-btns one"><button className="btn primary" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save"}</button></div>
    </Screen>
  );
}

function AddressScreen({ t, onBack, onSaved }: { t: MyTax; onBack: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [street, setStreet] = useState(t.street ?? "");
  const [suburb, setSuburb] = useState<{ id: number; name: string } | null>(t.suburb_id ? { id: t.suburb_id, name: t.suburb ?? "" } : null);
  const [list, setList] = useState<{ id: number; name: string; postcode: string | null }[]>([]);
  const [pick, setPick] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (t.area_id) areaSuburbs<{ id: number; name: string; postcode: string | null }>(t.area_id, "id,name,postcode").then(setList).catch(() => {}); }, [t.area_id]);
  const save = async () => {
    if (street.trim().length < 3) return toast("Add your street address", "err");
    if (!suburb) return toast("Select your suburb", "err");
    // The postcode comes with the suburb, so nobody types it.
    const postcode = list.find((x) => x.id === suburb.id)?.postcode ?? t.postcode ?? "";
    setBusy(true);
    try { await rpc("save_tax", { p_street: street, p_suburb: suburb.id, p_postcode: postcode, p_abn: t.abn ?? "" }); toast("Saved"); onSaved(); }
    catch (e) { toast(errText(e), "err"); } finally { setBusy(false); }
  };
  return (
    <Screen title="Home address" onBack={onBack} why="By law, Mahi Man must report what you earn to the ATO twice a year, including your home address. Nobody else sees it.">
      <div className="screen-body tx">
        <label className="field"><span className="k">Street address</span><input value={street} onChange={(e) => setStreet(e.target.value)} placeholder="Number and street" autoComplete="street-address" /></label>
        <button className="field sel" onClick={() => setPick(true)}><span className="k">Suburb</span>
          <span className={`v${suburb ? "" : " ph"}`}>{suburb ? `${suburb.name}${(list.find((x) => x.id === suburb.id)?.postcode ?? t.postcode) ? ` ${list.find((x) => x.id === suburb.id)?.postcode ?? t.postcode}` : ""}` : "Choose one"}</span></button>
      </div>
      <div className="mn-foot ps-btns one"><button className="btn primary" disabled={busy} onClick={save}>{Icon.tick("currentColor", 20)}Save</button></div>
      {pick && <SearchPicker title="Suburb" placeholder="Search suburbs" options={list.map((s) => ({ id: s.id, label: s.name }))} value={suburb ? [suburb.id] : []}
        onClose={() => setPick(false)} onChange={(v) => { const s = list.find((x) => x.id === Number(v[0])); if (s) setSuburb(s); }} />}
    </Screen>
  );
}

// The slim reminder on the worker's profile while tax details are missing.
export function TaxNudge({ missing, onOpen }: { missing: string[]; onOpen: () => void }) {
  const [why, setWhy] = useState(false);
  if (!missing.length) return null;
  const what = missing.includes("home address") ? "your home address" : missing.includes("ABN") ? "your ABN" : missing.includes("bank account") ? "your bank account" : "your details";
  return (
    <div className="tx-nudge">
      <span>Add {what}</span>
      <button className="tx-i" onClick={() => setWhy(true)} aria-label="Why we ask">{Icon.info("var(--muted)", 22)}</button>
      <button className="btn primary small" onClick={onOpen}>Add</button>
      {why && <WhyScreen text="By law, Mahi Man must report what you earn to the ATO twice a year, including your home address. Nobody else sees it. We never ask for your tax file number." onBack={() => setWhy(false)} />}
    </div>
  );
}
