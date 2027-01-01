import { PasswordPage } from "./Auth";
import { ProfileFront, type Must } from "./ProfileNext";
import { HelpCentre } from "./HelpCentre";
import { track } from "../lib/track";
import { WorkHours } from "../worker/WorkHours";
import { WorkerProfile } from "./WorkerProfile";
import { WorkPastJobs } from "../worker/PastJobs";
import { TaxDetails, useTax } from "./Tax";
import { usePlusPrice } from "./Payments";
import { AboutEdit, ContactEdit, NameEdit, SuburbEdit } from "./Profile";
import { GENDERS, showPhone } from "../lib/people";
import { Capacitor } from "@capacitor/core";
import { Reliability } from "../worker/Reliability";
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, avatarUrl, rpc, sb, type PersonCard, confirmWrite, errText } from "../lib/supabase";
import { useSession } from "../lib/session";
import { go } from "../lib/router";
import { money, shrinkImage } from "../lib/format";
import { Icon, Screen, StepHero, sure, useToast, Loading } from "./kit";
import { VerifyFlow } from "./Verify";
import { sellsBusiness, type Mine } from "./BusinessAccount";
import { AbnStep, AreaStep } from "../worker/Signup";
import { AddDriverLicence, Credentials, DRIVER, JobsAndSkills } from "../worker/Skills";
import { PaymentMethods } from "../customer/Cards";
import { alertsState, pushSupported, signOut, turnOnAlerts } from "../lib/push";
import { useArea } from "../lib/area";
import { TabBar } from "./TabBar";
import { PeopleScreen, YourPeople } from "../customer/People";
import { ProfileHero, ShareCard, type Driving, type TradeWork, type WorkerHomeData } from "./ProfileHome";
import { bizAppUrl, isBizApp, openBizApp } from "../lib/app";
import { Door, MoneyPage, P, Step, TradieHub, WorkPage, ln, Ring } from "./ProfileV5";

/* The You page. Each band shows how things stand right now (money, jobs, work), and tapping it opens the detail.
   Account details, area, alerts, card and blocked people live on their own Account page. */

// kinds: which jobs a worker is alerted to, Best price jobs, Best quality jobs, or both.
// womenOnly: a woman worker (ID checked) only gets jobs from women customers.
type Prefs = { jobs: boolean; messages: boolean; offers: boolean; weekly?: boolean; kinds?: "both" | "price" | "quality"; womenOnly?: boolean };
interface HubJob { id: string; title: string; status: string; worker: string | null; keen: number; cover: string | null; on_way: boolean; arrived: boolean; total: number }
interface Hub {
  balance: number; gift_balance: number; jobs_total: number; jobs: HubJob[]; prefs: Prefs | null;
  worker: null | {
    turns_up: number | null; done: number; total: number; last: ("ok" | "late" | "miss")[];
    payday: { on: string | null; cents: number | null } | null;
    skills: { n: number; names: string | null } | null;
    licences: { n: number; pending: number; next: { name: string; expiry: string } | null } | null;
  };
}
type Sub = null | "edit" | "money" | "work" | "tradie" | "tax" | "account" | "card" | "verify" | "payid" | "skills" | "creds" | "cards" | "reliability" | "licence" | "vehicles" | "people" | "delete" | "password" | "history" | "setup" | "hours" | "public" | "help" | "helpc" | "contact";

// The chat-bubble mark used beside a number that's on WhatsApp.
export const waMark = (s = 18) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="#1a9c4a" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}><path d="M4 20l1.4-4A8 8 0 1 1 8 18.6z" /><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-1 1c-1-.5-2-1.5-2.5-2.5l1-1-1-2z" fill="#1a9c4a" stroke="none" /></svg>;



export function Settings() {
  const { session, profile, reload, ready } = useSession();
  const toast = useToast();
  const [hub, setHub] = useState<Hub | null>(null);
  const plusPrices = usePlusPrice();
  const [sub, setSub] = useState<Sub>(() => { const q = new URLSearchParams(location.search); return q.has("tax") ? "tax" : q.has("skills") ? "skills" : q.has("money") ? "money" : q.has("work") ? "work" : null; });
  // One level of memory: a screen opened from Money, Work or Account goes back there, not to the Profile tab.
  const [from, setFrom] = useState<Sub>(null);
  const open = (x: Sub) => { setFrom(sub); setSub(x); if (x) track(`profile/${x}`); };
  const close = () => { setSub(from); setFrom(null); track(from ? `profile/${from}` : "profile"); };
  const [radius, setRadius] = useState<number | null>(null);
  useEffect(() => { const f = () => setSub("tax"); window.addEventListener("mm-open-tax", f); return () => window.removeEventListener("mm-open-tax", f); }, []);
  const [wh, setWh] = useState<WorkerHomeData | null>(null);
  const [card, setCard] = useState<PersonCard | null>(null);
  const [place, setPlace] = useState<{ suburb: string; area: string }>({ suburb: "", area: "" });
  const [onlineBusy, setOnlineBusy] = useState(false);
  // Driving on their profile: their driver licence and vehicles.
  const [drive, setDrive] = useState<Driving | null>(null);
  const loadDrive = () => {
    if (!profile?.is_worker) return;
    Promise.all([
      sb.from("workers").select("vehicles").eq("id", profile.id).maybeSingle(),
      sb.from("worker_credentials").select("status,expiry,created_at,credential_types!inner(name)").eq("worker_id", profile.id).eq("credential_types.name", DRIVER).order("created_at", { ascending: false }).limit(1),
    ]).then(([w, c]) => {
      const last = (c.data ?? [])[0] as { status: Driving["status"]; expiry: string | null } | undefined;
      const expired = last?.status === "verified" && !!last.expiry && last.expiry < new Date().toISOString().slice(0, 10);
      setDrive({ status: last ? (expired ? "expired" : last.status) : null, expiry: last?.expiry ?? null, vehicles: ((w.data?.vehicles as string[] | null) ?? []) });
    });
  };
  useEffect(loadDrive, [profile?.is_worker, sub]); // eslint-disable-line react-hooks/exhaustive-deps -- fresh on every screen change: a licence approved a minute ago shows as approved
  useEffect(() => { if (profile?.is_worker) sb.from("workers").select("radius_km,approved").eq("id", profile.id).maybeSingle().then(({ data }) => { setRadius(data?.radius_km ?? null); setApproved(!!data?.approved); }); }, [profile?.is_worker, sub]); // eslint-disable-line react-hooks/exhaustive-deps // eslint-disable-line react-hooks/exhaustive-deps
  // Fees and business work on their profile: how they pay, Premium, and Create Business Profile or their licensed jobs and business profile.
  const [tw, setTw] = useState<TradeWork | null>(null);
  // Trade jobs only open for an approved worker: until then Do work shows the sign-up, so "Finish setting up" opens the tradie steps instead.
  const [, setApproved] = useState(false);
  useEffect(() => {
    if (isBizApp && profile?.is_worker) rpc<{ trades?: number[]; pending_licences?: string[]; business_name: string | null; plan: { plan: "standard" | "premium"; premium: boolean } | null }>("trade_status")
      .then(async (t) => {
        const top = t?.trades?.length ? await rpc<{ status: TradeWork["top"] }>("top_status").then((x) => x?.status).catch(() => undefined) : undefined;
        setTw({ tradie: !!t?.trades?.length, business: t?.business_name ?? null, plan: t?.plan ? (t.plan.premium ? "premium" : "standard") : null, top, checking: !!t?.pending_licences?.length });
      }).catch(() => {});
  }, [profile?.is_worker]);

  const [loadFailed, setLoadFailed] = useState(false);
  // Payment details: a PayID or a bank account, for bank-transfer jobs.
  const [paySet, setPaySet] = useState<boolean | null>(null);
  useEffect(() => { if (profile?.is_worker) sb.from("workers").select("payid,bsb,account_number").eq("id", profile.id).maybeSingle().then(({ data }) => setPaySet(!!(data?.payid || (data?.bsb && data?.account_number)))); }, [profile?.is_worker, sub]); // eslint-disable-line react-hooks/exhaustive-deps
  const tax = useTax().tax;
  const load = () => { setLoadFailed(false); return rpc<Hub>("my_hub").then((h) => {
    if (!h) throw new Error("empty");
    setHub(h);
  }).catch(() => setLoadFailed(true)); };
  const loadWorker = () => { if (profile?.is_worker) { setLoadFailed(false); rpc<WorkerHomeData>("worker_home").then((w) => { if (!w) throw new Error("empty"); setWh(w); }).catch(() => setLoadFailed(true)); } };
  const home = (profile as { home_suburb_id?: number | null } | null)?.home_suburb_id ?? null;
  useEffect(() => { if (session) { load(); rpc<PersonCard[]>("person_card", { p_person: session.user.id }).then((c) => setCard(c?.[0] ?? null)).catch(() => {}); } }, [session]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { loadWorker(); }, [profile?.is_worker]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!home) return;
    sb.from("suburbs").select("name, areas(name)").eq("id", home).maybeSingle().then(({ data }) =>
      setPlace({ suburb: (data as { name?: string } | null)?.name ?? "", area: ((data as { areas?: { name: string } | null } | null)?.areas?.name) ?? "" }));
  }, [home]);

  if (ready && !session) { go("/", true); return null; }
  if (!session || !profile) return <div className="app"><StepHero title="Profile" /></div>;
  const worker = !!profile.is_worker;
  const idLabel = { none: "Not verified", pending: "ID being checked", verified: "ID verified", retake: "ID retake needed", rejected: "ID not approved" }[profile.id_status];

  const bal = hub?.balance ?? 0, gift = Math.min(hub?.gift_balance ?? 0, bal);
  const plus = !!profile.plus_until && new Date(profile.plus_until) > new Date();
  const goOnline = async () => {
    setOnlineBusy(true);
    try { await rpc("set_online", { p_online: true }); toast("You're online"); loadWorker(); }
    // Not ready yet: take them to the next thing to finish rather than a message they can't act on.
    catch (e) { const m = errText(e); if (m.startsWith("Add your PayID")) setSub("payid"); else if (m.startsWith("Finish your sign-up")) { toast("Finish your profile to go online"); finishProfile(); } else toast(m); }
    setOnlineBusy(false);
  };
  // Approval needs ID, a photo and a skill. Bank details are optional: workers can be paid in cash.
  const finishProfile = () => setSub(profile.id_status !== "verified" ? "verify" : !profile.photo_path ? "account" : "skills");
  const recPct = card?.reviewed ? Math.round(((card.recommended ?? 0) / card.reviewed) * 100) : null;

  // Work door: what still stops jobs reaching them (no skills, profile not finished). Tax details show on the Money door, where they live.
  const workLeft = worker && wh ? (wh.does.length ? 0 : 1) + (wh.steps.profile ? 0 : 1) : 0;
  const taxNeeded = worker && !!tax?.missing.length;
  const s5 = wh?.steps;
  const stepsDone = s5 ? [s5.profile, s5.online, s5.job, s5.review].filter(Boolean).length : 0;
  const nextLine = !s5 ? "" : !wh!.does.length ? "Next: add a skill so jobs can find you" : !s5.profile ? "Next: finish your profile" : !s5.online ? "Next: go online" : "Next: say you're available for a job";
  const nextAct = () => (!wh!.does.length ? setSub("skills") : !s5!.profile ? finishProfile() : !s5!.online ? goOnline() : go("/work", true));

  // The new Profile (30 Dec, Grant: "push build") is the Profile in Mahi Man. On the dev server ?pv=both or ?pv=c still
  // forces the both-sides or customer-only view for checking.
  const pvDev = import.meta.env.DEV ? (new URLSearchParams(location.search).get("pv") ?? localStorage.getItem("mm-pv")) as string | null : null;
  const pv = pvDev ?? (isBizApp ? null : "d");
  const must: Must[] = [
    { key: "id", name: "ID check", done: profile.id_status === "verified", line: profile.id_status === "verified" ? "Verified" : idLabel, open: () => open("verify") },
    { key: "tax", name: "Tax details", done: !tax?.missing.length, line: tax?.missing.length ? `${tax.missing[0].replace(/^./, (c) => c.toUpperCase())} needed` : "All done", open: () => open("tax") },
    { key: "pay", name: "Payment details", done: !!paySet, line: paySet ? "PayID or bank set" : "Add a PayID or bank account", open: () => open("payid") },
  ];
  const subs = (<>
      {sub === "public" && <WorkerProfile workerId={profile.id} onBack={close} />}
      {sub === "helpc" && <HelpCentre worker={false} onBack={close} open={(x: string) => (x.startsWith("/") ? go(x) : open(x as Sub))} />}
      {sub === "contact" && <ContactEdit onBack={close} onDone={(m) => { close(); toast(m); }} />}
      {sub === "help" && <HelpCentre worker onBack={close} open={(x: string) => (x.startsWith("/") ? go(x) : open(x as Sub))} />}
      {sub === "history" && <Screen title="History" onBack={close}><div className="pn-hist"><WorkPastJobs /></div></Screen>}
      {sub === "setup" && <Screen title="Get paid" onBack={close}>
        <p className="pn-lead">Finish these and you can be paid for every job.</p>
        <div className="pn-rows">{must.map((m) => <button key={m.key} className={`pn-row pn-must${m.done ? " done" : ""}`} onClick={m.open}>{ln(m.done ? <path d="m5 12.5 4.5 4.5L19 7.5" /> : <><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5M12 16.2v.3" /></>, 26, m.done ? "var(--emerald)" : "#d92d20")}<span className="t"><b>{m.name}</b><small className={m.done ? "ok" : "red"}>{m.line}</small></span>{m.done ? null : <span className="pn-add">Add</span>}</button>)}</div>
      </Screen>}
  </>);
  if (pv) return (
    <div className="app pr p5 pw">
      <ProfileFront variant={pv ?? ""} photo={profile.photo_path} name={card?.full_name ?? profile.full_name ?? ""} age={card?.age ?? null} verified={profile.id_status === "verified"}
        place={[place.suburb, place.area].filter(Boolean).join(", ")} worker={pv === "c" ? false : worker} plus={plus} plusPrice={plusPrices.year} wh={wh} recPct={recPct} credit={bal}
        jobsPosted={pv === "both" || pv === "c" ? Math.max(1, hub?.jobs_total ?? 0) : hub?.jobs_total ?? 0} must={must} open={(x) => open(x)}
        reviewed={card?.reviewed ?? 0} licence={drive?.status ?? null} birthday={(profile as { birth_date?: string | null }).birth_date ?? null} phone={profile.phone ?? null} email={session.user.email ?? null} joined={profile.created_at} payday={hub?.worker?.payday ?? null} online={!!wh?.online} onlineBusy={onlineBusy}
        onOnline={async (on) => { if (on) return goOnline(); setOnlineBusy(true); try { await rpc("set_online", { p_online: false }); toast("You're offline"); loadWorker(); } catch (e) { toast(errText(e)); } setOnlineBusy(false); }} end={<>{!isBizApp && <GetBizApp />}<div className="p5-end" /></>} />
      <TabBar on="you" />
      {(sub === "account" || sub === "edit") && <Account edit={sub === "edit"} prefs={hub?.prefs ?? null} onPrefs={(p) => setHub((h) => (h ? { ...h, prefs: p } : h))}
        onBack={() => { setSub(null); load(); loadWorker(); }} onOpen={open} />}
      {/* The worker's own screens take the worker colour, lime, never the customer green (Grant, 2 Jan 2027). */}
      <div className={worker ? "wk-tone" : "c-tone"}>
      {sub === "money" && <MoneyPage balance={bal} gift={gift} plus={plus} worker={worker} earnedMonth={wh?.earned_month ?? 0} trade={isBizApp ? tw : null}
        onBack={() => { setSub(null); load(); }} onCards={() => open("cards")} onPayid={() => open("payid")} onTax={() => open("tax")} />}
      {sub === "work" && wh && <WorkPage d={wh} drive={drive} radius={radius} alertsOn={hub?.prefs?.jobs ?? true} onlineBusy={onlineBusy} onOnline={goOnline} onBack={() => { setSub(null); loadWorker(); if (location.search.includes("work")) history.replaceState(null, "", "/settings"); }}
        onSkills={() => open("skills")} onCreds={() => open("creds")} onDrive={() => open(drive?.status === "verified" || drive?.status === "pending" ? "creds" : "licence")}
        onArea={() => open("vehicles")} onReliability={() => open("reliability")} onFinish={finishProfile} />}
      {isBizApp && sub === "tradie" && <TradieHub onBack={() => setSub(null)} />}
      {sub === "tax" && <TaxDetails onBack={() => { close(); if (location.search.includes("tax")) history.replaceState(null, "", "/settings"); }} onBank={() => open("payid")} />}
      {sub === "card" && <ShareCard onBack={close} />}
      {sub === "payid" && <AbnStep onBack={close} onSaved={() => { close(); toast("Saved"); loadWorker(); }} />}
      {sub === "reliability" && <Reliability onBack={close} />}
      {sub === "skills" && <JobsAndSkills onBack={() => { close(); load(); loadWorker(); }} />}
      {sub === "licence" && <AddDriverLicence onBack={close} onSaved={() => { close(); loadDrive(); }} />}
      {sub === "vehicles" && <AreaStep onBack={close} onSaved={() => { close(); toast("Saved"); loadDrive(); loadWorker(); }} />}
      {sub === "creds" && <Credentials onBack={() => { close(); load(); loadWorker(); }} />}
      {sub === "hours" && <WorkHours onBack={close} onSaved={() => { close(); loadWorker(); }} />}
      </div>
      {sub === "cards" && <PaymentMethods onBack={close} />}
      {sub === "people" && <PeopleScreen onBack={close} />}
      {sub === "delete" && <DeleteAccount onBack={close} />}
      {sub === "password" && <PasswordPage onBack={close} />}
      {sub === "verify" && <VerifyFlow onClose={() => { close(); reload(); loadWorker(); }} />}
      {subs}
    </div>
  );

  return (
    <div className="app pr p5">
      <ProfileHero photo={profile.photo_path} name={card?.full_name ?? profile.full_name ?? ""} age={card?.age ?? null} verified={profile.id_status === "verified"}
        place={[place.suburb, place.area].filter(Boolean).join(", ")} />
      <button className="p5-edit" onClick={() => setSub("edit")}>{ln(<><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" /></>, 18, "currentColor")}Edit profile</button>


      {/* Plus first: the membership is what we sell, so it is the first thing under you. */}
      {!plus && (
        <button className="plus-band p5-plus" onClick={() => go("/plus")}>
          <i className="pb-glow" aria-hidden="true" />
          <span className="pb-card" aria-hidden="true"><img src="/mascot.png" alt="" /><i className="pb-sheen" /><span className="b">MAHI MAN</span><span className="w">Plus</span><span className="n">Member</span></span>
          <span className="pb-t"><b>Get the best.<br />Go Plus.</b><small className="pb-price">{money(plusPrices.year)} a year</small><span className="go">Join Plus</span></span>
        </button>
      )}
      {/* You: your account first. Then what you do on each side: Do work, Get help. Jobs live in the bottom menu. */}
      <h2 className="p5-h sh p5-sec">Your account</h2>
      <div className="p5-doors p5-rows">
        <Door icon={P.iWallet} name="Money" line={taxNeeded ? "Tax details needed" : `${money(bal)} credit`} tone={taxNeeded ? "red" : undefined} onClick={() => setSub("money")} />
        <Door icon={P.iUser} name="Account" line={idLabel} tone={profile.id_status === "verified" ? "ok" : worker || profile.id_status === "retake" || profile.id_status === "rejected" ? "red" : undefined} onClick={() => setSub("account")} />
        <Door icon={P.iHelp} name="Help" line="We reply within one business day" onClick={() => go("/support")} />
      </div>
      <h2 className="p5-h sh p5-sec p5-side-h work">Do work</h2>
      {worker && (<>
        <section className="p5-stats">
          <div><b>{wh?.done ?? 0}</b><small>Jobs done</small></div>
          <div><b>{recPct == null ? "New" : `${recPct}%`}</b><small>{recPct == null ? "Rating" : "Recommended"}</small></div>
          <div><b>{wh?.turns_up == null ? "New" : `${wh.turns_up}%`}</b><small>Turns up</small></div>
        </section>
        <button className="p5-panel p5-qr" onClick={() => setSub("card")}>{ln(P.qr, 50)}<span className="t"><b>Your QR card</b><small>Customers scan it to book you</small></span>
          <span className="btn small primary">{ln(P.share, 18, "#fff")}Share</span></button>
        <div className="p5-doors p5-rows p5-first">
          <Door icon={P.iWork} name="Work" line={!wh ? "" : workLeft ? `${workLeft} thing${workLeft === 1 ? "" : "s"} to finish` : `${wh.does.length} skill${wh.does.length === 1 ? "" : "s"}`} tone={workLeft ? "red" : undefined} onClick={() => setSub("work")} />
        </div>
      {worker && !wh && <div className="p5-pad"><Loading failed={loadFailed} onRetry={loadWorker} /></div>}
      {worker && wh && wh.done === 0 && <Step n={stepsDone} of={4} title="Get your first job" line={nextLine} onClick={nextAct} img="/tradies/crew.webp" />}

      </>)}
      {!worker && (
        <div className="p5-doors p5-rows"><Door icon={P.iWork} name="Start doing work" line="Earn from jobs near you" onClick={() => go("/work")} /></div>
      )}
      {/* Trade work lives in its own app now (docs/two-apps.md): one way to it, for anyone who runs a business, worker or not. */}
      {!isBizApp && <GetBizApp />}
      <h2 className="p5-h sh p5-sec p5-side-h help">Get help</h2>
      {(<>
        <section className="p5-stats">
          <div><b>{hub?.jobs_total ?? 0}</b><small>Jobs posted</small></div>
          {/* The worker rating is about their work, so it never shows here: with no jobs posted, it's New. */}
          <div><b>{hub?.jobs_total ? (recPct == null ? "New" : `${recPct}%`) : "New"}</b><small>{hub?.jobs_total && recPct != null ? "Recommended" : "Rating"}</small></div>
          <div><b>{profile.id_status === "verified" ? "Yes" : "No"}</b><small>ID checked</small></div>
        </section>
        <YourPeople onAll={() => setSub("people")} />
      </>)}

      <div className="p5-end" />

      <TabBar on="you" />
      {(sub === "account" || sub === "edit") && <Account edit={sub === "edit"} prefs={hub?.prefs ?? null} onPrefs={(p) => setHub((h) => (h ? { ...h, prefs: p } : h))}
        onBack={() => { setSub(null); load(); loadWorker(); }} onOpen={open} />}
      {sub === "money" && <MoneyPage balance={bal} gift={gift} plus={plus} worker={worker} earnedMonth={wh?.earned_month ?? 0} trade={isBizApp ? tw : null}
        onBack={() => { setSub(null); load(); }} onCards={() => open("cards")} onPayid={() => open("payid")} onTax={() => open("tax")} />}
      {sub === "work" && wh && <WorkPage d={wh} drive={drive} radius={radius} alertsOn={hub?.prefs?.jobs ?? true} onlineBusy={onlineBusy} onOnline={goOnline} onBack={() => { setSub(null); loadWorker(); if (location.search.includes("work")) history.replaceState(null, "", "/settings"); }}
        onSkills={() => open("skills")} onCreds={() => open("creds")} onDrive={() => open(drive?.status === "verified" || drive?.status === "pending" ? "creds" : "licence")}
        onArea={() => open("vehicles")} onReliability={() => open("reliability")} onFinish={finishProfile} />}
      {isBizApp && sub === "tradie" && <TradieHub onBack={() => setSub(null)} />}
      {sub === "tax" && <TaxDetails onBack={() => { close(); if (location.search.includes("tax")) history.replaceState(null, "", "/settings"); }} onBank={() => open("payid")} />}
      {sub === "card" && <ShareCard onBack={close} />}
      {sub === "payid" && <AbnStep onBack={close} onSaved={() => { close(); toast("Saved"); loadWorker(); }} />}
      {sub === "cards" && <PaymentMethods onBack={close} />}
      {sub === "reliability" && <Reliability onBack={close} />}
      {sub === "skills" && <JobsAndSkills onBack={() => { close(); load(); loadWorker(); }} />}
      {sub === "people" && <PeopleScreen onBack={close} />}
      {sub === "licence" && <AddDriverLicence onBack={close} onSaved={() => { close(); loadDrive(); }} />}
      {sub === "vehicles" && <AreaStep onBack={close} onSaved={() => { close(); toast("Saved"); loadDrive(); loadWorker(); }} />}
      {sub === "creds" && <Credentials onBack={() => { close(); load(); loadWorker(); }} />}
      {sub === "hours" && <WorkHours onBack={close} onSaved={() => { close(); loadWorker(); }} />}
      {sub === "delete" && <DeleteAccount onBack={close} />}
      {sub === "password" && <PasswordPage onBack={close} />}
      {sub === "verify" && <VerifyFlow onClose={() => { close(); reload(); loadWorker(); }} />}
    </div>
  );
}

/* The business app (Mahi Man for Business): tradies and companies quote and get leads there. Opens its store page. */
export function GetBizApp() {
  // Shows only once the Business app has a store page for this phone, so it is never a button that does nothing.
  const [url, setUrl] = useState("");
  useEffect(() => { bizAppUrl().then(setUrl); }, []);
  if (!url) return null;
  return (
    <button className="p5-biz p5-bizapp" onClick={openBizApp}>
      <span className="ph" style={{ backgroundImage: "url(/hero/plumbing.jpg)" }} aria-hidden="true" />
      <span className="t"><small>Run a business?</small><b>Get Mahi Man for Business</b><i>Leads, quotes and billing in its own app</i></span>
      {ln(<path d="m9 6 6 6-6 6" />, 20, "currentColor")}
    </button>
  );
}

/* Mahi Man for Business: one plan for a business and its staff. */
export function BusinessRow({ row }: { row?: boolean } = {}) {
  // On iPhone the row only shows for people already on a business account: Business isn't sold in the iPhone app.
  const [on, setOn] = useState(sellsBusiness);
  useEffect(() => { if (!sellsBusiness) rpc<Mine>("business_mine").then((m) => setOn(!!m.account)).catch(() => {}); }, []);
  if (!on) return null;
  // On Profile it is its own thing, not one of your tools: a photo of a business, a small label, and what it does.
  if (row) return (
    <button className="p5-biz" onClick={() => go("/business/account")}>
      <span className="ph" style={{ backgroundImage: "url(/hero/baker.jpg)" }} aria-hidden="true" />
      <span className="t"><small>For businesses</small><b>Mahi Man for Business</b><i>Staff for your cafe, shop or office</i></span>
      {ln(<path d="m9 6 6 6-6 6" />, 20, "currentColor")}
    </button>
  );
  return (
    <button className="pr-plus" onClick={() => go("/business/account")}>
      <svg width="40" height="40" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="7" width="18" height="13" rx="3" fill="#0d8a5f" /><path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7" stroke="#0d8a5f" strokeWidth="2" fill="none" /><path d="M3 12.5h18" stroke="#fff" strokeOpacity=".5" strokeWidth="1.4" /></svg>
      <span><b>Mahi Man for Business</b><small>Your staff on one account, with Plus for everyone</small></span>{Icon.chevron("var(--faint)")}
    </button>
  );
}

/* Mahi Man Plus, in gold: on a customer's Profile and in Settings. */
export function PlusRow() {
  // Sold properly: the gold Plus card itself, the locked line, and one green button.
  return (
    <button className="pr-plus" onClick={() => go("/plus")}>
      <span className="pr-card" aria-hidden="true"><img src="/mascot.png" alt="" /><i>Plus</i></span>
      <span><b>Mahi Man Plus</b><small>Get the best. Go Plus.</small></span>
      <span className="btn primary small pr-go">Go Plus</span>
    </button>
  );
}


/* Account, the third door: you, what's still missing, your details, settings, safety, and Sign out on its own.
   Built to the approved mock of 4 Dec 2026. Delete account opens straight from Safety (Apple 5.1.1(v)), well away from Sign out. */
function Account({ edit, prefs, onPrefs, onBack, onOpen }: { edit?: boolean; prefs: Prefs | null; onPrefs: (p: Prefs) => void; onBack: () => void; onOpen: (s: Sub) => void }) {
  const { session, profile, reload } = useSession();
  const toast = useToast();
  const { areas } = useArea();
  // Edit profile on the Profile page opens straight on the Edit your details list; Back from it goes back to Profile.
  const [editing, setEditing] = useState<"menu" | "name" | "contact" | "about" | "suburb" | null>(edit ? "menu" : null);
  const [subName, setSubName] = useState("");
  const [subArea, setSubArea] = useState<number | null>(null);
  const [fromMenu, setFromMenu] = useState(false);
  const [contact, setContact] = useState<{ phone: string; dial: string; whatsapp: boolean } | null | undefined>(undefined);
  const [showBlocked, setShowBlocked] = useState(false);
  const [alerts, setAlerts] = useState(false);
  const [blocked, setBlocked] = useState<{ id: string; name: string }[] | null>(null);
  const [on, setOn] = useState<Prefs>({ jobs: true, messages: true, offers: false, weekly: true, kinds: "both", ...(prefs ?? {}) });
  // Fresh each time it opens: an ID sent a minute ago, or a retake asked for since, must show as it is now.
  useEffect(() => { reload(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const saved = useMemo(() => ({ jobs: true, messages: true, offers: false, weekly: true, ...(prefs ?? {}) }), [prefs]);
  const [busy, setBusy] = useState(false);
  const [outBusy, setOutBusy] = useState(false);
  const [unblocking, setUnblocking] = useState<string | null>(null);
  const [phone, setPhone] = useState<"granted" | "prompt" | "denied" | "unsupported">("unsupported");
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!session) return;
    rpc<{ id: string; name: string }[]>("my_blocks").then((r) => setBlocked(r ?? [])).catch(() => setBlocked([]));
    alertsState().then(setPhone).catch(() => {});
  }, [session?.user.id]);
  // Read again after Edit (back on the Account page or the Edit your details list), so a new number shows straight away.
  useEffect(() => {
    if (!session || editing === "contact") return;
    sb.from("profile_contact").select("phone,dial,whatsapp").eq("id", session.user.id).maybeSingle().then(({ data }) => setContact(data ?? null));
  }, [session?.user.id, editing]);
  const me = (profile ?? {}) as { birth_date?: string | null; gender?: string | null; nationality?: string | null; home_suburb_id?: number | null; created_at?: string | null };
  useEffect(() => {
    if (me.home_suburb_id) sb.from("suburbs").select("name, area_id").eq("id", me.home_suburb_id).maybeSingle().then(({ data }) => { setSubName(data?.name ?? ""); setSubArea(data?.area_id ?? null); });
  }, [me.home_suburb_id]);
  if (!session || !profile) return null;
  const worker = !!profile.is_worker;
  const changed = on.jobs !== saved.jobs || on.messages !== saved.messages || on.offers !== saved.offers || (on.weekly ?? true) !== (saved.weekly ?? true) || (on.kinds ?? "both") !== (saved.kinds ?? "both") || !!on.womenOnly !== !!saved.womenOnly;
  // Women customers only: offered to women workers whose ID check is done (the check confirms it, not the profile alone).
  const woman = worker && me.gender === "woman" && profile.id_status === "verified";

  const photo = async (f: File) => {
    try {
      const blob = await shrinkImage(f, 800);
      const path = `${session.user.id}/face-${Date.now()}.jpg`;
      const up = await sb.storage.from("avatars").upload(path, blob, { contentType: "image/jpeg" });
      if (up.error) throw up.error;
      await confirmWrite(sb.from("profiles").update({ photo_path: path }).eq("id", session.user.id).select("id"));
      await reload(); toast("Photo saved");
    } catch (e) { toast(errText(e, "We couldn't save your photo."), "err"); }
  };
  const save = async () => {
    setBusy(true);
    try { await rpc("set_alert_prefs", { p: on }); onPrefs(on); toast("Saved"); }
    catch (e) { toast(errText(e, "We couldn't save your changes."), "err"); }
    setBusy(false);
  };
  const rows: [keyof Prefs, string][] = [
    ...(worker ? [["jobs", "New jobs near you"] as [keyof Prefs, string]] : []),
    ["messages", "Messages"], ["offers", "Offers from local businesses"], ["weekly", "Weekly update email"],
  ];
  const settingsName = Capacitor.getPlatform() === "android" ? "your phone's Settings, Apps" : "iPhone Settings";
  const bday = me.birth_date ? new Date(me.birth_date + "T00:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }) : "";
  const gender = GENDERS.find(([k]) => k === me.gender)?.[1] ?? "";
  const pic = avatarUrl(profile.photo_path);
  const since = me.created_at ? new Date(me.created_at).toLocaleDateString("en-AU", { month: "short", year: "numeric" }) : "";
  const chev = Icon.chevron("var(--faint)");
  const ic = (d: ReactNode, c = "var(--emerald)") => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
  const A = {
    help: ic(<><circle cx="12" cy="12" r="9" /><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01" /></>),
    person: ic(<><circle cx="12" cy="8" r="4" /><path d="M4 21c1-4.5 4.2-7 8-7s7 2.5 8 7" /></>),
    phone: ic(<path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2" />),
    pin: ic(<><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></>),
    id: ic(<><rect x="3" y="5" width="18" height="14" rx="1.5" /><circle cx="9" cy="11" r="2.3" /><path d="M5.8 16c.7-1.6 1.8-2.4 3.2-2.4s2.5.8 3.2 2.4M14.5 10h4M14.5 13h3" /></>),
    cam: ic(<><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></>),
    cake: ic(<path d="M4 21h16M5 21v-8h14v8M12 13V9M12 6.5a1.5 1.5 0 0 0 0-3" />),
    bell: ic(<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0" />),
    doc: ic(<><path d="M14 3H7a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V7z" /><path d="M14 3v4h4M9 12h6M9 16h6" /></>),
    block: ic(<><circle cx="12" cy="12" r="9" /><path d="M5.6 5.6l12.8 12.8" /></>),
    lock: ic(<><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></>),
    bin: ic(<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" />, "var(--danger)"),
    out: ic(<path d="M14 4.5H5.5v15H14M10 12h10M16.5 8.5 20 12l-3.5 3.5" />, "#fff"),
  };
  // What a complete account has. The missing ones sit at the top with their own Add button.
  const todo: [boolean, string, ReactNode, () => void][] = [
    [!!pic, "Profile photo", A.cam, () => file.current?.click()],
    [profile.id_status === "verified", profile.id_status === "pending" ? "ID being checked" : profile.id_status === "retake" ? "Retake your ID photo" : "Verify your ID", A.id, () => onOpen("verify")],
    [!!contact, "Mobile number", A.phone, () => setEditing("contact")],
    [true, "Email", null, () => {}],
    [!!me.home_suburb_id, "Home suburb", A.pin, () => setEditing("suburb")],
    [!!me.birth_date && !!me.gender && !!me.nationality, "About you", A.cake, () => setEditing("about")],
  ];
  const left = todo.filter(([ok]) => !ok);

  return (
    <Screen title="Account" onBack={onBack} why="Your details are private. Customers and workers only see your photo, first name, age, suburb and whether your ID is checked.">
      {editing === "menu" && (
        <Screen title="Edit your details" onBack={() => { setFromMenu(false); if (edit) onBack(); else setEditing(null); }}>
          <div className="screen-body p5">
            <section className="p5-panel">
              <button className="p5-li" onClick={() => file.current?.click()}>{A.cam}<span>Photo</span>{chev}</button>
              <button className="p5-li" onClick={() => { setFromMenu(true); setEditing("name"); }}>{A.person}<span>Name</span><small>{[profile.first_name, profile.last_name].filter(Boolean).join(" ") || "Add"}</small>{chev}</button>
              <button className="p5-li" onClick={() => { setFromMenu(true); setEditing("contact"); }}>{A.phone}<span>Mobile and email</span><small>{contact ? showPhone(contact.phone, contact.dial) : "Add"}</small>{chev}</button>
              <button className="p5-li" onClick={() => { setFromMenu(true); setEditing("suburb"); }}>{A.pin}<span>Home suburb</span><small>{me.home_suburb_id ? subName ?? "" : "Add"}</small>{chev}</button>
              <button className="p5-li" onClick={() => { setFromMenu(true); setEditing("about"); }}>{A.cake}<span>Birthday, gender, nationality</span>{chev}</button>
            </section>
          </div>
        </Screen>
      )}
      {editing === "name" && <NameEdit onBack={() => setEditing(fromMenu ? "menu" : null)} onDone={() => { setEditing(fromMenu ? "menu" : null); toast("Saved"); }} />}
      {editing === "contact" && <ContactEdit onBack={() => setEditing(fromMenu ? "menu" : null)} onDone={(m) => { setEditing(fromMenu ? "menu" : null); toast(m); }} />}
      {editing === "about" && <AboutEdit onBack={() => setEditing(fromMenu ? "menu" : null)} onDone={() => { setEditing(fromMenu ? "menu" : null); toast("Saved"); }} />}
      {editing === "suburb" && <SuburbEdit value={me.home_suburb_id ?? null} onBack={() => setEditing(fromMenu ? "menu" : null)} onDone={() => { setEditing(fromMenu ? "menu" : null); toast("Saved"); }} />}
      {showBlocked && (
        <Screen title="Blocked people" onBack={() => setShowBlocked(false)}>
          <div className="screen-body p5">
            {blocked && blocked.length > 0 ? <section className="p5-panel">{blocked.map((b) => (
              <div key={b.id} className="p5-li"><span>{b.name}</span>
                <button className="btn small primary" disabled={unblocking === b.id} onClick={async () => {
                  if (unblocking) return;
                  if (!(await sure({ title: `Unblock ${b.name}?`, body: "You could be matched on jobs and message each other again.", yes: "Yes, unblock", no: "Keep blocked" }))) return;
                  setUnblocking(b.id);
                  try { await confirmWrite(sb.from("blocks").delete().eq("blocker_id", session.user.id).eq("blocked_id", b.id).select("blocked_id")); }
                  catch (e) { toast(errText(e), "err"); return; }
                  finally { setUnblocking(null); }
                  setBlocked((x) => (x ?? []).filter((y) => y.id !== b.id)); toast("Unblocked");
                }}>{unblocking === b.id ? "Unblocking…" : "Unblock"}</button></div>
            ))}</section> : <section className="p5-panel p5-empty"><b>You haven't blocked anyone</b><small>You can block someone from a chat or from their profile.</small></section>}
          </div>
        </Screen>
      )}
      {alerts && (
        <Screen title="Alerts" onBack={() => { setAlerts(false); setOn({ jobs: true, messages: true, offers: false, weekly: true, kinds: "both", ...(prefs ?? {}) }); }}>
          <div className="screen-body p5">
            {phone !== "granted" && (
              <section className="p5-panel"><div className="p5-li"><span>{phone === "denied" ? `Alerts are off in ${settingsName}` : phone === "unsupported" ? "Alerts only work in the app on your phone" : "Alerts are off on this phone"}</span>
                {phone === "prompt" && <button className="btn small primary" onClick={async () => { try { setPhone(await turnOnAlerts()); } catch { setPhone("denied"); } }}>Turn on</button>}</div></section>
            )}
            <section className="p5-panel">
              {rows.map(([k, label]) => (<Fragment key={k}>
                <label className="p5-li"><span>{label}</span>
                  <button className={`ax-sw${on[k] ? " on" : ""}`} role="switch" aria-checked={!!on[k]} aria-label={label} onClick={() => setOn((p) => ({ ...p, [k]: !p[k] }))}><i /></button></label>
                {k === "jobs" && worker && on.jobs && (<>
                  <span className="ax-kl">Which jobs</span>
                  <div className="ax-kinds" role="radiogroup" aria-label="Which jobs">
                    {([["price", "Best price"], ["quality", "Best quality"], ["both", "Both"]] as const).map(([id, l]) => (
                      <button key={id} role="radio" aria-checked={(on.kinds ?? "both") === id} className={(on.kinds ?? "both") === id ? "on" : ""} onClick={() => setOn((p) => ({ ...p, kinds: id }))}>{l}</button>
                    ))}
                  </div>
                  {woman && (
                    <label className="p5-li"><span className="stack" style={{ gap: 2 }}><b>Women customers only</b><small>Only get jobs posted by women.</small></span>
                      <button className={`ax-sw${on.womenOnly ? " on" : ""}`} role="switch" aria-checked={!!on.womenOnly} aria-label="Women customers only" onClick={() => setOn((p) => ({ ...p, womenOnly: !p.womenOnly }))}><i /></button></label>
                  )}
                </>)}
              </Fragment>))}
            </section>
            <div className="p5-pad"><button className="btn primary p5-wide" disabled={!changed || busy} onClick={save}>{busy ? "Saving…" : "Save"}</button></div>
          </div>
        </Screen>
      )}
      <div className="screen-body p5">
        <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) photo(f); }} />
        <section className="p5-panel p5-me">
          <button className="pic" onClick={() => file.current?.click()} aria-label="Change photo" style={pic ? { backgroundImage: `url(${pic})` } : undefined}>{!pic && Icon.camera("var(--muted)")}</button>
          <span className="t"><b>{profile.full_name}</b>{since && <small>Member since {since}</small>}
            {profile.id_status === "verified" ? <i className="p5-ok">{Icon.tick("var(--emerald)", 14)}ID verified</i> : <i className={worker || profile.id_status === "retake" || profile.id_status === "rejected" ? "p5-need" : "p5-need soft"}>{profile.id_status === "pending" ? "ID being checked" : profile.id_status === "retake" ? "ID retake needed" : profile.id_status === "rejected" ? "ID not approved" : "ID not verified"}</i>}</span>
          <button className="btn small primary" onClick={() => file.current?.click()}>Change photo</button>
        </section>

        {left.length > 0 && (
          <section className="p5-panel p5-chk">
            <div className="h"><Ring n={todo.length - left.length} of={todo.length} /><span><b>Finish your account</b><small>{left.length} thing{left.length === 1 ? "" : "s"} left</small></span></div>
            {left.map(([, label, icon, act]) => <div key={label} className="p5-li">{icon}<span>{label}</span><button className="btn small primary" onClick={act}>{label === "Verify your ID" ? "Verify" : label === "ID being checked" ? "View" : label === "Retake your ID photo" ? "Retake" : "Add"}</button></div>)}
          </section>
        )}

        <section className="p5-panel">
          <h2 className="p5-h sh p5-hed">Your details<button className="btn small primary" onClick={() => setEditing("menu")}>Edit</button></h2>
          <div className="p5-facts">
          <button onClick={() => setEditing("contact")}><small>Mobile</small><b>{contact ? showPhone(contact.phone, contact.dial) : contact === null ? "Add" : ""}</b>{contact?.whatsapp && <span className="ax-wa">{waMark(16)}</span>}</button>
          <button onClick={() => setEditing("contact")}><small>Email</small><b>{session.user.email ?? ""}</b></button>
          <button onClick={() => setEditing("suburb")}><small>Home suburb</small><b>{me.home_suburb_id ? (subName ? [subName, areas?.find((a) => a.id === subArea)?.name].filter(Boolean).join(", ") : "") : "Add"}</b></button>
          <button onClick={() => setEditing("about")}><small>Birthday</small><b>{bday || "Add"}</b></button>
          <button onClick={() => setEditing("about")}><small>Gender</small><b>{gender || "Add"}</b></button>
          <button onClick={() => setEditing("about")}><small>Nationality</small><b>{me.nationality || "Add"}</b></button>
          </div>
        </section>

        <section className="p5-panel">
          <h2 className="p5-h sh">Settings</h2>
          {pushSupported() && <button className="p5-li" onClick={() => setAlerts(true)}>{A.bell}<span>Alerts</span><small>{[saved.jobs && worker && "Jobs", saved.messages && "Messages", saved.offers && "Offers"].filter(Boolean).join(", ") || "Off"}</small>{chev}</button>}
          <button className="p5-li" onClick={() => onOpen("password")}>{A.lock}<span>Password</span>{chev}</button>
          <button className="p5-li" onClick={() => onOpen("help")}>{A.help}<span>Help centre</span>{chev}</button>
          <button className="p5-li" onClick={() => go("/terms")}>{A.doc}<span>Terms of use</span>{chev}</button>
          <button className="p5-li" onClick={() => go("/privacy")}>{A.doc}<span>Privacy policy</span>{chev}</button>
        </section>

        <section className="p5-panel">
          <h2 className="p5-h sh">Safety</h2>
          <button className="p5-li" onClick={() => setShowBlocked(true)}>{A.block}<span>Blocked people</span><small>{blocked == null ? "" : blocked.length || "None"}</small>{chev}</button>
          <button className="p5-li" onClick={() => onOpen("delete")}>{A.bin}<span className="red">Delete account</span>{chev}</button>
        </section>

        <div className="p5-pad"><button className="btn primary p5-wide" disabled={outBusy} onClick={async () => {
          if (!(await sure({ title: "Sign out?", body: "You won't get job alerts on this phone until you sign in again.", yes: "Yes, sign out", no: "Stay signed in", danger: false }))) return;
          setOutBusy(true);
          try { await signOut(); go("/", true); }
          catch (e) { toast(errText(e, "We couldn't sign you out. Try again."), "err"); setOutBusy(false); }
        }}>{A.out}{outBusy ? "Signing out…" : "Sign out"}</button></div>
      </div>
    </Screen>
  );
}

export function DeleteAccount({ onBack }: { onBack: () => void }) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <Screen title="Delete account" onBack={onBack}>
      <div className="screen-body" style={{ padding: 16 }}>
        <p className="t17" style={{ marginTop: 0, lineHeight: 1.45 }}>This deletes your account straight away and can't be undone.</p>
        <ul className="t15 light" style={{ paddingLeft: 18, lineHeight: 1.7 }}>
          <li>Your profile, photos, ID check, messages and reviews are deleted.</li>
          <li>Open bookings are cancelled. Jobs you finished stay in the other person's history without your name.</li>
          <li>You can make a new account later with the same email.</li>
        </ul>
        <label className="field"><span className="k">Type DELETE to confirm</span>
          <input value={typed} onChange={(e) => setTyped(e.target.value)} autoCapitalize="characters" /></label>
        {err && <p className="err">{err}</p>}
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: 10, marginTop: 16 }}>
          <button className="btn stone" style={{ padding: "0 8px" }} onClick={onBack}>Keep account</button>
          <button className="btn danger" style={{ padding: "0 8px" }} disabled={busy || typed.trim().toUpperCase() !== "DELETE"} onClick={async () => {
            setBusy(true); setErr("");
            try {
              await api("delete_account", { confirm: "DELETE" });
              await signOut();
              sessionStorage.clear();
              go("/", true);
            } catch (e) { setErr(errText(e)); setBusy(false); }
          }}>{busy ? "Deleting…" : "Delete account"}</button>
        </div>
      </div>
    </Screen>
  );
}
