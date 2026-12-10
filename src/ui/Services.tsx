import { Capacitor } from "@capacitor/core";
import { useEffect, useMemo, useState } from "react";
import { sb, type Category } from "../lib/supabase";
import { go } from "../lib/router";
import { CAT_GROUPS, CAT_PHOTO, UNS } from "../lib/catPhotos";
import { namesMatch, useJobNames } from "../lib/jobNames";
import { CatIcon, Icon, Logo } from "./kit";
import { LdLinks, SiteFooter } from "./Landing";

/* mahiman.app/services: every kind of work on Mahi Man, with a photo and what it covers.
   Built from the live categories and skills, so a new skill added in Admin shows here straight away. */

type Skill = { id: number; category_id: number; name: string };
const slug = (g: string) => g.toLowerCase().replace(/[^a-z]+/g, "-").replace(/-$/, "");
// Posting happens in the app: phones go to the store, computers to the download section.
const APP = Capacitor.isNativePlatform() ? "/post" : /iPhone|iPad|iPod|Android/.test(navigator.userAgent) ? "/get" : "/#app";
const nav = (to: string) => (e: React.MouseEvent) => { e.preventDefault(); go(to); };

export function ServicesPage() {
  const [cats, setCats] = useState<Category[]>([]);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [q, setQ] = useState("");
  const jobNames = useJobNames();
  useEffect(() => {
    sb.from("categories").select("*").eq("active", true).order("sort").then(({ data }) => setCats((data ?? []) as Category[]));
    sb.from("skills").select("id,category_id,name").eq("active", true).eq("kind", "skill").order("sort").then(({ data }) => setSkills((data ?? []) as Skill[]));
  }, []);

  // Search matches the kind of work or any skill under it.
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return cats.filter((c) => !t || c.name.toLowerCase().includes(t) || skills.some((s) => s.category_id === c.id && s.name.toLowerCase().includes(t)) || namesMatch(jobNames[c.id], t));
  }, [cats, skills, q, jobNames]);
  const grouped = CAT_GROUPS.map(([g, keys]) => [g, keys.map((k) => shown.find((c) => c.icon === k)).filter(Boolean) as Category[]] as const);
  const rest = shown.filter((c) => !CAT_GROUPS.some(([, keys]) => keys.includes(c.icon ?? "")));

  return (
    <div className="ld sv">
      <header className="ld-nav"><div className="ld-wrap ld-nav-in">
        <a className="brand" href="/" onClick={nav("/")}><Logo /> Mahi Man</a>
        <LdLinks />
      </div></header>

      <section className="sv-hero">
        <div className="ld-wrap">
          <h1>Get Help On Demand</h1>
          <p>Make your life easier</p>
          <label className="sv-search">
            {Icon.search("var(--muted)")}
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search for a service, like lawn, logo or haircut" />
          </label>
          {/* A jump link only for a group with kinds of work live, so none scrolls to nothing. */}
          <div className="sv-jump">
            {CAT_GROUPS.filter(([, keys]) => cats.some((c) => keys.includes(c.icon ?? ""))).map(([g]) => <a key={g} href={`#${slug(g)}`} onClick={(e) => { e.preventDefault(); document.getElementById(slug(g))?.scrollIntoView({ behavior: "smooth" }); }}>{g}</a>)}
          </div>
        </div>
      </section>

      <div className="sv-body">
        {[...grouped, ["Something else?", rest] as const].filter(([, list]) => list.length).map(([g, list], i) => (
          <section key={g} id={slug(g)} className={i % 2 ? "sv-group alt" : "sv-group"}>
            <div className="ld-wrap">
              <div className="sv-gh"><h2>{g}</h2>{g !== "Something else?" && <span>{list.length} {list.length === 1 ? "service" : "services"}</span>}</div>
              <div className="sv-grid">
                {list.map((c) => <Card key={c.id} c={c} skills={skills.filter((s) => s.category_id === c.id)} />)}
              </div>
            </div>
          </section>
        ))}
        <div className="ld-wrap sv-end">
          {!shown.length && (
            <div className="sv-none">
              <b>Can't find it? Post it anyway.</b>
              <span>Say what you need, and we'll find the right people for it.</span>
            </div>
          )}
          <div className="sv-cta">
            <a className="btn primary" href={APP}>Post a job {Icon.arrow("#fff")}</a>
            <a className="btn stone" href="/business" onClick={nav("/business")}>For business {Icon.arrow("currentColor")}</a>
          </div>
        </div>
      </div>
      <SiteFooter />
    </div>
  );
}

function Card({ c, skills }: { c: Category; skills: Skill[] }) {
  const id = CAT_PHOTO[c.icon ?? ""];
  const [ok, setOk] = useState(true);
  const top = skills.slice(0, 4).map((s) => s.name);
  const more = skills.length - top.length;
  return (
    <a className="sv-card" href={APP}>
      {id && ok ? <img src={UNS(id, 700)} alt={c.name} loading="lazy" onError={() => setOk(false)} />
        : <span className="sv-noimg"><CatIcon name={c.icon} size={40} color="var(--emerald)" /></span>}
      <b>{c.name}</b>
      {top.length > 0 && <span>{top.join(", ")}{more > 0 ? `, and ${more} more` : ""}</span>}
    </a>
  );
}
