import { useEffect, useState } from "react";
import { rpc } from "./supabase";

// Customers and workers (16 Dec 2026): jobs under $100 are free; from $100 they're for Plus members.
// Admin switches it on (plus_rule_on). Read once per app start.
export interface PlusRule { on: boolean; from: number; year: number; preview?: boolean }
// Dev server only: open any page with ?plusrule once to see the rule switched on, without switching it on for real people.
export const plusPreview = import.meta.env.DEV && (new URLSearchParams(location.search).has("plusrule") || sessionStorage.getItem("mm-plusrule") === "1");
if (plusPreview) sessionStorage.setItem("mm-plusrule", "1");
let cached: Promise<PlusRule> | null = null;
export function plusRule() {
  cached ??= rpc<PlusRule>("plus_rule").then((r) => {
    // Dev server only: ?plusrule shows the rule switched on without switching it on for real people.
    if (plusPreview) return { ...r, on: true, preview: true };
    return r;
  }).catch(() => { cached = null; return { on: false, from: 10000, year: 9900 }; });
  return cached;
}
export function usePlusRule() {
  const [r, setR] = useState<PlusRule>({ on: false, from: 10000, year: 9900 });
  useEffect(() => { let live = true; plusRule().then((x) => live && setR(x)); return () => { live = false; }; }, []);
  return r;
}
