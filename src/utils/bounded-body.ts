import type { ReadableStream } from 'node:stream/web';
import { AppError, ErrorType } from '../types/error.js';

/**
 * Read a streamed body with a running raw-byte count and stop at maxBytes.
 * WHY: response.text() buffers the whole body before any size check, so a
 * response without Content-Length could be read unbounded into memory. The
 * limit is counted in raw bytes on the wire (stricter than the old re-encoded
 * count by 3 bytes for a BOM and up to 2 per invalid byte). One TextDecoder with
 * Response.text() defaults (utf-8, non-fatal, leading BOM stripped) decodes in streaming
 * mode so multi-byte characters split across chunks decode exactly.
 * `tooLargeMessage` is the caller's NETWORK_ERROR message for an oversized body, so each
 * caller keeps its own wording.
 */
export async function readBoundedText(body: ReadableStream<Uint8Array>, maxBytes: number, tooLargeMessage: string): Promise<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const parts: string[] = [];
  let total = 0;
  let completed = false;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        completed = true;
        break;
      }
      total += value.byteLength;
      if (total > maxBytes) {
        throw new AppError({ type: ErrorType.NETWORK_ERROR, message: tooLargeMessage });
      }
      parts.push(decoder.decode(value, { stream: true }));
    }
    parts.push(decoder.decode());
    return parts.join('');
  } finally {
    if (!completed) {
      // WHY: cancel on the size error or any read error to stop the download;
      // a cancel failure must never replace the error being thrown.
      try {
        await reader.cancel();
      } catch {
        // intentionally swallowed: see WHY above
      }
    }
    reader.releaseLock();
  }
}
