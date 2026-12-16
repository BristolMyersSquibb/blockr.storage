// A stand-in for the Web Locks API of an origin, whose pages share it, as
// the pages of one origin share the browser's locks. It grants each lock in
// the order of the requests for its name, and reports every lock that a page
// holds or waits for as held, which is all that the plugin reads.
// A request with `ifAvailable` does not get a lock while a page holds or waits
// for a lock of the same name, as the browser does not grant one while a page
// holds a lock of that name.

/** The stand-in, with the names of the locks that it holds. */
export interface StandInLocks extends LockManager {
  /** The names of the locks that pages hold now. */
  readonly names: () => string[];
}

/** Makes a stand-in for the Web Locks API that holds no lock. */
export function standInLocks(): StandInLocks {
  const held = new Map<string, Promise<void>>();
  const request = (name: string, ...rest: unknown[]): Promise<unknown> => {
    const callback = rest.at(-1) as (lock: Lock | null) => unknown;
    const options = rest.length > 1 ? (rest[0] as LockOptions) : {};
    if (options.ifAvailable === true && held.has(name)) return Promise.resolve().then(() => callback(null));
    const granted = (held.get(name) ?? Promise.resolve()).then(() => callback({ name, mode: "exclusive" }));
    const released = granted.then(
      () => undefined,
      () => undefined,
    );
    held.set(name, released);
    void released.then(() => {
      if (held.get(name) === released) held.delete(name);
    });
    return granted;
  };
  return {
    request,
    query: () => Promise.resolve({ held: [...held.keys()].map((name) => ({ name, mode: "exclusive", clientId: "stand-in" })), pending: [] }),
    names: () => [...held.keys()],
  };
}
