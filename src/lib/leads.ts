import { useEffect, useState } from "react";
import { sb } from "./supabase";

/* How tradies pay: per lead (leads_on, 16 Dec) or a share of the job when selected.
   Both come from Admin settings, so every screen says the same thing and changes when Admin does. */
export type LeadTier = { upto: number | null; cents: number };
export type Leads = { on: boolean; tiers: LeadTier[] };

const dollars = (c: number) => "$" + Math.floor(c / 100).toLocaleString("en-AU");

// Every lead costs nothing (2 Jan 2027: free under $1,000, Premium from $1,000).
export const leadsFree = (tiers: LeadTier[]) => tiers.length > 0 && tiers.every((t) => !t.cents);
// The job value from which only Premium members get the lead: "$1,000".
export const premiumStart = (tiers: LeadTier[]) => { const u = tiers.filter((t) => t.upto != null).pop()?.upto; return u != null ? dollars(u + 1) : "$1,000"; };

// "$20 for jobs under $500, $50 for jobs from $500 to $1,999". Jobs above the last tier are Premium only.
export function leadLine(tiers: LeadTier[]): string {
  if (leadsFree(tiers)) return `free on jobs under ${premiumStart(tiers)}`;
  const out: string[] = [];
  let from = 0;
  for (const t of tiers) {
    if (t.upto == null) break;
    out.push(from === 0 ? `${dollars(t.cents)} for jobs under ${dollars(t.upto + 1)}` : `${dollars(t.cents)} for jobs from ${dollars(from)} to ${dollars(t.upto)}`);
    from = t.upto + 1;
  }
  return out.join(", ");
}

// "$20 to $50": the range of lead prices.
export function leadRange(tiers: LeadTier[]): string {
  const c = tiers.map((t) => t.cents);
  if (!c.length) return "";
  if (leadsFree(tiers)) return "Free";
  const lo = Math.min(...c), hi = Math.max(...c);
  return lo === hi ? dollars(lo) : `${dollars(lo)} to ${dollars(hi)}`;
}

export function useLeads(): Leads | null {
  const [l, setL] = useState<Leads | null>(null);
  useEffect(() => {
    sb.from("settings").select("key,value").in("key", ["leads_on", "lead_prices"]).then(({ data }) => {
      const m = Object.fromEntries((data ?? []).map((r) => [r.key, String(r.value ?? "")]));
      let tiers: LeadTier[] = [];
      try { tiers = JSON.parse(m.lead_prices || "[]"); } catch { tiers = []; }
      setL({ on: m.leads_on === "on", tiers });
    });
  }, []);
  return l;
}
