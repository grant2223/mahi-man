import { useEffect, useState } from "react";
import { sb } from "./supabase";

// Everyday names for jobs ("Move a piano", "Fix a leaking tap"), each linked to a kind of work, so search finds the
// right kind of work whatever words people use. Loaded once and shared.
let cache: Record<number, string[]> | null = null;
let loading: Promise<Record<number, string[]>> | null = null;
function load() {
  if (cache) return Promise.resolve(cache);
  loading ??= Promise.resolve(sb.from("job_names").select("category_id,name").eq("active", true).order("sort"))
    .then(({ data }) => {
      const m: Record<number, string[]> = {};
      for (const r of (data ?? []) as { category_id: number; name: string }[]) (m[r.category_id] ??= []).push(r.name);
      cache = m; return m;
    }).catch(() => ({} as Record<number, string[]>));
  return loading;
}
export function useJobNames() {
  const [m, setM] = useState<Record<number, string[]>>(cache ?? {});
  useEffect(() => { let on = true; load().then((x) => on && setM(x)); return () => { on = false; }; }, []);
  return m;
}
// Does a search match any of a kind of work's job names? Every word typed has to appear.
export function namesMatch(names: string[] | undefined, q: string) {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length || !names) return false;
  return names.some((n) => { const l = n.toLowerCase(); return words.every((w) => l.includes(w)); });
}
// The first job name that matches, to show people why a kind of work came up.
export function firstMatch(names: string[] | undefined, q: string) {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length || !names) return null;
  return names.find((n) => { const l = n.toLowerCase(); return words.every((w) => l.includes(w)); }) ?? null;
}
