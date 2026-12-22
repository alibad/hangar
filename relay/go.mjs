import { b64url, fromB64, newPhone } from "./wire.mjs";

export const goOrigin = "https://hangar.humanquest.net";
export const goPage = goOrigin + "/go";

export function isFunnel(value) {
  return typeof value === "string" && /^https:\/\/[a-z0-9-]{1,63}\.[a-z0-9-]{1,63}\.ts\.net:8443$/.test(value);
}

export function pairingUrl(origin, branded, id, publicKey) {
  const fragment = "#pair=" + id + "." + b64url(publicKey);
  if (!branded) return origin + "/mobile" + fragment;
  if (!isFunnel(origin)) throw Error("Stable relay required.");
  return goPage + fragment + "." + b64url(new TextEncoder().encode(origin));
}

export function parseInvite(raw, origin) {
  const url = new URL(raw.trim());
  if (url.origin !== origin || url.username || url.password || url.search) throw Error("Wrong setup address.");
  if (origin === goOrigin) {
    const parts = url.hash.split(".");
    if (url.pathname !== "/go" || parts.length !== 3 || !/^[a-zA-Z0-9_-]{1,240}$/.test(parts[2])) throw Error("Wrong setup code.");
    const relay = new TextDecoder().decode(fromB64(parts[2]));
    if (!isFunnel(relay)) throw Error("Invalid relay.");
    return { ...newPhone(parts[0] + "." + parts[1]), relay };
  }
  if (url.pathname !== "/mobile") throw Error("Wrong setup address.");
  return newPhone(url.hash);
}
