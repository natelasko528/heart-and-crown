// A Web Lock serializes callbacks, but localStorage reads in another renderer
// can still be stale after it changes hands. Keep per-realm revisions in
// IndexedDB so an unrelated realm's progress never invalidates a save.
type Revisions = Map<string, number>;
export class CheckpointChanged extends Error {}

function transaction<T>(keys: string[], mode: IDBTransactionMode,
    run: (revisions: Revisions, gate: IDBObjectStore) => T): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const open = indexedDB.open('hc_coordination', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('gate');
    open.onerror = () => reject(open.error);
    open.onblocked = () => {
      open.onsuccess = () => open.result.close();
      reject(new Error('Save coordination unavailable'));
    };
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction('gate', mode);
        const gate = tx.objectStore('gate');
        const revisions: Revisions = new Map();
        let result: T;
        tx.oncomplete = () => resolve(result);
        tx.onabort = () => reject(tx.error);
        for (const key of keys) {
          const read = gate.get(key);
          read.onsuccess = () => {
            revisions.set(key, read.result ?? 0);
            if (revisions.size !== keys.length) return;
            try { result = run(revisions, gate); }
            catch (e) { reject(e); try { tx.abort(); } catch { /* Already aborted. */ } }
          };
        }
      } catch (e) { reject(e); }
      finally { db.close(); }
    };
  });
}

export function checkpointLock(keys: string[]) {
  // A tab follows its own writes until the player explicitly loads a realm.
  // Merely receiving a storage event cannot authorize overwriting that save.
  let observed: Promise<Revisions | null> | undefined;
  function observe() {
    observed = transaction(keys, 'readonly', revisions => revisions).catch(() => null);
  }
  async function write<T>(key: string | null, apply: () => T): Promise<T> {
    if (!observed) observe();
    const session = observed;
    // Only Delete all may change multiple slots in a single transaction.
    const targets = key === null ? keys : [key];
    const commit = async () => {
      const known = await session;
      if (!known) {
        if (session === observed) observed = undefined;
        throw new Error('Could not read the save revision');
      }
      const changes: {key:string; before:string|null; after:string|null; revision:number}[] = [];
      try {
        const result = await transaction(targets, 'readwrite', (values, gate) => {
          if (session !== observed || targets.some(k => known.get(k) !== values.get(k))) throw new CheckpointChanged();
          const prior = targets.map(k => localStorage.getItem(k));
          const result = apply();
          targets.forEach((k, i) => {
            const before = prior[i], after = localStorage.getItem(k);
            if (after === before) return;
            const revision = after === null ? 0 : values.get(k)! + 1;
            changes.push({key:k, before, after, revision});
          });
          for (const c of changes) {
            if (c.after === null) gate.delete(c.key);
            else gate.put(c.revision, c.key);
          }
          return result;
        });
        for (const c of changes) known.set(c.key, c.revision);
        return result;
      } catch (error) {
        // An abort after put() must leave retries on the last committed save.
        for (const c of changes) {
          if (localStorage.getItem(c.key) !== c.after) continue;
          if (c.before === null) localStorage.removeItem(c.key);
          else localStorage.setItem(c.key, c.before);
        }
        throw error;
      }
    };
    // Share the original lock with older builds and with Delete all.
    return navigator.locks ? navigator.locks.request(keys[0], commit) : commit();
  }
  return {observe, write};
}
