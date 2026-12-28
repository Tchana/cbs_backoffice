// The first password of a new account. Its owner replaces it at the first sign-in.
// Look-alike characters (0 O 1 l I) are left out because people retype it from an email.
const GROUPS = ["abcdefghijkmnpqrstuvwxyz", "ABCDEFGHJKLMNPQRSTUVWXYZ", "23456789", "@#$%&*?"];

function randomBelow(limit: number): number {
  const ceiling = 256 - (256 % limit);
  const byte = new Uint8Array(1);
  do crypto.getRandomValues(byte); while (byte[0] >= ceiling);
  return byte[0] % limit;
}

/** At least one of each group, which is what the app and the admin site require. */
export function generatePassword(length = 12): string {
  const all = GROUPS.join("");
  const chars = GROUPS.map((g) => g[randomBelow(g.length)]);
  while (chars.length < length) chars.push(all[randomBelow(all.length)]);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomBelow(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}
