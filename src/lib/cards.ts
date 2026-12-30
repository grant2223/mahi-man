import { useEffect, useState } from "react";
import { sb } from "./supabase";

// Cards are switched on once admin adds the Stripe publishable key. Until then (the pilot), Plus and gift cards are paid by bank transfer
// and nothing offers to add a card. null while loading.
let cached: boolean | null = null;
export function useCardsOn(): boolean | null {
  const [on, setOn] = useState<boolean | null>(cached);
  useEffect(() => {
    if (cached != null) return;
    sb.from("settings").select("value").eq("key", "stripe_publishable_key").maybeSingle().then(({ data }) => {
      cached = !!String(data?.value ?? "").trim().startsWith("pk_");
      setOn(cached);
    });
  }, []);
  return on;
}
