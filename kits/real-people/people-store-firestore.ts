// Keeps visitors in Firestore, one document per browser in `visitors`. Browsers never touch the collection: the app's
// security rules must deny it, which rules that deny by default already do.

import { applyStep, type PeopleStore, type StoredVisitor } from "./people-server";

// The few parts of firebase-admin's Firestore used here, so the kit needs no import from it.
interface Doc { data(): Record<string, unknown> | undefined; ref: unknown }
interface Query { get(): Promise<{ docs: Doc[] }>; limit(n: number): Query }
interface Collection extends Query {
  doc(id: string): unknown;
  where(field: string, op: string, value: unknown): Query;
  orderBy(field: string): Query;
}
interface Transaction { get(ref: unknown): Promise<Doc>; set(ref: unknown, data: object, options: { merge: boolean }): unknown }
interface Batch { delete(ref: unknown): unknown; commit(): Promise<unknown> }
interface Database {
  collection(name: string): Collection;
  runTransaction(run: (tx: Transaction) => Promise<void>): Promise<void>;
  batch(): Batch;
}

/** `firestore` is what firebase-admin's getFirestore() returns. */
export function firestorePeople(firestore: unknown, name = "visitors"): PeopleStore {
  const db = firestore as Database;
  const visitors = () => db.collection(name);
  return {
    async record(id, _since, step, now) {
      const ref = visitors().doc(id);
      await db.runTransaction(async (tx) => {
        const had = (await tx.get(ref)).data() as StoredVisitor | undefined;
        const change = applyStep(had ?? null, step, now);
        if (Object.keys(change).length) tx.set(ref, change, { merge: true });
      });
    },
    async read(since) {
      const [recent, first] = await Promise.all([
        visitors().where("firstSeenAt", ">=", since).get(),
        visitors().orderBy("firstSeenAt").limit(1).get(),
      ]);
      const firstSeenAt = first.docs[0]?.data()?.firstSeenAt;
      return {
        visitors: recent.docs.map((d) => d.data() as unknown as StoredVisitor),
        firstSeenAt: typeof firstSeenAt === "number" ? firstSeenAt : null,
      };
    },
    async forget(account) {
      const { docs } = await visitors().where("account", "==", account).get();
      const batch = db.batch();
      for (const d of docs) batch.delete(d.ref);
      await batch.commit();
    },
  };
}
