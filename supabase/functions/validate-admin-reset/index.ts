import "jsr:@supabase/functions-js/edge-runtime.d.ts";
declare const Deno: any;

// Retired: this function used to tell anyone whether an email belonged to an admin.
// It now gives every caller the same answer, so older backoffice versions keep working.
// The backoffice checks the role after the emailed code has been verified.
// Once the current backoffice is deployed, the function can be deleted.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve((req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
});
