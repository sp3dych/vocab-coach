/** One Server-Sent Event: the `event:` name (default "message") and its joined `data:` lines. */
export type SseEvent = { event: string; data: string };

/**
 * Incremental parser for a text/event-stream body.
 *
 * Network chunks can split an event (or even a line) anywhere, so `push` buffers
 * text and only emits events once their terminating blank line has arrived.
 * Call `flush` when the stream ends to emit a final event with no trailing blank line.
 */
export function createSseParser(onEvent: (e: SseEvent) => void) {
  let buffer = '';

  function dispatch(block: string) {
    let event = 'message';
    const data: string[] = [];
    for (const line of block.split('\n')) {
      if (line === '' || line.startsWith(':')) continue; // blank or comment
      const colon = line.indexOf(':');
      const field = colon === -1 ? line : line.slice(0, colon);
      let value = colon === -1 ? '' : line.slice(colon + 1);
      if (value.startsWith(' ')) value = value.slice(1);
      if (field === 'event') event = value;
      else if (field === 'data') data.push(value);
    }
    if (data.length > 0) onEvent({ event, data: data.join('\n') });
  }

  return {
    push(chunk: string) {
      buffer += chunk.replace(/\r\n?/g, '\n');
      let end: number;
      while ((end = buffer.indexOf('\n\n')) !== -1) {
        dispatch(buffer.slice(0, end));
        buffer = buffer.slice(end + 2);
      }
    },
    flush() {
      if (buffer.trim()) dispatch(buffer);
      buffer = '';
    },
  };
}
