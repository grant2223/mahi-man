import type { ReactNode } from "react";
import { avatarUrl } from "../lib/supabase";
import { money } from "../lib/format";
import { go } from "../lib/router";
import { CatIcon } from "./kit";
import { ProfileHero, type WorkerHomeData } from "./ProfileHome";
import { ln, P } from "./ProfileV5";
import { VerifiedTick } from "../customer/Offers";

/* The Profile tab, rebuilt (Grant, 30 Dec: "money and account verification at the top, Help simpler, my work, history, skills").
   Three layouts on the real screen, picked on the dev server with ?pv=a|b|c, from how Uber, DoorDash, Airtasker,
   Fiverr and Airbnb lay out a worker's own page: who you are, what's left to finish, money, your work, then plain rows. */

export type Must = { key: "id" | "tax" | "pay"; name: string; done: boolean; line: string; open: () => void };
export type FrontProps = {
  variant: "a" | "b" | "c";
  photo: string | null; name: string; age: number | null; verified: boolean; place: string;
  worker: boolean; plus: boolean; plusPrice: number;
  wh: WorkerHomeData | null; recPct: number | null; credit: number; jobsPosted: number;
  must: Must[];
  open: (x: "money" | "work" | "skills" | "card" | "account" | "edit" | "history" | "people" | "setup") => void;
  end: ReactNode;
};

const I = {
  id: <><rect x="3" y="5" width="18" height="14" rx="2.5" /><circle cx="9" cy="12" r="2.4" /><path d="M14 10.5h4M14 13.5h3" /></>,
  tax: <><path d="M7 3h7l5 5v13H7z" /><path d="M14 3v5h5M10 13h6M10 17h6" /></>,
  pay: <><rect x="2.5" y="6" width="19" height="13" rx="2.5" /><path d="M2.5 10.5h19M6.5 15h3" /></>,
  hist: <><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></>,
  skills: <><path d="m14.7 6.3 3 3M4 20l4.5-1 10-10a2.1 2.1 0 0 0-3-3l-10 10z" /></>,
  people: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6.5 6.5 0 0 1 3.5 5.5" /></>,
  tick: <path d="m5 12.5 4.5 4.5L19 7.5" />,
};

// One way in: a bare icon, the name, a short status, a chevron. Thin line between rows.
function Row({ icon, name, line, tone, onClick }: { icon: ReactNode; name: string; line?: string; tone?: "red" | "ok"; onClick: () => void }) {
  return (
    <button className="pn-row" onClick={onClick}>
      {ln(icon, 26)}
      <span className="t"><b>{name}</b>{line && <small className={tone ?? ""}>{line}</small>}</span>
      {ln(<path d="m9 6 6 6-6 6" />, 20, "#98a2b3")}
    </button>
  );
}

function PlusBand({ price }: { price: number }) {
  return (
    <button className="plus-band p5-plus" onClick={() => go("/plus")}>
      <i className="pb-glow" aria-hidden="true" />
      <span className="pb-card" aria-hidden="true"><img src="/mascot.png" alt="" /><i className="pb-sheen" /><span className="b">MAHI MAN</span><span className="w">Plus</span><span className="n">Member</span></span>
      <span className="pb-t"><b>Get the best.<br />Go Plus.</b><small className="pb-price">{money(price)} a year</small><span className="go">Join Plus</span></span>
    </button>
  );
}

// The one hero card: money this month, credit, and the three work figures as label over value (no giant numbers).
function MoneyCard({ p, stats }: { p: FrontProps; stats: boolean }) {
  const w = p.wh;
  return (
    <button className="pn-money" onClick={() => p.open("money")}>
      <span className="top">
        <span className="pair"><small>{p.worker ? "Earned this month" : "Your credit"}</small><b>{money(p.worker ? (w?.earned_month ?? 0) : p.credit)}</b></span>
        {p.worker && <span className="pair r"><small>Credit</small><b>{money(p.credit)}</b></span>}
        {ln(<path d="m9 6 6 6-6 6" />, 22, "rgba(255,255,255,.7)")}
      </span>
      {stats && p.worker && (
        <span className="stats">
          <span className="pair"><small>Jobs done</small><b>{w?.done ?? 0}</b></span>
          <span className="pair"><small>Recommended</small><b>{p.recPct == null ? "New" : `${p.recPct}%`}</b></span>
          <span className="pair"><small>Turns up</small><b>{w?.turns_up == null ? "New" : `${w.turns_up}%`}</b></span>
        </span>
      )}
    </button>
  );
}

// Work figures on the page itself, label over value, three across.
function Figures({ p }: { p: FrontProps }) {
  const w = p.wh;
  return (
    <div className="pn-figs">
      <span className="pair"><small>Jobs done</small><b>{w?.done ?? 0}</b></span>
      <span className="pair"><small>Recommended</small><b>{p.recPct == null ? "New" : `${p.recPct}%`}</b></span>
      <span className="pair"><small>Turns up</small><b>{w?.turns_up == null ? "New" : `${w.turns_up}%`}</b></span>
    </div>
  );
}

function WorkRows({ p }: { p: FrontProps }) {
  const skills = p.wh?.does.length ?? 0;
  return (<>
    <Row icon={P.iWork} name="My work" line="Level, licences, work hours" onClick={() => p.open("work")} />
    <Row icon={I.skills} name="Skills" line={!p.wh ? "" : skills ? `${skills} skill${skills === 1 ? "" : "s"}` : "Add a skill so jobs can find you"} tone={p.wh && !skills ? "red" : undefined} onClick={() => p.open("skills")} />
    <Row icon={I.hist} name="History" line="Past jobs and what you were paid" onClick={() => p.open("history")} />
    <Row icon={P.qr} name="Your QR card" line="Customers scan it to book you" onClick={() => p.open("card")} />
  </>);
}

function AccountRows({ p, money: withMoney }: { p: FrontProps; money: boolean }) {
  return (<>
    {withMoney && <Row icon={P.iWallet} name="Money" line="Earnings, payments, gift cards" onClick={() => p.open("money")} />}
    <Row icon={P.iUser} name="Account" line="Your details, password, alerts" onClick={() => p.open("account")} />
    <Row icon={I.people} name="Your people" line="People you know on Mahi Man" onClick={() => p.open("people")} />
    <Row icon={P.iHelp} name="Help" onClick={() => go("/support")} />
  </>);
}

// The three things that stop a worker being paid, as rows with a tick or what's needed.
function MustRows({ must }: { must: Must[] }) {
  return (<>
    {must.map((m) => (
      <button key={m.key} className={`pn-row pn-must${m.done ? " done" : ""}`} onClick={m.open}>
        {ln(m.key === "id" ? I.id : m.key === "tax" ? I.tax : I.pay, 26, m.done ? "var(--emerald)" : "#d92d20")}
        <span className="t"><b>{m.name}</b><small className={m.done ? "ok" : "red"}>{m.line}</small></span>
        {m.done ? ln(I.tick, 22) : <span className="pn-add">{m.done ? "" : "Add"}</span>}
      </button>
    ))}
  </>);
}

function Header({ p }: { p: FrontProps }) {
  const pic = avatarUrl(p.photo);
  return (
    <header className="pn-head">
      <button className="pn-ava" onClick={() => p.open("edit")} aria-label="Edit your photo">
        {pic ? <img src={pic} alt="" /> : <span>{p.name.split(" ").map((x) => x[0]).join("").slice(0, 2)}</span>}
      </button>
      <span className="who">
        <b>{p.name.split(" ")[0]}{p.verified && <VerifiedTick s={20} />}</b>
        {p.place && <small>{p.place}</small>}
        <button className="pn-link" onClick={() => p.open("edit")}>Edit profile</button>
      </span>
      <button className="pn-qr" onClick={() => p.open("card")} aria-label="Your QR card">{ln(P.qr, 28, "#101828")}</button>
    </header>
  );
}

export function ProfileFront(p: FrontProps) {
  const left = p.must.filter((m) => !m.done);
  const H = ({ children }: { children: ReactNode }) => <h2 className="pn-h">{children}</h2>;

  // A: what's left first. Photo, the three must-haves with ticks, Plus, the money card with your figures, then rows.
  if (p.variant === "a") return (<>
    <ProfileHero photo={p.photo} name={p.name} age={p.age} verified={p.verified} place={p.place} onCard={() => p.open("card")} onCog={() => p.open("account")} />
    {p.worker && left.length > 0 && (<>
      <H>To get paid, {p.must.length - left.length} of {p.must.length} done</H>
      <div className="pn-rows"><MustRows must={p.must} /></div>
    </>)}
    {!p.plus && <PlusBand price={p.plusPrice} />}
    <H>Money</H>
    <MoneyCard p={p} stats />
    {p.worker ? (<><H>Your work</H><div className="pn-rows"><WorkRows p={p} /></div></>)
      : <div className="pn-rows"><Row icon={P.iWork} name="Start doing work" line="Earn from jobs near you" onClick={() => go("/work")} /></div>}
    <H>Account</H>
    <div className="pn-rows"><AccountRows p={p} money={false} /></div>
    {p.end}
  </>);

  // B: a small header like Airbnb's, one line if anything's left, the money card as the hero, then grouped rows.
  if (p.variant === "b") return (<>
    <Header p={p} />
    {p.worker && left.length > 0 && (
      <button className="pn-left" onClick={() => p.open("setup")}>
        {ln(<><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5M12 16.2v.3" /></>, 24, "#d92d20")}
        <span className="t"><b>Finish {left.length} thing{left.length === 1 ? "" : "s"} to get paid</b><small>{left.map((m) => m.name).join(", ")}</small></span>
        {ln(<path d="m9 6 6 6-6 6" />, 20, "#d92d20")}
      </button>
    )}
    <MoneyCard p={p} stats />
    {!p.plus && <PlusBand price={p.plusPrice} />}
    {p.worker ? (<><H>Your work</H><div className="pn-rows"><WorkRows p={p} /></div></>)
      : <div className="pn-rows"><Row icon={P.iWork} name="Start doing work" line="Earn from jobs near you" onClick={() => go("/work")} /></div>}
    <H>Account</H>
    <div className="pn-rows"><AccountRows p={p} money /></div>
    {p.end}
  </>);

  // C: ready to work. Photo, the three checks across with a button for the next one, figures, skills, then rows.
  const next = left[0];
  return (<>
    <ProfileHero photo={p.photo} name={p.name} age={p.age} verified={p.verified} place={p.place} onCard={() => p.open("card")} onCog={() => p.open("account")} />
    {p.worker && (
      <section className="pn-ready">
        <h2 className="pn-h" style={{ margin: 0 }}>{left.length ? "Ready to work" : "Ready to work, all done"}</h2>
        <div className="pn-checks">
          {p.must.map((m) => (
            <button key={m.key} onClick={m.open} className={m.done ? "done" : ""}>
              {ln(m.done ? I.tick : m.key === "id" ? I.id : m.key === "tax" ? I.tax : I.pay, 28, m.done ? "var(--emerald)" : "#d92d20")}
              <b>{m.key === "id" ? "ID" : m.key === "tax" ? "Tax" : "Payment"}</b>
              <small className={m.done ? "ok" : "red"}>{m.done ? "Done" : "Needed"}</small>
            </button>
          ))}
        </div>
        {next && <button className="btn primary pn-next" onClick={next.open}>Add {next.name.toLowerCase()}</button>}
      </section>
    )}
    {!p.plus && <PlusBand price={p.plusPrice} />}
    <MoneyCard p={p} stats={false} />
    {p.worker && (<>
      <H>Your work</H>
      <Figures p={p} />
      {p.wh && p.wh.does.length > 0 && (
        <div className="pn-skills">
          {p.wh.does.slice(0, 6).map((d) => <span key={d.name}><CatIcon name={d.icon} size={22} color="var(--emerald)" />{d.name}</span>)}
          <button className="pn-link" onClick={() => p.open("skills")}>Edit skills</button>
        </div>
      )}
      <div className="pn-rows">
        <Row icon={P.iWork} name="My work" line="Level, licences, work hours" onClick={() => p.open("work")} />
        <Row icon={I.hist} name="History" line="Past jobs and what you were paid" onClick={() => p.open("history")} />
      </div>
    </>)}
    {!p.worker && <div className="pn-rows"><Row icon={P.iWork} name="Start doing work" line="Earn from jobs near you" onClick={() => go("/work")} /></div>}
    <H>Account</H>
    <div className="pn-rows"><AccountRows p={p} money={false} /></div>
    {p.end}
  </>);
}
