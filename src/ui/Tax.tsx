import { useCallback, useEffect, useState } from "react";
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

export function TaxDetails({ onBack, onBank }: { onBack: () => void; onBank: () => void }) {
  const toast = useToast();
  const { tax: t, reload, failed } = useTax();
  const [info, setInfo] = useState(false);
  const [street, setStreet] = useState<string | null>(null);
  const [suburb, setSuburb] = useState<{ id: number; name: string } | null | undefined>(undefined);
  const [abn, setAbn] = useState<string | null>(null);
  const [list, setList] = useState<{ id: number; name: string; postcode: string | null }[]>([]);
  const [pick, setPick] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => { if (t?.area_id) areaSuburbs<{ id: number; name: string; postcode: string | null }>(t.area_id, "id,name,postcode").then(setList).catch(() => {}); }, [t?.area_id]);
  if (!t) return <Screen title="Tax details" tone="lime" onBack={onBack}><Loading failed={failed} onRetry={reload} /></Screen>;
  // Tax details as one short form (Grant, 2 Jan 2027): what comes from the ID shown once, the rest typed right here.
  const name = [t.first_name, t.last_name].filter(Boolean).join(" ");
  const st = street ?? t.street ?? "";
  const sub = suburb === undefined ? (t.suburb_id ? { id: t.suburb_id, name: t.suburb ?? "" } : null) : suburb;
  const pc = sub ? list.find((x) => x.id === sub.id)?.postcode ?? (sub.id === t.suburb_id ? t.postcode : null) : null;
  const ab = abn ?? (t.abn ? fmtAbn(t.abn) : "");
  const bank = t.bsb ? `BSB ${t.bsb.replace(/^(\d{3})(\d{3})$/, "$1-$2")}${t.account_end ? `, ending ${t.account_end}` : ""}` : t.payid ? `PayID ${t.payid}` : null;
  const addrCh = st !== (t.street ?? "") || (sub?.id ?? null) !== (t.suburb_id ?? null);
  const abnCh = ab.replace(/\D/g, "") !== (t.abn ?? "");
  const need = t.missing.length ? `${t.missing[0].replace(/^./, (c) => c.toUpperCase())} needed` : null;
  const web = !(import.meta.env.VITE_TARGET === "app" || import.meta.env.VITE_APP === "business" || inPhoneApp());
  const save = async () => {
    setErr("");
    if (addrCh && st.trim().length < 3) return setErr("Add your street address");
    if (addrCh && !sub) return setErr("Choose your suburb");
    const d = ab.replace(/\D/g, ""); if (d && d.length !== 11) return setErr("An ABN has 11 digits");
    setBusy(true);
    try {
      await rpc("save_tax", addrCh ? { p_street: st.trim(), p_suburb: sub!.id, p_postcode: pc ?? "", p_abn: ab } : { p_street: null, p_suburb: null, p_postcode: null, p_abn: ab });
      if (abnCh && d.length === 11) await sb.functions.invoke("abn-check", { body: {} }).catch(() => {});
      toast("Saved"); setStreet(null); setSuburb(undefined); setAbn(null); reload();
    } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  };
  return (
    <Screen title="Tax details" tone="lime" onBack={onBack} right={<button className="of-i" onClick={() => setInfo(true)} aria-label="Why we ask">{Icon.info("#101828", 22)}</button>}>
      <div className="screen-body tx3">
        <section className="w2-dark tx-top">
          <img className="w2-mas" src="/mascot.png" alt="" />
          <b className="big">{need ?? "All done"}</b>
          <span className="w2-sub">{need ? "Add it so you can keep taking jobs." : "Sent to the ATO twice a year."}</span>
        </section>

        <div className="tx3-id">
          <b>{name || "Your name"}</b>
          <span>{t.birth_date ? `Born ${new Date(t.birth_date + "T12:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric" })}` : "Date of birth comes from your ID check"}</span>
          <small>From your ID check</small>
        </div>

        <h2 className="pe2-h">Home address</h2>
        <label className="field"><span className="k">Street address</span><input value={st} onChange={(e) => { setErr(""); setStreet(e.target.value); }} placeholder="Number and street" autoComplete="street-address" /></label>
        <button type="button" className="pf-pick" onClick={() => setPick(true)}><span className="k">Suburb</span><span className={sub ? "v" : "v ph"}>{sub ? `${sub.name}${pc ? ` ${pc}` : ""}` : "Choose your suburb"}</span>{Icon.chevron("#101828")}</button>

        <h2 className="pe2-h">ABN</h2>
        <label className="field"><span className="k">{t.tradie ? "Needed for licensed jobs" : "Only if you have one"}</span><input inputMode="numeric" value={ab} placeholder="11 digits" maxLength={14} onChange={(e) => { setErr(""); setAbn(e.target.value.replace(/[^\d ]/g, "")); }} /></label>
        {!abnCh && t.abn && t.abn_name && <p className={`pe2-note${t.abn_status === "active" ? " ok" : " bad"}`}>{t.abn_name}, {t.abn_status === "active" ? "active" : "cancelled"}</p>}
        {!ab && (web ? <button className="pe2-link tx3-get" onClick={() => window.open("https://www.abr.gov.au/business-super-funds-charities/applying-abn", "_blank")}>Get a free ABN</button>
          : <p className="pe2-note">No ABN? You can get one free at abr.gov.au.</p>)}

        <h2 className="pe2-h">Paid into</h2>
        <div className="tx3-bank"><span>{bank ?? "No account added yet"}</span><button className="pe2-link" onClick={onBank}>{bank ? "Change" : "Add"}</button></div>

        {err && <p className="err">{err}</p>}
        {(addrCh || abnCh) && <div className="pe2-save"><button className="btn primary block" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save changes"}</button></div>}
      </div>
      {info && <Screen title="Why we ask" onBack={() => setInfo(false)}><div className="screen-body of-info">
        <p>Mahi Man reports what you earn on jobs to the ATO twice a year, as the law requires. Every job platform in Australia does this.</p>
        <p>You work for yourself, so you're responsible for your own tax. We never ask for your tax file number.</p>
      </div></Screen>}
      {pick && <SearchPicker title="Suburb" placeholder="Search suburbs" options={list.map((x) => ({ id: x.id, label: x.name }))} value={sub ? [sub.id] : []}
        onClose={() => setPick(false)} onChange={(v) => { const x = list.find((y) => y.id === Number(v[0])); if (x) { setErr(""); setSuburb(x); } }} />}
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
