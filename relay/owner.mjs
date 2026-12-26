import { createRemoteJWKSet, jwtVerify } from "jose";
import { signInNonce } from "./wire.mjs";

/**
 * Google sign-in for the owner's own phones.
 *
 * The phone's key is hashed into the token's nonce, so a token copied from somewhere else cannot link another device.
 * Google's public keys are all that is needed: no client secret, no service account, nothing to leak.
 */
const google = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
const clientPattern = /^[\w-]{10,120}\.apps\.googleusercontent\.com$/;

export function ownerSettings(raw) {
  if (!raw || !clientPattern.test(raw.clientId || "") || !Array.isArray(raw.emails)) return null;
  const emails = raw.emails.filter(e => typeof e === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)).map(e => e.toLowerCase());
  return emails.length && emails.length <= 5 ? { clientId: raw.clientId, emails } : null;
}

export async function verifyOwner(token, owner, { phone, keys = google, now = Date.now } = {}) {
  if (typeof token !== "string" || token.length > 4096 || !owner) return null;
  try {
    const { payload } = await jwtVerify(token, keys, {
      issuer: ["https://accounts.google.com", "accounts.google.com"], audience: owner.clientId,
      algorithms: ["RS256"], maxTokenAge: 600, clockTolerance: 30, currentDate: new Date(now()),
    });
    if (payload.email_verified !== true || typeof payload.email !== "string") return null;
    if (!owner.emails.includes(payload.email.toLowerCase())) return null;
    if (phone !== undefined && payload.nonce !== await signInNonce(phone)) return null;
    return payload.email.toLowerCase();
  } catch { return null; }
}
