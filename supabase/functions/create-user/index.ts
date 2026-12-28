import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { sendWelcome } from "./send-welcome.ts";
import { generatePassword } from "./password.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: "Missing Authorization header" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!token) {
      return new Response(
        JSON.stringify({ error: "Missing or invalid Bearer token" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceKey) {
      return new Response(
        JSON.stringify({
          error: "Server misconfiguration",
          detail: "Edge Function missing SUPABASE_URL, SUPABASE_ANON_KEY, or SUPABASE_SERVICE_ROLE_KEY.",
        }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const anonClient = createClient(supabaseUrl, supabaseAnonKey);
    const { data: { user: caller }, error: authError } = await anonClient.auth.getUser(token);
    if (authError || !caller) {
      const detail = authError?.message || "Invalid or expired token. Please log in again.";
      console.error("[create-user] JWT validation failed:", detail);
      return new Response(
        JSON.stringify({
          error: "Unauthorized",
          detail,
        }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const adminClient = createClient(supabaseUrl, supabaseServiceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: profile } = await adminClient
      .from("profiles")
      .select("role")
      .eq("id", caller.id)
      .single();

    if (profile?.role !== "admin") {
      return new Response(
        JSON.stringify({ error: "Forbidden: admin role required" }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const body = await req.json();
    const {
      email,
      first_name,
      last_name,
      role,
      phone,
      vocation,
      testimony,
      journey,
    } = body;
    const language = body.language === "en" ? "en" : "fr";

    if (!email || !first_name || !last_name || !role) {
      return new Response(
        JSON.stringify({ error: "Missing required fields: email, first_name, last_name, role" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const validRoles = ["admin", "teacher", "student", "library_user"];
    if (!validRoles.includes(role)) {
      return new Response(
        JSON.stringify({ error: "Invalid role. Must be admin, teacher, student, or library_user." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const password = generatePassword();
    const { data: newUser, error: createError } =
      await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        first_name,
        last_name,
        role,
        language,
        must_change_password: true,
        phone: phone || null,
        vocation: vocation || null,
        testimony: testimony || null,
        journey: journey || null,
      },
    });

    if (createError) {
      return new Response(
        JSON.stringify({ error: createError.message }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (newUser.user?.id) {
      // The database creates accounts as students; the server key grants the requested role.
      const updates: Record<string, unknown> = { role };
      if (phone) updates.phone = phone;
      if (vocation) updates.vocation = vocation;
      if (testimony) updates.testimony = testimony;
      if (journey) updates.journey = journey;
      const { data: saved, error: roleError } = await adminClient
        .from("profiles")
        .update(updates)
        .eq("id", newUser.user.id)
        .select("role")
        .maybeSingle();
      if (roleError || saved?.role !== role) {
        // Never leave an account with the wrong role behind.
        await adminClient.auth.admin.deleteUser(newUser.user.id);
        return new Response(
          JSON.stringify({ error: `The account was not created: its role could not be set (${roleError?.message ?? "unexpected role"}).` }),
          { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
    }

    // The account exists from here on: a mail problem is reported, never turned into a failure.
    let emailSent = false;
    let emailError: string | undefined;
    try {
      await sendWelcome({ firstName: first_name, email, password, role, language });
      emailSent = true;
    } catch (error) {
      console.error("[create-user] Welcome email failed:", error);
      emailError = error instanceof Error ? error.message : "The email could not be sent.";
    }

    return new Response(
      JSON.stringify({
        id: newUser.user?.id,
        email: newUser.user?.email,
        emailSent,
        emailError,
        // Only when the person could not be emailed: the admin then hands it over.
        temporaryPassword: emailSent ? undefined : password,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err.message || "Internal server error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
