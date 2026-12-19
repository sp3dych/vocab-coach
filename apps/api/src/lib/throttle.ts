/**
 * Calls `fn` with the latest value at most once every `ms` milliseconds.
 * - The first call goes through immediately.
 * - Calls inside the window are skipped, but the newest one is kept.
 * - `flush()` delivers that kept value (call it when the source ends).
 * - If `fn` returns `false` ("nothing was sent"), the window does not start,
 *   so the next value can go through right away.
 */
export function throttleLatest<T>(fn: (value: T) => boolean | void, ms: number) {
  let lastAt = -Infinity;
  let pending: { value: T } | undefined;

  function run(value: T, now: number) {
    pending = undefined;
    if (fn(value) !== false) lastAt = now;
  }

  return {
    push(value: T) {
      const now = Date.now();
      if (now - lastAt < ms) {
        pending = { value };
        return;
      }
      run(value, now);
    },
    flush() {
      if (pending) run(pending.value, Date.now());
    },
  };
}
