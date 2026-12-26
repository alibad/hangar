/**
 * Lets your own Google account link your phones to this computer.
 *
 *   node --experimental-strip-types relay/sign-in.mjs <web client id> <email> [more emails]
 *
 * It saves who may sign in on this computer and prints the one setting the website needs. Neither holds a password.
 */
import { homedir, hostname } from "node:os";
import { join } from "node:path";
import { hostIdentity, save } from "./host.mjs";
import { readFunnel } from "./funnel.mjs";
import { ownerSettings } from "./owner.mjs";
import { b64url } from "./wire.mjs";

export function setup({ dir, vault, clientId, emails, name }) {
  const owner = ownerSettings({ clientId, emails });
  if (!owner || owner.emails.length !== emails.length) throw Error("Give a Google web client id, then one to five email addresses.");
  const funnel = readFunnel(dir);
  if (!funnel) throw Error("Turn on phone access in Hangar first, so this computer has a lasting address.");
  for (const place of [dir, vault]) save(place, "owner.json", owner);
  return { owner, computers: [{ name, relay: funnel.origin, key: b64url(hostIdentity(dir, vault).publicKey) }] };
}

if (import.meta.main ?? process.argv[1]?.endsWith("relay/sign-in.mjs")) {
  const [clientId, ...emails] = process.argv.slice(2);
  try {
    const link = setup({ dir: join(process.cwd(), "var", "relay"), vault: join(homedir(), ".hangar", "phones"), clientId, emails, name: process.env.HANGAR_NAME || hostname().replace(/\.local$/, "") });
    console.log("Saved. Restart Hangar, then set HANGAR_LINK on the website to:\n\n" + JSON.stringify(link));
  } catch (error) { console.error(error.message); process.exit(1); }
}
