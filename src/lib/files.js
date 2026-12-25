import { supabase, supabaseUrl } from "./supabase";

const STORAGE_PATH = /^\/storage\/v1\/object\/(?:public|authenticated)\/([^/]+)\/(.+)$/;
const LINK_LIFETIME_SECONDS = 3600;

/** Bucket and path of a file stored in our own Supabase project, else null. */
export function parseStorageUrl(url, projectUrl) {
  try {
    const parsed = new URL(url);
    if (parsed.origin !== new URL(projectUrl).origin) return null;
    const match = parsed.pathname.match(STORAGE_PATH);
    return match ? { bucket: match[1], path: decodeURIComponent(match[2]) } : null;
  } catch {
    return null;
  }
}

/** Only web links may be opened: stored links can come from students. */
export function isWebUrl(url) {
  try {
    return ["http:", "https:"].includes(new URL(url).protocol);
  } catch {
    return false;
  }
}

/**
 * Opens a stored link in a new tab. Course files, books and homework are private,
 * so files of this project are opened through a temporary link.
 */
export async function openFile(url) {
  if (!url) return;
  if (!isWebUrl(url)) {
    alert("This link is not valid.");
    return;
  }

  const file = parseStorageUrl(url, supabaseUrl);
  if (!file) {
    window.open(url, "_blank", "noopener,noreferrer");
    return;
  }

  // Opened before the request, otherwise browsers block it as a pop-up.
  const tab = window.open("", "_blank");
  if (tab) tab.opener = null;

  const { data, error } = await supabase.storage
    .from(file.bucket)
    .createSignedUrl(file.path, LINK_LIFETIME_SECONDS);

  if (error || !data?.signedUrl) {
    tab?.close();
    alert("This file could not be opened. It may have been removed, or you may not have access to it.");
    return;
  }
  if (tab) tab.location.replace(data.signedUrl);
  else window.location.assign(data.signedUrl);
}
