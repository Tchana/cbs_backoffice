// Sends the welcome message through the school's outgoing mail account.
// Secrets: SMTP_HOST, SMTP_USER, SMTP_PASS; optional SMTP_PORT (465), SMTP_FROM and ADMIN_URL.
// Online the port must be 465: Supabase blocks 25 and 587 for functions.
// Any other port is for a local mail catcher and is not encrypted from the start.
import nodemailer from "npm:nodemailer@6.9.16";
import { buildWelcomeEmail, type Downloads, type Language, pickDownloads, RELEASES_PAGE, usesAdminPlatform } from "./welcome-email.ts";

declare const Deno: any;

async function latestDownloads(): Promise<Downloads> {
  try {
    const response = await fetch("https://api.github.com/repos/Tchana/cbs_app/releases/latest", {
      headers: { "User-Agent": "cbs-server", Accept: "application/vnd.github+json" },
      signal: AbortSignal.timeout(5000),
    });
    if (response.ok) return pickDownloads(await response.json());
  } catch (error) {
    console.error("[create-user] Could not read the latest release:", error);
  }
  return { page: RELEASES_PAGE };
}

export async function sendWelcome(
  account: { firstName: string; email: string; password: string; role: string; language: Language },
) {
  const host = Deno.env.get("SMTP_HOST");
  const user = Deno.env.get("SMTP_USER");
  const pass = Deno.env.get("SMTP_PASS");
  if (!host || !user || !pass) throw new Error("Email is not set up on the server yet.");

  const message = buildWelcomeEmail({
    ...account,
    adminUrl: Deno.env.get("ADMIN_URL") || "https://cbs-backoffice.vercel.app",
    downloads: usesAdminPlatform(account.role) ? { page: RELEASES_PAGE } : await latestDownloads(),
  });

  const port = Number(Deno.env.get("SMTP_PORT") || 465);
  const transport = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });
  await transport.sendMail({
    from: { name: "Center for Biblical Studies", address: Deno.env.get("SMTP_FROM") || user },
    to: account.email,
    ...message,
  });
}
