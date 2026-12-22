import { DatabaseSync } from "node:sqlite";
import { chmodSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { ReachProvider, ReachState } from "./distribution-reach-shared";

export class ReachError extends Error {
  status: number;
  constructor(message: string, status = 400) { super(message); this.status = status; }
}
export function openReachStore(file: string) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file);
  chmodSync(file, 0o600);
  db.exec("PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS reach (host TEXT PRIMARY KEY, revision INTEGER NOT NULL, body TEXT NOT NULL); CREATE TABLE IF NOT EXISTS reach_keys (host TEXT NOT NULL, provider TEXT NOT NULL, secret TEXT NOT NULL, PRIMARY KEY(host, provider));");
  return {
    load(host: string, initial: ReachState): ReachState {
      const row = db.prepare("SELECT body FROM reach WHERE host=?").get(host) as { body: string } | undefined;
      if (!row) return initial;
      const saved = JSON.parse(row.body) as ReachState;
      const sources = new Map(saved.opportunities.map(x => [x.id, x]));
      return { ...saved, opportunities: [...initial.opportunities.map(x => sources.get(x.id) ?? x), ...saved.opportunities.filter(x => !initial.opportunities.some(seed => seed.id === x.id))] };
    },
    key(host: string, provider: ReachProvider): { token: string; account?: string } | null {
      const row = db.prepare("SELECT secret FROM reach_keys WHERE host=? AND provider=?").get(host, provider) as { secret: string } | undefined;
      return row ? JSON.parse(row.secret) : null;
    },
    save(host: string, previous: ReachState, next: ReachState, credential?: { provider: ReachProvider; value: { token: string; account?: string } | null }): ReachState {
      db.exec("BEGIN IMMEDIATE");
      try {
        const row = db.prepare("SELECT revision FROM reach WHERE host=?").get(host) as { revision: number } | undefined;
        if ((row?.revision ?? 0) !== previous.revision) throw new ReachError("This workspace changed. Reload before saving your edits.", 409);
        const state = { ...next, revision: previous.revision + 1 };
        db.prepare("INSERT INTO reach VALUES (?,?,?) ON CONFLICT(host) DO UPDATE SET revision=excluded.revision, body=excluded.body").run(host, state.revision, JSON.stringify(state));
        if (credential?.value) db.prepare("INSERT INTO reach_keys VALUES (?,?,?) ON CONFLICT(host,provider) DO UPDATE SET secret=excluded.secret").run(host, credential.provider, JSON.stringify(credential.value));
        else if (credential) db.prepare("DELETE FROM reach_keys WHERE host=? AND provider=?").run(host, credential.provider);
        db.exec("COMMIT");
        return state;
      } catch (error) { db.exec("ROLLBACK"); throw error; }
    },
    close() { db.close(); },
  };
}
