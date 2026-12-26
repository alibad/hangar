import { execFile, spawn } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { broker } from "./broker.mjs";
import { createHost, save } from "./host.mjs";
import { randomId } from "./wire.mjs";
import { goOrigin, isFunnel } from "./go.mjs";

const run = promisify(execFile);
const file = "funnel.json";
const httpsPort = 8443;
const retryMessage = "Waiting for Tailscale on this computer. Hangar will retry automatically.";

export function readFunnel(dir) {
  try {
    const profile = JSON.parse(readFileSync(join(dir, file), "utf8"));
    if (profile.node && isFunnel(profile.origin)) return profile;
  } catch (error) { if (error.code !== "ENOENT") throw error; }
  return null;
}

export function funnelLink({ root, dir, vault, port, validate, command, profile = null }) {
  let branded = false;
  try { branded = readFileSync(join(dir, "phone-origin"), "utf8").trim() === goOrigin; }
  catch (error) { if (error.code !== "ENOENT") throw error; }
  const settings = { origin: profile?.origin || "", token: randomId(), temporary: false, local: "", branded };
  let stopped = false, host, server, child, timer, auth = "", issue = "", active = false;
  let delay = 1200;
  const read = async args => JSON.parse((await run(command, args, {
    timeout: 7000, windowsHide: true, maxBuffer: 2 * 1024 * 1024,
  })).stdout);

  function disconnect() {
    active = false;
    auth = "";
    clearTimeout(timer);
    const previous = child;
    child = undefined;
    previous?.kill("SIGINT");
    host?.stop();
    host = undefined;
    if (server) {
      server.shutdown();
      server.close();
      server.closeAllConnections();
      server = undefined;
    }
  }

  function retry(reason = retryMessage) {
    disconnect();
    if (stopped) return;
    issue = reason;
    timer = setTimeout(start, delay);
    timer.unref();
    delay = Math.min(30000, delay * 2);
  }

  async function start() {
    if (stopped) return;
    try {
      const status = await read(["status", "--json", "--peers=false"]);
      if (stopped) return;
      if (status.BackendState !== "Running" || !status.CurrentTailnet?.MagicDNSEnabled) return retry();
      const name = status.Self?.DNSName?.replace(/\.$/, "").toLowerCase();
      const node = status.Self?.ID;
      if (!node || !name || !/^[a-z0-9-]+\.[a-z0-9-]+\.ts\.net$/.test(name)) return retry();
      const origin = "https://" + name + ":" + httpsPort;
      if (profile && (profile.node !== node || profile.origin !== origin)) {
        issue = "This computer or its Tailscale address changed. Stop the relay and review the new address before pairing again.";
        return;
      }
      const config = await read(["serve", "status", "--json"]);
      if (stopped) return;
      if ([config, ...Object.values(config?.Foreground || {})].some(c =>
        c?.TCP?.[httpsPort] || c?.Web?.[name + ":" + httpsPort] || c?.AllowFunnel?.[name + ":" + httpsPort])) {
        return retry("Port 8443 is already shared. Hangar will wait without changing the existing service.");
      }
      settings.origin = origin;
      const service = broker({ token: settings.token, dir: join(root, "var", "relay-dist", "web"), origin,
        phoneOrigin: branded ? goOrigin : "" });
      server = service;
      await new Promise((resolve, reject) => {
        service.once("error", reject);
        service.listen(0, "127.0.0.1", resolve);
      });
      if (stopped || service !== server) return;
      const target = "http://127.0.0.1:" + service.address().port;
      settings.local = target;
      host = createHost({ dir, vault, port, validate, settings });
      issue = "";
      const processHandle = spawn(command, ["funnel", "--https=" + httpsPort, target], {
        stdio: ["ignore", "pipe", "pipe"], windowsHide: true,
      });
      child = processHandle;
      const lost = () => {
        if (child === processHandle) retry("Funnel disconnected. Check Tailscale and access to port 8443. Retrying automatically.");
      };
      processHandle.once("error", lost);
      processHandle.once("exit", lost);
      let message = "";
      function inspect(chunk) {
        if (child !== processHandle || active) return;
        message = (message + chunk.toString()).slice(-8192);
        const link = message.match(/https:\/\/login\.tailscale\.com\/[^\s<>"']+(?=\s)/)?.[0];
        if (link) auth = link;
        if (!message.includes("Available on the internet:") || !message.includes(origin + "/") || !message.includes(target)) return;
        try { save(dir, file, { origin, node }); }
        catch { disconnect(); issue = "Could not save startup settings. Check local disk space and retry."; return; }
        profile = { origin, node };
        auth = "";
        active = true;
        delay = 1200;
        clearTimeout(timer);
      }
      processHandle.stdout.on("data", inspect);
      processHandle.stderr.on("data", inspect);
      timer = setTimeout(() => { if (child === processHandle && !active) lost(); }, 300000);
      timer.unref();
    } catch { retry(); }
  }
  function stop(disable = false) {
    if (disable) rmSync(join(dir, file), { force: true });
    stopped = true;
    disconnect();
    process.removeListener("exit", onExit);
  }
  const onExit = () => stop();
  process.once("exit", onExit);
  void start();
  return {
    settings, stop,
    manage(action, id) {
      if (action !== "status" && !(active && host)) throw Error("Relay offline.");
      const status = host?.manage(action, id);
      return { ...status, funnel: true, auth, issue, origin: settings.origin, ready: !!(active && status?.ready), autoStart: !!profile };
    },
  };
}
