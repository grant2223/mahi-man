import { useEffect, useState } from "react";
import { avatarUrl, rpc, sb, type PersonCard } from "../lib/supabase";
import { money } from "../lib/format";
import { Loading, Screen } from "../ui/kit";
import { PhotoLink } from "../ui/PhotoView";

/* A finished job, opened from Past jobs on Profile or from History (Grant, 2 Jan 2027: it opens the job, never the list).
   The after photo big at the top, what you earned on the dark card, the customer, what they wrote, then before and after. */
type J = { id: string; title: string | null; status: string; start_at: string; finished_at: string | null; confirmed_at: string | null; price_cents: number; extra_cents: number | null;
  customer_id: string; suburb_id: number; included: string[] | null; done_items: string[] | null; pay_method: string | null; job_types: { name: string } | null };

export function PastJobView({ id, onBack }: { id: string; onBack: () => void }) {
  const [j, setJ] = useState<J | null>(null);
  const [failed, setFailed] = useState(false);
  const [suburb, setSuburb] = useState("");
  const [cust, setCust] = useState<PersonCard | null>(null);
  const [pics, setPics] = useState<{ kind: string; url: string }[]>([]);
  const [rv, setRv] = useState<{ comment: string | null; recommend: boolean | null } | null>(null);
  useEffect(() => {
    sb.from("jobs").select("id,title,status,start_at,finished_at,confirmed_at,price_cents,extra_cents,customer_id,suburb_id,included,done_items,pay_method,job_types(name)").eq("id", id).maybeSingle()
      .then(({ data }) => { if (!data) return setFailed(true); const x = data as unknown as J; setJ(x);
        sb.from("suburbs").select("name").eq("id", x.suburb_id).maybeSingle().then(({ data: s }) => setSuburb(s?.name ?? ""));
        rpc<PersonCard[]>("person_card", { p_person: x.customer_id }).then((c) => setCust(c?.[0] ?? null)).catch(() => {});
        sb.from("reviews").select("comment,recommend").eq("job_id", id).eq("from_id", x.customer_id).maybeSingle().then(({ data: r }) => setRv(r ?? null));
      }, () => setFailed(true));
    sb.from("job_photos").select("kind,path").eq("job_id", id).then(async ({ data }) => {
      const rows = (data ?? []) as { kind: string; path: string }[];
      if (!rows.length) return;
      const { data: s } = await sb.storage.from("job-photos").createSignedUrls(rows.map((r) => r.path), 3600);
      const u: Record<string, string> = {}; for (const d of s ?? []) if (d.path && d.signedUrl) u[d.path] = d.signedUrl;
      setPics(rows.filter((r) => u[r.path]).map((r) => ({ kind: r.kind, url: u[r.path] })));
    });
  }, [id]);
  if (!j) return <Screen title="Past job" tone="lime" onBack={onBack}><Loading failed={failed} /></Screen>;
  const name = j.title || j.job_types?.name || "Job";
  const first = (cust?.full_name ?? "").split(/\s+/)[0] || "Customer";
  const when = new Date(j.finished_at ?? j.start_at).toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" });
  const before = pics.filter((p) => p.kind === "before"), after = pics.filter((p) => p.kind === "after");
  const top = after[0] ?? before[0];
  const face = avatarUrl(cust?.photo_path);
  const state = j.status === "confirmed" ? "Paid" : j.status === "finished" ? "Waiting for payment" : j.status === "disputed" ? "Being sorted out" : j.status === "cancelled" ? "Cancelled" : "Refunded";
  return (
    <Screen title="Past job" tone="lime" onBack={onBack}>
      <div className="screen-body pjv">
        {top && <PhotoLink url={top.url} className="pj-hero"><img src={top.url} alt="" /></PhotoLink>}
        <h1 className="pj-title">{name}</h1>
        <p className="pj-when">{when}{suburb ? `, ${suburb}` : ""}</p>
        <section className="w2-dark pj-pay">
          <small>{j.status === "confirmed" ? "You earned" : "The job pays"}</small>
          <b className="big">{money(j.price_cents + (j.extra_cents ?? 0))}</b>
          <span className="w2-sub">{state}{j.pay_method === "cash" ? ", cash" : j.pay_method === "bank" ? ", bank transfer" : ""}</span>
        </section>
        <div className="pj-who">
          {face ? <img src={face} alt="" /> : <i>{first[0]}</i>}
          <span><b>{first}</b>{rv?.recommend != null && <small>{rv.recommend ? "Recommends you" : "Didn't recommend"}</small>}</span>
        </div>
        {rv?.comment && <blockquote className="pj-quote">“{rv.comment}”</blockquote>}
        {before.length > 0 && <><h2 className="pj-h">Before</h2><div className="pj-pics">{before.map((p) => <PhotoLink key={p.url} url={p.url}><img src={p.url} alt="" /></PhotoLink>)}</div></>}
        {after.length > 0 && <><h2 className="pj-h">After</h2><div className="pj-pics">{after.map((p) => <PhotoLink key={p.url} url={p.url}><img src={p.url} alt="" /></PhotoLink>)}</div></>}
        {(j.included?.length ?? 0) > 0 && <><h2 className="pj-h">What you did</h2>
          <ul className="pj-did">{j.included!.map((x) => <li key={x} className={(j.done_items ?? []).includes(x) ? "on" : ""}>{x}</li>)}</ul></>}
      </div>
    </Screen>
  );
}
