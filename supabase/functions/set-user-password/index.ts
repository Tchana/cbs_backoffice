import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

// An admin sets a new password for any account. People have no other way to recover a lost one.
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
    if (!token) return reply(401, { error: "Missing Bearer token" });

    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { autoRefreshToken: false, persistSession: false } },
    );

    const { data: { user: caller }, error: authError } = await admin.auth.getUser(token);
    if (authError || !caller) return reply(401, { error: "Session expired. Please log in again." });

    const { data: profile } = await admin.from("profiles").select("role").eq("id", caller.id).maybeSingle();
    if (profile?.role !== "admin") return reply(403, { error: "Forbidden: admin role required" });

    const { user_id, password } = await req.json();
    if (typeof user_id !== "string" || typeof password !== "string" || password.length < 8) {
      return reply(400, { error: "A user and a password of at least 8 characters are required." });
    }

    // A password someone else chose is temporary: its owner replaces it at the next sign-in.
    const { error } = await admin.auth.admin.updateUserById(user_id, {
      password,
      ...(user_id === caller.id ? {} : { user_metadata: { must_change_password: true } }),
    });
    if (error) return reply(400, { error: error.message });
    return reply(200, { success: true });
  } catch (err) {
    return reply(500, { error: err instanceof Error ? err.message : "Internal server error" });
  }
});
