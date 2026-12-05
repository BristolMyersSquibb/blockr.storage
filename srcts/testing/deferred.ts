// A promise that the test settles itself, as a backend's reply or R's that the
// test holds back until a step of the plugin has run.

/** A promise, with what resolves it and what rejects it. */
export interface Deferred<T> {
  /** The promise. */
  readonly promise: Promise<T>;
  /** Resolves the promise with the value given. */
  readonly resolve: (value: T) => void;
  /** Rejects the promise with the error given. */
  readonly reject: (error: Error) => void;
}

/** A promise that settles once the test resolves or rejects it. */
export function deferred<T>(): Deferred<T> {
  let resolve: (value: T) => void = () => undefined;
  let reject: (error: Error) => void = () => undefined;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}
