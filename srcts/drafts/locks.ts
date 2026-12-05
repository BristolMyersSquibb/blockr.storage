// The Web Lock that each page holds on the draft of the board that it has
// open, so that other pages tell a draft that a page still writes from one
// that waits to be restored, as Drafts in the browser has it
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.4#the-drafts-button-and-its-dialog).
// The browser releases a page's locks once the page ends, a crash included.
// The apps on one origin share one space of lock names, so each lock's name
// is the prefix and the draft's id.
// The Web Locks API exists only in a secure context, so `locks` is undefined
// on a page served over plain HTTP to a host other than localhost.

const PREFIX = "blockr-storage-draft:";

/**
 * Holds the lock of the draft of the id until the function that it returns
 * runs, or holds nothing without the Web Locks API. Where the browser refuses
 * the lock, it calls `refused` with why.
 */
export function holdLock(locks: LockManager | undefined, id: string, refused: (error: unknown) => void): () => void {
  if (locks === undefined) return () => undefined;
  let release = (): void => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  locks.request(`${PREFIX}${id}`, () => held).catch(refused);
  return release;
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
