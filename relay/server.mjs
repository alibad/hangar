import { broker } from "./broker.mjs";
import { join } from "node:path";
const token = process.env.HANGAR_RELAY_TOKEN;
const origin = process.env.HANGAR_RELAY_ORIGIN;
const server = broker({ token, origin, dir: join(__dirname, "web") });
server.listen(Number(process.env.PORT) || 8080, process.env.HANGAR_RELAY_BIND || "127.0.0.1");
