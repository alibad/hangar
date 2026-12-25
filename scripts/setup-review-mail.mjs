// Save where the review email goes. The password stays in Keychain: this only stores the name of that item.
// node --experimental-strip-types scripts/setup-review-mail.mjs --to you@example.com --from hangar@example.com \
//   --host mail.example.com --user mailbox --keychain my-mail-item [--port 465] [--every day|week|off]
import { parseArgs } from "node:util";
import { saveMailSettings, mailSettings } from "../src/lib/instagram/mail.ts";
import { openStudio } from "../src/lib/instagram/store.ts";
import { studioRoot } from "./instagram-root.mjs";

const { values } = parseArgs({ options: Object.fromEntries(["to", "from", "host", "user", "keychain", "port", "every"].map((k) => [k, { type: "string" }])) });
const db = openStudio(studioRoot());
try {
  saveMailSettings(db, values);
  const { every } = mailSettings(db);
  console.log("Saved. The review email is set to: " + every);
} finally { db.close(); }
