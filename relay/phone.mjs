import { answer, keyPattern, packet } from "./wire.mjs";
import { goOrigin, isFunnel, parseInvite } from "./go.mjs";

const name = "hangar-paired-v1";
export { parseInvite as setupPhone };
export const appPath = () => location.pathname === "/go" ? "/go" : "/mobile";
export function remember(phone) {
  try {
    const record = JSON.stringify({ id: phone.id, key: phone.key, relay: phone.relay });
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
    if (location.origin === goOrigin) return isFunnel(saved.relay) ? { id: saved.id, key: saved.key, relay: saved.relay } : null;
    if (!saved.relay) return { id: saved.id, key: saved.key };
  }
  return null;
}

/** The relay drops a browser that sends more than a short burst, then two messages a second. Videos wait their turn. */
export function pace(now = Date.now) {
  let budget = 14, last = now();
  return {
    spend() {
      const at = now();
      budget = Math.min(14, budget + (at - last) * 0.0016) - 1;
      last = at;
    },
    delay: () => Math.max(0, Math.ceil((1 - budget - (now() - last) * 0.0016) / 0.0016)),
  };
}

export function connectPhone(phone, update) {
  let ws, challenge, retry, waiting, timeout, stopped = false, delay = 900;
  const pending = new Map(), rate = pace();
  function rpc(op, body, signal) {
    if (!challenge || ws.readyState !== 1 || stopped || signal?.aborted) return Promise.reject(Error("Reconnect to Hangar."));
    const { request, frame } = packet(phone, challenge, op, body);
    return new Promise((resolve, reject) => {
      const cancel = () => {
        done();
        reject(Error("Connection interrupted. Check Activity before retrying."));
      };
      const done = () => { clearTimeout(limit); pending.delete(request); signal?.removeEventListener("abort", cancel); };
      const limit = setTimeout(() => { cancel(); ws.close(); }, 52000);
      signal?.addEventListener("abort", cancel, { once: true });
      pending.set(request, { cancel, finish(result) { done(); resolve(result); } });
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
      const result = phone.offer ? await rpc("pair", { offer: phone.offer, code: phone.code }) : await rpc("hello");
      if (stopped) return;
      if (result.status === 202) {
        update("waiting");
        waiting = setTimeout(identify, 1800);
      } else if (result.status === 200 && result.data.paired) {
        delete phone.offer;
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
        close();
        if (!phone.offer) forget(phone);
        update("denied");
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
    async request(op, init) {
      if (!["activity", "portfolio", "handoff", "reels", "reel"].includes(op)) throw Error("Unavailable on mobile.");
      while (op === "reel" && rate.delay() && !init?.signal?.aborted) await new Promise(done => setTimeout(done, rate.delay()));
      const result = await rpc(op, init?.body ? JSON.parse(init.body) : undefined, init?.signal);
      return new Response(JSON.stringify(result.data), { status: result.status, headers: { "Content-Type": "application/json" } });
    },
  };
}
