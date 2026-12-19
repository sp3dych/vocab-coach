import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { throttleLatest } from './throttle';

describe('throttleLatest', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('sends the first value immediately', () => {
    const fn = vi.fn();
    throttleLatest(fn, 50).push('a');
    expect(fn).toHaveBeenCalledExactlyOnceWith('a');
  });

  it('skips values inside the window and sends the next one after it', () => {
    const fn = vi.fn();
    const t = throttleLatest(fn, 50);

    t.push('a');
    vi.advanceTimersByTime(10);
    t.push('b');
    vi.advanceTimersByTime(20);
    t.push('c');
    vi.advanceTimersByTime(25); // 55ms since 'a'
    t.push('d');

    expect(fn.mock.calls).toEqual([['a'], ['d']]);
  });

  it('flush sends only the newest skipped value', () => {
    const fn = vi.fn();
    const t = throttleLatest(fn, 50);

    t.push('a');
    t.push('b');
    t.push('c');
    t.flush();

    expect(fn.mock.calls).toEqual([['a'], ['c']]);
  });

  it('flush does nothing when nothing is pending', () => {
    const fn = vi.fn();
    const t = throttleLatest(fn, 50);

    t.flush();
    t.push('a');
    t.flush();

    expect(fn.mock.calls).toEqual([['a']]);
  });

  it('flush clears the pending value, so a second flush is a no-op', () => {
    const fn = vi.fn();
    const t = throttleLatest(fn, 50);

    t.push('a');
    t.push('b');
    t.flush();
    t.flush();

    expect(fn.mock.calls).toEqual([['a'], ['b']]);
  });

  it('with ms = 0 every value goes through', () => {
    const fn = vi.fn();
    const t = throttleLatest(fn, 0);

    t.push('a');
    t.push('b');
    t.push('c');

    expect(fn.mock.calls).toEqual([['a'], ['b'], ['c']]);
  });

  it('does not start the window when fn returns false', () => {
    const fn = vi.fn((value: string) => value !== '{');
    const t = throttleLatest(fn, 50);

    t.push('{'); // e.g. not parseable yet
    vi.advanceTimersByTime(5);
    t.push('{"a"');

    expect(fn.mock.calls).toEqual([['{'], ['{"a"']]);
  });

  it('keeps an undefined value as pending', () => {
    const fn = vi.fn();
    const t = throttleLatest<string | undefined>(fn, 50);

    t.push('a');
    t.push(undefined);
    t.flush();

    expect(fn.mock.calls).toEqual([['a'], [undefined]]);
  });
});
