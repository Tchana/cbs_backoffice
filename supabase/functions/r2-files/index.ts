// Hands out short-lived links to upload or open the large files kept in Cloudflare R2.
// The R2 keys stay here: the admin site and the app never see them.
// Secrets: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { AwsV4Signer } from "npm:aws4fetch@1.0.20";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const BUCKETS = ["book-files", "lesson-files", "assignment-files", "assignment-submissions"];
const MB = 1024 * 1024;
// The free allowance is shared by everyone, so students get a smaller limit.
const MAX_BYTES: Record<string, number> = { "assignment-submissions": 20 * MB };
const DEFAULT_MAX_BYTES = 200 * MB;
const SEGMENT = /^[A-Za-z0-9_-]+$/;
const LINK_SECONDS = 3600;

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const env = (name: string) => {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`The server is missing the ${name} setting`);
  return value;
};

const presign = async (
  method: "GET" | "PUT",
  key: string,
  headers: Record<string, string> = {},
  query: Record<string, string> = {},
) => {
  const path = key.split("/").map(encodeURIComponent).join("/");
  const url = new URL(`https://${env("R2_ACCOUNT_ID")}.r2.cloudflarestorage.com/${env("R2_BUCKET")}/${path}`);
  url.searchParams.set("X-Amz-Expires", String(LINK_SECONDS));
  for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value);
  const signer = new AwsV4Signer({
    method,
    url: url.toString(),
    headers,
    accessKeyId: env("R2_ACCESS_KEY_ID"),
    secretAccessKey: env("R2_SECRET_ACCESS_KEY"),
    service: "s3",
    region: "auto",
    signQuery: true,
    // Signs the size and type too, so an upload cannot be larger than announced.
    allHeaders: true,
  });
  return (await signer.sign()).url.toString();
};

// Tells R2 to send the file as a download with this name. Written without spaces,
// which a signed link could turn into "+".
const asDownload = (name: string): Record<string, string> => {
  const clean = name.replace(/[\u0000-\u001f\u007f\\/]/g, " ").trim().slice(0, 150);
  if (!clean) return {};
  const encoded = encodeURIComponent(clean).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`);
  return { "response-content-disposition": `attachment;filename*=UTF-8''${encoded}` };
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply(405, { error: "Use POST" });

  try {
    const authorization = req.headers.get("Authorization");
    if (!authorization) return reply(401, { error: "Please sign in" });
    const caller = createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), {
      global: { headers: { Authorization: authorization } },
    });
    const allowed = async (bucket: string, name: string, write: boolean) => {
      const { data, error } = await caller.rpc("r2_file_access", {
        p_bucket: bucket,
        p_name: name,
        p_write: write,
      });
      return !error && data === true;
    };

    const body = await req.json();
    const bucket = String(body.bucket || "");
    if (!BUCKETS.includes(bucket)) return reply(400, { error: "Unknown kind of file" });

    if (body.action === "read") {
      const path = String(body.path || "");
      if (path.split("/").some((part) => !part || part === "." || part === "..")) {
        return reply(400, { error: "Invalid file name" });
      }
      if (!(await allowed(bucket, path, false))) return reply(403, { error: "You may not open this file" });
      const query = asDownload(String(body.download || ""));
      return reply(200, { url: await presign("GET", `${bucket}/${path}`, {}, query) });
    }

    if (body.action === "upload") {
      const folder = String(body.folder || "");
      const extension = String(body.extension || "").toLowerCase();
      const size = Number(body.size);
      const contentType = String(body.contentType || "application/octet-stream");
      const parts = folder.split("/");
      if (parts.length > 2 || !parts.every((part) => SEGMENT.test(part)) || !/^[a-z0-9]{1,8}$/.test(extension)) {
        return reply(400, { error: "Invalid file name" });
      }
      const limit = MAX_BYTES[bucket] ?? DEFAULT_MAX_BYTES;
      if (!Number.isInteger(size) || size <= 0 || size > limit) {
        return reply(413, { error: `The file must be smaller than ${limit / MB} MB` });
      }
      // The name is chosen here, so an upload can never replace an existing file.
      const path = `${folder}/${crypto.randomUUID()}.${extension}`;
      if (!(await allowed(bucket, path, true))) return reply(403, { error: "You may not add this file" });
      const uploadUrl = await presign("PUT", `${bucket}/${path}`, {
        "content-type": contentType,
        "content-length": String(size),
      });
      return reply(200, { uploadUrl, path });
    }

    return reply(400, { error: "Unknown action" });
  } catch (error) {
    console.error(error);
    return reply(500, { error: "The file server is not set up correctly" });
  }
});
