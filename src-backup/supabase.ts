import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

export const configReady = Boolean(url && publishableKey);
export const configProblem = !url
  ? "VITE_SUPABASE_URL is missing from .env"
  : !publishableKey
    ? "VITE_SUPABASE_PUBLISHABLE_KEY is missing from .env"
    : "";

export const supabase = configReady
  ? createClient(url!, publishableKey!, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    })
  : null;