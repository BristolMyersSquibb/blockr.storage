// The Web Lock that each page holds on the draft of the board that it has
// open, so that other pages tell a draft that a page still writes from one
// that waits to be restored, as Drafts in the browser has it
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.4#the-drafts-button-and-its-dialog).
// The page takes the lock before it first writes the draft.
// The browser releases a page's locks once the page ends, a crash included.
// The apps on one origin share one space of lock names, so each lock's name
// is the prefix and the draft's id.
// The Web Locks API exists only in a secure context, so `locks` is undefined
// on a page served over plain HTTP to a host other than localhost.

const PREFIX = "blockr-storage-draft:";

/**
 * Takes the lock of the draft of the id, unless another page holds it. Once
 * the page holds the lock, it resolves with the function that releases the
 * lock. It resolves with undefined if another page holds the lock. Without the
 * Web Locks API, it resolves at once with a function that does nothing. If the
 * browser refuses the lock, it calls `refused` with why, and resolves as
 * without the API.
 */
export function holdLock(locks: LockManager | undefined, id: string, refused: (error: unknown) => void): Promise<(() => void) | undefined> {
  const none = (): void => undefined;
  if (locks === undefined) return Promise.resolve(none);
  return new Promise((resolve) => {
    let release = none;
    const held = new Promise<void>((done) => {
      release = done;
    });
    locks
      .request(`${PREFIX}${id}`, { ifAvailable: true }, (lock) => {
        resolve(lock === null ? undefined : release);
        return lock === null ? undefined : held;
      })
      .catch((error: unknown) => {
        refused(error);
        resolve(none);
      });
  });
}

/**
 * The ids of the drafts whose lock a page holds, as the browser reports them,
 * or undefined without the Web Locks API.
 */
export async function lockedDrafts(locks: LockManager | undefined): Promise<ReadonlySet<string> | undefined> {
  if (locks === undefined) return undefined;
  const { held = [] } = await locks.query();
  return new Set(held.flatMap(({ name }) => (name?.startsWith(PREFIX) === true ? [name.slice(PREFIX.length)] : [])));
}
