import nacl from "tweetnacl";
import { answer, b64url, fromB64, keyPattern, packet, randomId, signInNonce } from "./wire.mjs";
import { goOrigin, isFunnel, parseInvite } from "./go.mjs";

const name = "hangar-paired-v1", signing = "hangar-signin-v1";
export { parseInvite as setupPhone };
export const appPath = () => location.pathname === "/go" ? "/go" : "/mobile";
export function remember(phone) {
  try {
    const record = JSON.stringify({ id: phone.id, key: phone.key, relay: phone.relay, ...(phone.secret ? { secret: phone.secret } : {}) });
    localStorage.setItem(name, record);
    return localStorage.getItem(name) === record;
  } catch { return false; }
}
function forget(phone) {
  try {
    if (JSON.parse(localStorage.getItem(name) || "null")?.id === phone.id) localStorage.removeItem(name);
  } catch {}
}
export function identity() {
  const hash = location.hash;
  if (hash.startsWith("#pair=")) {
    const invitation = location.href;
    history.replaceState(null, "", appPath());
    return parseInvite(invitation, location.origin);
  }
  const saved = JSON.parse(localStorage.getItem(name) || "null");
  if (saved && keyPattern.test(saved.id) && keyPattern.test(saved.key)) {
    if (location.origin === goOrigin) return isFunnel(saved.relay) ? { id: saved.id, key: saved.key, relay: saved.relay, ...(keyPattern.test(saved.secret || "") ? { secret: saved.secret } : {}) } : null;
    if (!saved.relay) return { id: saved.id, key: saved.key };
  }
  return null;
}

/** iPadOS calls itself a Mac; touch gives it away. */
export const deviceName = () => /iPhone/.test(navigator.userAgent) ? "iPhone" : /iPad/.test(navigator.userAgent) || navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1 ? "iPad"
  : /Android/.test(navigator.userAgent) ? "Android phone" : /Mac/.test(navigator.platform) ? "Mac browser" : "Browser";

/** Sends the browser to Google. The phone's own key is baked into the request, so the answer only works here. */
export async function startSignIn(clientId) {
  let pair;
  try {
    const saved = JSON.parse(localStorage.getItem(name) || "null");
    if (keyPattern.test(saved?.secret || "")) pair = nacl.box.keyPair.fromSecretKey(fromB64(saved.secret));
  } catch {}
  pair ||= nacl.box.keyPair();
  const id = b64url(pair.publicKey), state = randomId();
  localStorage.setItem(signing, JSON.stringify({ secret: b64url(pair.secretKey), state, until: Date.now() + 600000 }));
  location.assign("https://accounts.google.com/o/oauth2/v2/auth?" + new URLSearchParams({
    client_id: clientId, redirect_uri: location.origin + appPath(), response_type: "id_token", scope: "openid email",
    nonce: await signInNonce(id), state, prompt: "select_account",
  }));
}

/** The way back from Google. Returns the computers this account can open, or null when this is an ordinary visit. */
export async function finishSignIn(find = fetch) {
  const hash = new URLSearchParams(location.hash.slice(1));
  const state = hash.get("state"), token = hash.get("id_token"), problem = hash.get("error");
  if (!state || !token && !problem) return null;
  history.replaceState(null, "", appPath());
  let started = null;
  try { started = JSON.parse(localStorage.getItem(signing) || "null"); localStorage.removeItem(signing); } catch {}
  if (problem) throw Error(problem === "access_denied" ? "Sign-in was cancelled." : "Google could not sign you in. Try again.");
  if (!started || started.state !== state || started.until < Date.now() || !keyPattern.test(started.secret)) throw Error("That sign-in expired. Try again.");
  const response = await find("/go/link", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(data.error || "Could not find your Mac. Try again.");
  const secret = fromB64(started.secret), id = b64url(nacl.box.keyPair.fromSecretKey(secret).publicKey);
  return (data.computers || []).filter(c => isFunnel(c.relay) && keyPattern.test(c.key)).map(c => ({
    name: String(c.name), phone: { id, key: b64url(nacl.box.before(fromB64(c.key), secret)), relay: c.relay, secret: started.secret, token },
  }));
}

/** The relay drops a browser that sends more than a short burst, then two messages a second. Videos wait their turn. */
export function pace(now = Date.now) {
  let most = 14, rate = 0.0016, budget = most, last = now();
  return {
    /** A recognised phone gets a wider lane, so pictures and chats do not crawl. */
    faster() { if (most === 14) { most = 40; rate = 0.008; budget += 26; } },
    slower() { most = 14; rate = 0.0016; budget = 14; last = now(); },
    spend() {
      const at = now();
      budget = Math.min(most, budget + (at - last) * rate) - 1;
      last = at;
    },
    delay: () => Math.max(0, Math.ceil((1 - budget - (now() - last) * rate) / rate)),
  };
}

export function connectPhone(phone, update) {
  let ws, challenge, retry, waiting, timeout, stopped = false, delay = 900;
  const pending = new Map(), rate = pace();
  let version = 1;
  function rpc(op, body, signal, part) {
    if (!challenge || ws.readyState !== 1 || stopped || signal?.aborted) return Promise.reject(Error("Reconnect to Hangar."));
    const { request, frame } = packet(phone, challenge, op, body);
    return new Promise((resolve, reject) => {
      const cancel = () => {
        done();
        reject(Error("Connection interrupted. Check Activity before retrying."));
      };
      const done = () => { clearTimeout(limit); pending.delete(request); signal?.removeEventListener("abort", cancel); };
      const wait = () => setTimeout(() => { cancel(); ws.close(); }, 52000);
      let limit = wait();
      signal?.addEventListener("abort", cancel, { once: true });
      pending.set(request, { cancel, finish(result) {
        if (result.status === 206) { clearTimeout(limit); limit = wait(); return part?.(result.data); }
        done(); resolve(result);
      } });
      rate.spend();
      ws.send(frame);
    });
  }
  function close() {
    stopped = true;
    clearTimeout(retry);
    clearTimeout(timeout);
    clearTimeout(waiting);
    ws?.close();
    for (const entry of pending.values()) entry.cancel();
    window.removeEventListener("online", wake);
    window.removeEventListener("pageshow", wake);
    document.removeEventListener("visibilitychange", wake);
  }
  async function identify() {
    try {
      const result = phone.token ? await rpc("signin", { token: phone.token, name: deviceName() })
        : phone.offer ? await rpc("pair", { offer: phone.offer, code: phone.code }) : await rpc("hello");
      if (stopped) return;
      if (phone.token && result.status !== 200) { close(); return update("refused", result.data?.error); }
      if (result.status === 202) {
        update("waiting");
        waiting = setTimeout(identify, 1800);
      } else if (result.status === 200 && result.data.paired) {
        delete phone.offer;
        delete phone.token;
        version = result.data.v || 1;
        if (version > 1) rate.faster();
        const saved = remember(phone);
        delay = 900;
        update("paired", saved);
      } else ws.close();
    } catch { if (!stopped) ws.close(); }
  }
  function dial() {
    if (stopped || document.hidden || ws?.readyState < 2) return;
    clearTimeout(retry);
    const endpoint = phone.relay || location.origin;
    const socket = new WebSocket(endpoint.replace(/^http/, "ws") + "/v1/phone");
    ws = socket;
    timeout = setTimeout(() => socket.close(), 12000);
    socket.onmessage = ({ data }) => {
      if (socket !== ws || stopped || typeof data !== "string") return;
      if (data === "denied" || data === "revoked") {
        // Only the computer can end a pairing for good. If it merely lost its list, signing in again reuses this phone's key.
        const revoked = data === "revoked";
        close();
        if (!phone.offer && (revoked || !phone.secret)) forget(phone);
        update(revoked ? "revoked" : "denied");
      } else if (data === "retry") socket.close();
      else if (!challenge && data.startsWith("challenge:") && keyPattern.test(data.slice(10))) {
        clearTimeout(timeout);
        challenge = data.slice(10);
        void identify();
      } else {
        const result = answer(phone, challenge, data);
        if (result) pending.get(result.request)?.finish(result);
      }
    };
    socket.onclose = () => {
      if (stopped || ws !== socket) return;
      clearTimeout(timeout);
      clearTimeout(waiting);
      challenge = undefined;
      rate.slower();
      for (const entry of pending.values()) entry.cancel();
      update("offline");
      retry = setTimeout(dial, delay);
      delay = Math.min(15000, delay * 2);
    };
  }
  function wake() {
    if (stopped || document.hidden) return;
    if (ws?.readyState === 1 && challenge && !phone.offer) {
      const current = ws;
      const guard = setTimeout(() => current.close(), 7500);
      rpc("hello").catch(() => current.close()).finally(() => clearTimeout(guard));
    } else if (!ws || ws.readyState === 3) dial();
  }
  window.addEventListener("online", wake);
  window.addEventListener("pageshow", wake);
  document.addEventListener("visibilitychange", wake);
  dial();
  return {
    close,
    async forget() {
      try { await rpc("push-off", undefined, AbortSignal.timeout(5000)); } catch {}
      try {
        const worker = await navigator.serviceWorker?.getRegistration(appPath());
        await (await worker?.pushManager?.getSubscription())?.unsubscribe();
      } catch {}
      close(); forget(phone); location.replace(appPath());
    },
    async notifications(action, body) {
      const result = await rpc("push-" + action, body);
      if (result.status !== 200) throw Error(result.data?.error || "Check Hangar on your Mac.");
      return result.data;
    },
    /** One named request from the shared list in mobile-ops. Long answers arrive in pieces through onPart. */
    async call(name, args = {}, { signal, onPart } = {}) {
      if (version < 2) throw Error("Update Hangar on your Mac to use this.");
      while (rate.delay() && !signal?.aborted) await new Promise(done => setTimeout(done, rate.delay()));
      const result = await rpc("call", { name, args }, signal, onPart);
      if (result.status !== 200) throw Object.assign(Error(result.data?.error || "Your Mac could not finish this. Try again."), { status: result.status });
      return result.data;
    },
    async request(op, init) {
      if (!["activity", "portfolio", "handoff", "reels", "reel"].includes(op)) throw Error("Unavailable on mobile.");
      while (op === "reel" && rate.delay() && !init?.signal?.aborted) await new Promise(done => setTimeout(done, rate.delay()));
      const result = await rpc(op, init?.body ? JSON.parse(init.body) : undefined, init?.signal);
      return new Response(JSON.stringify(result.data), { status: result.status, headers: { "Content-Type": "application/json" } });
    },
  };
}
