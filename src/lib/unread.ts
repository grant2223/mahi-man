import { useEffect, useState } from "react";
import { rpc } from "./supabase";

// Unread messages on one job, for the Message button on the job screen (the tab bar is hidden there).
// Pass the screen that's open: it checks again when the chat closes.
export function useUnreadFor(jobId: string, screen?: unknown) {
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    const load = () => rpc<{ job_id: string; unread: number }[]>("my_threads").then((t) => live && setN(Number(t.find((x) => x.job_id === jobId)?.unread ?? 0))).catch(() => {});
    load();
    const t = window.setInterval(load, 10000);
    return () => { live = false; window.clearInterval(t); };
  }, [jobId, screen]);
  return n;
}
