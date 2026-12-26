import nacl from "tweetnacl";

export const notices = `Orca · cloud/apps/relay-edge/src/bytes.ts
https://github.com/stablyai/orca/blob/36d96ab8af5687a0f3e742f9aad8ff469950bcbe/cloud/apps/relay-edge/src/bytes.ts
Happy · packages/happy-cli/src/api/encryption.ts
https://github.com/slopus/happy/blob/38ab64b0afb3ac670879d0b017d24df2f6105a41/packages/happy-cli/src/api/encryption.ts

MIT License

Copyright (c) 2026 Lovecast Inc.
Copyright (c) 2026 Happy Coder Contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;

export const maxFrame = 1024 * 1024;
/** Largest message from a phone the host has recognised. Room for a slice of a picture or a long chat. */
export const trustedFrame = 384 * 1024;
/** Bumped when the phone page needs something an older Hangar cannot do. */
export const linkVersion = 2;
export const keyPattern = /^[A-Za-z0-9_-]{43}$/;
export function frameOver(message, limit) {
  if (typeof message !== "string") return message.byteLength > limit;
  if (message.length * 3 <= limit) return false;
  return message.length > limit || new TextEncoder().encode(message).byteLength > limit;
}

export function b64url(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function fromB64(value) {
  const binary = atob(value.replaceAll("-", "+").replaceAll("_", "/"));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export const randomId = () => b64url(nacl.randomBytes(32));

export function seal(data, key) {
  const nonce = nacl.randomBytes(nacl.secretbox.nonceLength);
  const plaintext = new TextEncoder().encode(JSON.stringify(data));
  const encrypted = nacl.secretbox(plaintext, nonce, key);
  const result = new Uint8Array(nonce.length + encrypted.length);
  result.set(nonce, 0);
  result.set(encrypted, nonce.length);
  return b64url(result);
}

export function openBox(value, key) {
  if (typeof value !== "string") return null;
  try {
    const bundle = fromB64(value);
    const length = nacl.secretbox.nonceLength;
    if (bundle.length < length + nacl.secretbox.overheadLength) return null;
    const contents = nacl.secretbox.open(bundle.subarray(length), bundle.subarray(0, length), key);
    return contents && JSON.parse(new TextDecoder().decode(contents));
  } catch { return null; }
}

export function newPhone(fragment) {
  const parts = fragment.slice(6).split(".");
  if (!fragment.startsWith("#pair=") || parts.length !== 2 || !parts.every(v => keyPattern.test(v))) throw Error("Scan a new code.");
  const [offer, host] = parts;
  const phone = nacl.box.keyPair();
  const key = nacl.box.before(fromB64(host), phone.secretKey);
  return { id: b64url(phone.publicKey), key: b64url(key), offer, code: String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, "0") };
}

/** What a Google sign-in is bound to: only the phone holding this key can use the resulting token. */
export async function signInNonce(id) {
  return b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("hangar-link:" + id))));
}

export function packet(phone, challenge, op, body, at = Date.now()) {
  const request = randomId();
  const data = seal({ v: 1, dir: "request", challenge, request, at, op, body, id: phone.id }, fromB64(phone.key));
  return { request, frame: JSON.stringify({ id: phone.id, pair: op === "pair", ...(op === "signin" ? { signin: true } : {}), data }) };
}

export function answer(phone, challenge, data) {
  const reply = openBox(data, fromB64(phone.key));
  return reply?.v === 1 && reply.dir === "response" && reply.challenge === challenge && reply.id === phone.id ? reply : null;
}
