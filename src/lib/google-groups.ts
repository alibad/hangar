// The Google Group each app's own emails go to: sign-ups, feedback, errors and reports. Pure rules here; the file is
// var/google-groups.json (google-groups-store.ts), which is never committed.

/** Product id to group address. */
export type GoogleGroups = Record<string, string>;

const PRODUCT_ID = /^(?!.*\.\.)[A-Za-z0-9_][A-Za-z0-9_.:@=+/-]{0,119}$/;

export class GroupInputError extends Error {}

/** A group from whatever someone pastes: its name, its address or its page. "" clears it. */
export function groupAddress(value: unknown): string {
  if (typeof value !== "string") throw new GroupInputError("Write the group's name or address.");
  const text = value.trim().toLowerCase();
  if (!text) return "";
  const page = text.match(/^(?:https?:\/\/)?groups\.google\.com\/(?:u\/\d+\/)?g\/([^/?#]+)/)?.[1];
  const address = page || !text.includes("@") ? `${page ?? text}@googlegroups.com` : text;
  if (!/^[a-z0-9][a-z0-9._+-]{0,62}@googlegroups\.com$/.test(address)) throw new GroupInputError("That isn't a Google Group. Try its name, such as my-app.");
  return address;
}

export const groupPage = (address: string) => `https://groups.google.com/g/${encodeURIComponent(address.split("@")[0])}`;

/** A stored file read back: anything malformed is dropped. */
export function normalizeGroups(raw: unknown): GoogleGroups {
  const groups: GoogleGroups = Object.create(null);
  if (raw && typeof raw === "object") for (const [id, value] of Object.entries(raw)) {
    try { const address = PRODUCT_ID.test(id) && groupAddress(value); if (address) groups[id] = address; } catch { /* dropped */ }
  }
  return groups;
}

export function setGroup(groups: GoogleGroups, change: unknown): GoogleGroups {
  const { product, group } = (change && typeof change === "object" ? change : {}) as { product?: unknown; group?: unknown };
  if (typeof product !== "string" || !PRODUCT_ID.test(product)) throw new GroupInputError("Choose a product from the board.");
  const next: GoogleGroups = Object.assign(Object.create(null), groups), address = groupAddress(group);
  if (address) next[product] = address; else delete next[product];
  return next;
}
