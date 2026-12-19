import { describe, expect, it } from 'vitest';
import { createSseParser, type SseEvent } from './sse';

function collect() {
  const events: SseEvent[] = [];
  const parser = createSseParser((e) => events.push(e));
  return { events, parser };
}

describe('createSseParser', () => {
  it('parses named events', () => {
    const { events, parser } = collect();
    parser.push('event: partial\ndata: {"a":1}\n\nevent: done\ndata: {"b":2}\n\n');
    expect(events).toEqual([
      { event: 'partial', data: '{"a":1}' },
      { event: 'done', data: '{"b":2}' },
    ]);
  });

  it('defaults the event name to "message"', () => {
    const { events, parser } = collect();
    parser.push('data: hi\n\n');
    expect(events).toEqual([{ event: 'message', data: 'hi' }]);
  });

  it('reassembles events split across chunks, even mid-line', () => {
    const { events, parser } = collect();
    parser.push('event: par');
    parser.push('tial\ndata: {"mea');
    expect(events).toEqual([]);
    parser.push('ning":"x"}\n');
    expect(events).toEqual([]);
    parser.push('\n');
    expect(events).toEqual([{ event: 'partial', data: '{"meaning":"x"}' }]);
  });

  it('handles CRLF line endings', () => {
    const { events, parser } = collect();
    parser.push('event: done\r\ndata: 1\r\n\r\n');
    expect(events).toEqual([{ event: 'done', data: '1' }]);
  });

  it('joins multiple data lines with newlines', () => {
    const { events, parser } = collect();
    parser.push('data: line 1\ndata: line 2\n\n');
    expect(events).toEqual([{ event: 'message', data: 'line 1\nline 2' }]);
  });

  it('ignores comments and events without data', () => {
    const { events, parser } = collect();
    parser.push(': keep-alive\n\nevent: ping\n\n');
    expect(events).toEqual([]);
  });

  it('emits a trailing event on flush', () => {
    const { events, parser } = collect();
    parser.push('event: done\ndata: 1');
    expect(events).toEqual([]);
    parser.flush();
    expect(events).toEqual([{ event: 'done', data: '1' }]);
  });
});
