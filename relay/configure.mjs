import { join } from "node:path";
import { save } from "./host.mjs";
import { keyPattern } from "./wire.mjs";

const origin = process.argv[2];
const token = process.env.HANGAR_RELAY_TOKEN;
if (!origin || !/^https:\/\//.test(origin) || new URL(origin).origin !== origin || !keyPattern.test(token || "")) {
  throw Error("Set HANGAR_RELAY_TOKEN to the relay’s 32-byte base64url secret and pass its HTTPS origin.");
}
save(join(process.cwd(),"var","relay"), "config.json", { origin, token });
console.log("Saved locally. Open Mobile view → Connect.");
