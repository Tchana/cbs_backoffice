import { createClient } from "@supabase/supabase-js";

// A local copy can be chosen while developing (scripts/local-db.ps1). Never available in a deployed build.
export const DB_CHOICE_KEY = "cbs-db";
export const localDbAvailable = Boolean(import.meta.env.DEV && import.meta.env.VITE_LOCAL_SUPABASE_URL);
export const usingLocalDb = localDbAvailable && localStorage.getItem(DB_CHOICE_KEY) === "local";

const supabaseUrl = usingLocalDb ? import.meta.env.VITE_LOCAL_SUPABASE_URL : import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = usingLocalDb ? import.meta.env.VITE_LOCAL_SUPABASE_ANON_KEY : import.meta.env.VITE_SUPABASE_ANON_KEY;

let supabase;
try {
  if (supabaseUrl && supabaseAnonKey) {
    supabase = createClient(supabaseUrl, supabaseAnonKey);
  } else {
    console.warn(
      "Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY. Create a .env file — see .env.example"
    );
    supabase = createClient(
      supabaseUrl || "https://placeholder.supabase.co",
      supabaseAnonKey || "placeholder-key"
    );
  }
} catch (err) {
  console.error("Supabase client init failed:", err);
  supabase = createClient(
    "https://placeholder.supabase.co",
    "placeholder-key"
  );
}

export { supabase, supabaseUrl };
