import { useState } from "react";
import { money } from "../lib/format";
import { usePlusRule } from "../lib/plusRule";
import { Screen } from "./kit";
import { SUPPORT_EMAIL } from "./Legal";

/* Help (Grant, 30 Dec): one audience at a time, in its own colour. Workers (lime) get help getting more work;
   customers (emerald) get help finding the right people faster. Advice first, then the questions people ask, one list,
   no tabs. Every answer matches the Terms of use. */

type QA = { q: string; a: string; go?: { label: string; to: string } };

function useQs(worker: boolean): QA[] {
  const pr = usePlusRule();
  const from = money(pr.from), year = money(pr.year);
  return worker ? [
    { q: "How do I get more jobs?", a: "Add every skill you've got, even the small stuff like garden tidy-ups or flat-pack furniture. Jobs only come to you for skills on your profile, so the more you add, the more you'll see.", go: { label: "Add skills", to: "skills" } },
    { q: "What makes customers pick me?", a: "Honestly, it's your photo first. Use a clear one of your face, smiling, no sunnies. Then your ratings and a few photos of jobs you've done. People book someone they feel they can trust.", go: { label: "Change your photo", to: "edit" } },
    { q: "How do I keep my ratings high?", a: "Turn up when you said you would, bring what you need, do a tidy job and keep the customer in the loop. Be friendly. That's really all there is to it.", go: { label: "See your ratings", to: "public" } },
    { q: "Why add my driver licence?", a: "A lot of jobs involve driving, like moving, pick-ups and deliveries. We can only send you those once your licence is checked. It takes a couple of minutes.", go: { label: "Add your licence", to: "licence" } },
    { q: "Can customers book me directly?", a: "Yes. Show them your QR card or send them your link. When they scan it they can book you straight away, with no one else in the running.", go: { label: "Your QR card", to: "card" } },
    { q: "How do I get paid?", a: "Your customer pays you straight when the job's done, cash or bank transfer. We don't take a cent of it." },
    { q: "Do I need a PayID or bank account?", a: "Only if you want jobs paid by bank transfer. If you're happy with cash, you can start without one.", go: { label: "Add payment details", to: "payid" } },
    { q: "What if I can't make a job?", a: "Let them know as early as you can and it's free. If you cancel last minute or don't show, there's a fee and a strike, because someone's left waiting. You'll always see the fee before you confirm." },
    { q: "Is Plus worth it?", a: `If you want the bigger jobs, yes. Plus gets you jobs of ${from} and over, your own work hours and local deals, for ${year} a year.`, go: { label: "See Plus", to: "/plus" } },
    { q: "Something didn't feel right", a: "If you're in danger, call 000 first. Then tap Report on the job and tell us what happened. A real person reads every report, within 24 hours." },
  ] : [
    { q: "How do I find someone fast?", a: "Be clear about what you need, add a couple of photos and offer a fair price. Good workers grab clear, fair jobs first." },
    { q: "How do I pick the right person?", a: "Look for the ID tick, read their ratings and check photos of their past work. If someone's done the same kind of job well before, that's a great sign." },
    { q: "Can I book the same person again?", a: "Yes. Anyone you've booked is saved in Your people, so you can go straight back to them next time.", go: { label: "Your people", to: "people" } },
    { q: "Why do workers rate me?", a: "So they know what they're walking into. They rate whether the job was as described, if you were ready, if you paid on time and if you were respectful. Good ratings mean your jobs get taken quicker." },
    { q: "When do I pay?", a: "Only once the job's done. You pay your worker directly, cash or bank transfer. Never before." },
    { q: "What if the job turns out bigger?", a: "Your worker will ask for the extra in the app. You only pay more if you say yes." },
    { q: "What if I need to cancel?", a: "It's free right up until your worker is on the way. After that there's a fee, and all of it goes to them for their time. You'll see the amount before you confirm." },
    { q: "Is Plus worth it?", a: `If you need bigger jobs done, yes. Plus opens up jobs of ${from} and over, the best tradies and local deals, for ${year} a year.`, go: { label: "See Plus", to: "/plus" } },
    { q: "Something didn't feel right", a: "If you're in danger, call 000 first. Then tap Report on the job and tell us what happened. A real person reads every report, within 24 hours." },
  ];
}

export function HelpCentre({ worker, onBack, open }: { worker: boolean; onBack: () => void; open: (to: string) => void }) {
  const all = useQs(worker);
  const [q, setQ] = useState("");
  const [openQ, setOpenQ] = useState<string | null>(null);
  const t = q.trim().toLowerCase();
  const list = t.length > 1 ? all.filter((x) => `${x.q} ${x.a}`.toLowerCase().includes(t)) : all;
  return (
    <Screen title="Help" onBack={onBack} tone={worker ? "lime" : "brand"}>
      <div className={`hc2-hero${worker ? " w" : ""}`}>
        <img src="/mascot.png" alt="" />
        <h2>{worker ? <>Get more<br />work</> : <>Get the right<br />help, faster</>}</h2>
        <div className="hc2-search"><input type="search" placeholder="Search help" aria-label="Search help" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      </div>
      <div className={`hc2-list${worker ? " w" : ""}`}>
        {list.length === 0 && <p className="hc2-n">Nothing for that. Message us below.</p>}
        {list.map((x) => (
          <div key={x.q} className={`hc2-q${openQ === x.q ? " open" : ""}`}>
            <button onClick={() => setOpenQ(openQ === x.q ? null : x.q)} aria-expanded={openQ === x.q}><b>{x.q}</b><i aria-hidden="true" /></button>
            {openQ === x.q && <div className="a"><p>{x.a}</p>{x.go && <button className="btn primary small" onClick={() => open(x.go!.to)}>{x.go.label}</button>}</div>}
          </div>
        ))}
      </div>
      <section className={`hc2-contact${worker ? " w" : ""}`}>
        <b>Still need help?</b>
        <small>We reply within one business day.</small>
        <a className="btn primary" href={`mailto:${SUPPORT_EMAIL}?subject=Mahi%20Man%20help`}>Message us</a>
      </section>
    </Screen>
  );
}
