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
    return cats.filter((c) => !t || c.name.toLowerCase().includes(t) || skills.some((s) => s.category_id === c.id && s.name.toLowerCase().includes(t)) || namesMatch(jobNames[c.id], t) || (COVERS[c.icon ?? ""] ?? "").toLowerCase().includes(t));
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

// Kinds of work with one skill (mostly trades) say what's covered, instead of repeating their own name ("Tree work").
const COVERS: Record<string, string> = {
  aircon: "Installs, servicing, cleaning and repairs",
  autoelec: "Batteries, wiring, lights and starting problems",
  bricks: "New walls, repairs, steps and letterboxes",
  carinspect: "A full check before you buy a car",
  carpentry: "Decks, doors, framing, shelving and repairs",
  cladding: "New cladding, repairs and replacing old boards",
  dents: "Dents, scratches and paint touch-ups",
  drafting: "House plans, extensions and council drawings",
  evcharger: "Home charger installs and wiring",
  flooring: "Timber, vinyl, laminate and carpet",
  garagedoors: "New doors, motors, remotes and repairs",
  gas: "Gas cooktops, hot water, heaters and leaks",
  glass: "Broken glass, windows, sliding and screen doors",
  kitchens: "New kitchens, cabinets, benchtops and wardrobes",
  landscaping: "Garden design, turf, paving, edging and retaining walls",
  locksmith: "Lockouts, new locks, rekeying and keys cut",
  mechanic: "Servicing, brakes, batteries and repairs at your place",
  motorbike: "Servicing, tyres, chains and repairs",
  painting: "Inside and outside, walls, ceilings, fences and roofs",
  pest: "Termites, cockroaches, ants, spiders and rodents",
  plastering: "Patching holes, cracks, new walls and ceilings",
  plumbing: "Leaks, blocked drains, taps, toilets and hot water",
  security: "Cameras, alarms, intercoms and sensor lights",
  solar: "Solar panels, batteries, inverters and repairs",
  tiling: "Bathrooms, kitchens, floors, splashbacks and regrouting",
  trees: "Tree trimming, cutting branches, tree removal and stump grinding",
  antenna: "TV antennas, wall-mounted TVs, sound and wifi points",
  tyres: "New tyres, puncture repairs, rotations and wheel alignment",
  transport: "Moving cars, bikes, boats and caravans",
  wallpaper: "Hanging new wallpaper and stripping old",
  waterproofing: "Showers, bathrooms, balconies and leak repairs",
  windscreen: "Chip repairs and windscreen replacement",
};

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
      {skills.length <= 1 && COVERS[c.icon ?? ""] ? <span>{COVERS[c.icon ?? ""]}</span>
        : top.length > 0 && <span>{top.join(", ")}{more > 0 ? `, and ${more} more` : ""}</span>}
    </a>
  );
}
