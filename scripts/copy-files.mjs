// Downloads stored files from the online project and uploads them to the local one.
// Called by copy-cloud-to-local.ps1, which passes the addresses and keys as environment variables.
import fs from 'node:fs';

const { CLOUD_URL, CLOUD_SERVICE_KEY, LOCAL_URL, LOCAL_SERVICE_KEY } = process.env;
const files = JSON.parse(fs.readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, ''));
const encode = (name) => name.split('/').map(encodeURIComponent).join('/');
const auth = (key) => ({ apikey: key, Authorization: `Bearer ${key}` });

let copied = 0, skipped = 0, failed = 0;
for (const [i, file] of files.entries()) {
  const object = `${file.bucket}/${encode(file.name)}`;
  if (!file.public && !CLOUD_SERVICE_KEY) { skipped++; continue; }
  try {
    const download = CLOUD_SERVICE_KEY
      ? await fetch(`${CLOUD_URL}/storage/v1/object/${object}`, { headers: auth(CLOUD_SERVICE_KEY) })
      : await fetch(`${CLOUD_URL}/storage/v1/object/public/${object}`);
    if (!download.ok) throw new Error(`download ${download.status}`);
    const upload = await fetch(`${LOCAL_URL}/storage/v1/object/${object}`, {
      method: 'POST',
      headers: { ...auth(LOCAL_SERVICE_KEY), 'Content-Type': file.type || 'application/octet-stream', 'x-upsert': 'true' },
      body: Buffer.from(await download.arrayBuffer()),
    });
    if (!upload.ok) throw new Error(`upload ${upload.status}`);
    copied++;
    process.stdout.write(`\r${i + 1}/${files.length} files`);
  } catch (error) {
    failed++;
    console.error(`\n${object}: ${error.message}`);
  }
}
console.log(`\nFiles copied: ${copied}, skipped: ${skipped}, failed: ${failed}`);
