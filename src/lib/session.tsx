import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { sb, type Profile } from "./supabase";

interface Ctx { session: Session | null; profile: Profile | null; ready: boolean; reload: () => Promise<void> }
export const SessionCtx = createContext<Ctx>({ session: null, profile: null, ready: false, reload: async () => {} });

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [ready, setReady] = useState(false);

  const load = useCallback(async (s: Session | null) => {
    if (!s) { setProfile(null); return; }
    const { data, error } = await sb.from("profiles").select("*").eq("id", s.user.id).single();
    // No profile row: if the account itself is gone (deleted), sign out so the app opens on its front screen
    // instead of waiting on a profile that will never come (it used to end on "No internet connection").
    if (!data && error?.code === "PGRST116") {
      const { data: u, error: ue } = await sb.auth.getUser();
      const offline = !!ue && /fetch|network|load failed|offline/i.test(ue.message);
      if (!offline && (ue || !u?.user)) { await sb.auth.signOut({ scope: "local" }); return; }
    }
    setProfile(data as Profile | null);
  }, []);

  useEffect(() => {
    sb.auth.getSession().then(async ({ data }) => { setSession(data.session); await load(data.session); setReady(true); });
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => { setSession(s); load(s); });
    return () => sub.subscription.unsubscribe();
  }, [load]);

  return (
    <SessionCtx.Provider value={{ session, profile, ready, reload: () => load(session) }}>
      {children}
    </SessionCtx.Provider>
  );
}
export const useSession = () => useContext(SessionCtx);
