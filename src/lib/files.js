import { supabase, supabaseUrl } from "./supabase";

const STORAGE_PATH = /^\/storage\/v1\/object\/(?:public|authenticated)\/([^/]+)\/(.+)$/;
const R2_PATH = /^\/functions\/v1\/r2-files\/([^/]+)\/(.+)$/;
const LINK_LIFETIME_SECONDS = 3600;

/** Bucket and path of a file stored in our own Supabase project, else null. */
export function parseStorageUrl(url, projectUrl) {
  try {
    const parsed = new URL(url);
    if (parsed.origin !== new URL(projectUrl).origin) return null;
    const r2 = parsed.pathname.match(R2_PATH);
    const match = r2 || parsed.pathname.match(STORAGE_PATH);
    return match ? { bucket: match[1], path: decodeURIComponent(match[2]), ...(r2 && { r2: true }) } : null;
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

const askR2 = async (body) => {
  const { data, error } = await supabase.functions.invoke("r2-files", { body });
  if (error) {
    const details = await error.context?.json?.().catch(() => null);
    throw new Error(details?.error || error.message);
  }
  return data;
};

/** Stores a large file in Cloudflare R2 and returns the link to save in the database. */
export async function uploadPrivateFile(bucket, folder, file) {
  const contentType = file.type || "application/octet-stream";
  const extension = file.name.includes(".") ? file.name.split(".").pop().toLowerCase() : "bin";
  const { uploadUrl, path } = await askR2({
    action: "upload",
    bucket,
    folder,
    extension,
    size: file.size,
    contentType,
  });
  const response = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body: file,
  });
  if (!response.ok) throw new Error(`The upload failed (${response.status})`);
  return `${supabaseUrl}/functions/v1/r2-files/${bucket}/${path}`;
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

  let signedUrl = null;
  try {
    if (file.r2) {
      signedUrl = (await askR2({ action: "read", bucket: file.bucket, path: file.path })).url;
    } else {
      const { data } = await supabase.storage.from(file.bucket).createSignedUrl(file.path, LINK_LIFETIME_SECONDS);
      signedUrl = data?.signedUrl;
    }
  } catch {
    signedUrl = null;
  }

  if (!signedUrl) {
    tab?.close();
    alert("This file could not be opened. It may have been removed, or you may not have access to it.");
    return;
  }
  if (tab) tab.location.replace(signedUrl);
  else window.location.assign(signedUrl);
}
