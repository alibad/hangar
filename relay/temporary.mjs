import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { randomId } from "./wire.mjs";

export async function temporaryRelay(root, createServer) {
  const token = randomId();
  const dir = join(root, "var", "relay-dist", "web");
  const local = join(root, "var", "relay-tools", "cloudflared");
  const exe = process.env.HANGAR_CLOUDFLARED || (existsSync(local) ? local : "cloudflared");
  if (!existsSync(join(dir, "app.js"))) throw Error("Build the relay client first.");
  let origin = "";
  const server = createServer({ token, dir, origin: () => origin });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const url = "http://127.0.0.1:" + server.address().port;
  const child = spawn(exe, ["tunnel", "--no-autoupdate", "--protocol", "http2", "--url", url], {
    stdio: ["ignore","pipe","pipe"], windowsHide: true,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, SystemRoot: process.env.SystemRoot },
  });
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    child.kill();
    server.shutdown();
    server.close();
    server.closeAllConnections();
    process.removeListener("exit", stop);
  };
  child.once("exit", stop);
  process.once("exit", stop);
  try {
    await new Promise((resolve, reject) => {
      const fail = () => { clearTimeout(timeout); reject(Error("Could not start the Quick Tunnel.")); };
      const timeout = setTimeout(fail, 30000);
      child.once("error", fail);
      child.once("exit", fail);
      const read = line => {
        const hit = line.toString().match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com\b/);
        if (hit && !origin) { origin = hit[0]; clearTimeout(timeout); resolve(); }
      };
      child.stderr.on("data", read);
      child.stdout.on("data", read);
    });
    if (stopped || !origin) throw Error("Quick Tunnel stopped.");
    return { settings: { origin, token, temporary: true, local: url }, stop, onStop: handler => child.once("exit", handler) };
  } catch (error) { stop(); throw error; }
}
