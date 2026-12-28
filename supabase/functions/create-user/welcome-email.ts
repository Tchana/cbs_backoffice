// The message a person receives when an admin creates their account.

export const RELEASES_PAGE = "https://github.com/Tchana/cbs_app/releases/latest";

export type Downloads = { android?: string; windows?: string; page: string };

/** Direct installer links of the newest release; the release page is always there as a fallback. */
export function pickDownloads(release: unknown): Downloads {
  const assets = (release as { assets?: { name?: string; browser_download_url?: string }[] })?.assets ?? [];
  const find = (ending: string) =>
    assets.find((a) => a.name?.toLowerCase().endsWith(ending))?.browser_download_url;
  return { android: find(".apk"), windows: find(".exe"), page: RELEASES_PAGE };
}

/** Teachers and admins work in the admin platform; everybody else uses the app. */
export const usesAdminPlatform = (role: string) => role === "admin" || role === "teacher";

export type Language = "fr" | "en";

export type Welcome = {
  firstName: string;
  email: string;
  password: string;
  role: string;
  language: Language;
  adminUrl: string;
  downloads: Downloads;
};

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const WORDS = {
  fr: {
    subject: "Votre compte - Center for Biblical Studies",
    hello: "Bonjour",
    created: "Un compte a été créé pour vous au Center for Biblical Studies.",
    email: "Adresse e-mail",
    password: "Mot de passe",
    admin: "Connectez-vous à la plateforme d'administration",
    app: "Téléchargez la dernière version de l'application",
    android: "Téléphone Android",
    windows: "Ordinateur Windows",
    all: "Page de téléchargement",
    change: "À votre première connexion, vous devrez choisir votre propre mot de passe. Ne partagez celui-ci avec personne.",
  },
  en: {
    subject: "Your account - Center for Biblical Studies",
    hello: "Hello",
    created: "An account has been created for you at the Center for Biblical Studies.",
    email: "Email address",
    password: "Password",
    admin: "Sign in to the admin platform",
    app: "Download the newest version of the app",
    android: "Android phone",
    windows: "Windows computer",
    all: "Download page",
    change: "The first time you sign in, you will be asked to choose your own password. Do not share this one with anyone.",
  },
};

/** The message is written in one language: the one chosen for the account. */
export function buildWelcomeEmail({ firstName, email, password, role, language, adminUrl, downloads }: Welcome) {
  const staff = usesAdminPlatform(role);
  const w = WORDS[language] ?? WORDS.fr;

  const links: [string, string][] = [];
  if (staff) {
    links.push([w.admin, adminUrl]);
  } else {
    if (downloads.android) links.push([w.android, downloads.android]);
    if (downloads.windows) links.push([w.windows, downloads.windows]);
    links.push([w.all, downloads.page]);
  }

  const text = [
    `${w.hello} ${firstName},`,
    "",
    w.created,
    "",
    `${w.email}: ${email}`,
    `${w.password}: ${password}`,
    "",
    ...(staff ? [] : [`${w.app}:`]),
    ...links.map(([label, url]) => `${label}: ${url}`),
    "",
    w.change,
  ].join("\n");

  const html = [
    `<p>${w.hello} ${escapeHtml(firstName)},</p>`,
    `<p>${w.created}</p>`,
    `<p>${w.email}: <strong>${escapeHtml(email)}</strong><br>${w.password}: <strong>${escapeHtml(password)}</strong></p>`,
    ...(staff ? [] : [`<p>${w.app}:</p>`]),
    `<ul>${links.map(([label, url]) => `<li><a href="${escapeHtml(url)}">${label}</a></li>`).join("")}</ul>`,
    `<p>${w.change}</p>`,
  ].join("");

  return { subject: w.subject, text, html };
}
