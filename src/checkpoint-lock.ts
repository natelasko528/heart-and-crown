// A Web Lock serializes callbacks, but localStorage reads in another renderer
// can still be stale after it changes hands. Keep a revision in IndexedDB,
// whose readwrite transactions observe the preceding transaction's commit.
// The realm itself stays in localStorage, including for offline recovery.
type Revision = { value: number };
export class CheckpointChanged extends Error {}

function transaction<T>(key: string, mode: IDBTransactionMode,
    run: (revision: number, gate: IDBObjectStore) => T): Promise<T> {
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
        const read = gate.get(key);
        let result: T;
        tx.oncomplete = () => resolve(result);
        tx.onabort = () => reject(tx.error);
        read.onsuccess = () => {
          try { result = run(read.result ?? 0, gate); }
          catch (e) { reject(e); tx.abort(); }
        };
      } catch (e) { reject(e); }
      finally { db.close(); }
    };
  });
}

export function checkpointLock(key: string) {
  // A tab follows its own writes until the player explicitly loads a realm.
  // Merely receiving a storage event cannot authorize overwriting that save.
  let observed: Promise<Revision | null> | undefined;
  function observe() {
    observed = transaction(key, 'readonly', value => ({value})).catch(() => null);
  }
  async function write<T>(apply: () => T): Promise<T> {
    if (!observed) observe();
    const session = observed;
    const commit = async () => {
      const known = await session;
      if (!known) {
        if (session === observed) observed = undefined;
        throw new Error('Could not read the save revision');
      }
      // IndexedDB can abort after put() returns. The slot and our in-memory
      // revision must still describe the same committed save on a retry.
      let change: {before:string|null; after:string|null; revision:number} | undefined;
      try {
        const result = await transaction(key, 'readwrite', (value, gate) => {
          if (session !== observed || known.value !== value) throw new CheckpointChanged();
          const before = localStorage.getItem(key);
          const result = apply();
          const after = localStorage.getItem(key);
          if (after !== before) {
            change = {before, after, revision:after === null ? 0 : value + 1};
            if (after === null) gate.delete(key);
            else gate.put(change.revision, key);
          }
          return result;
        });
        if (change) known.value = change.revision;
        return result;
      } catch (error) {
        // A different writer's checkpoint must never be rolled back.
        if (change && localStorage.getItem(key) === change.after) {
          if (change.before === null) localStorage.removeItem(key);
          else localStorage.setItem(key, change.before);
        }
        throw error;
      }
    };
    return navigator.locks ? navigator.locks.request(key, commit) : commit();
  }
  return {observe, write};
}
