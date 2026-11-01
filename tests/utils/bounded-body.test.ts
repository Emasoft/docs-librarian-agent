import { readBoundedText } from '../../src/utils/bounded-body';
import { AppError, ErrorType } from '../../src/types/error';

/** Real ReadableStream over the given chunks; `onCancel` observes the reader's cancel (the stream's own cancel hook). */
function streamOf(chunks: Uint8Array[], onCancel?: () => void): ReadableStream<Uint8Array> {
  let i = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (i < chunks.length) {
        controller.enqueue(chunks[i++]);
      } else {
        controller.close();
      }
    },
    cancel() {
      onCancel?.();
    },
  });
}

const enc = new TextEncoder();
const TOO_LARGE = 'caller-specific: body too large';

describe('readBoundedText', () => {
  it('decodes a multi-byte character split across two chunks exactly', async () => {
    const bytes = enc.encode('a€b'); // the euro sign is 3 bytes
    const text = await readBoundedText(streamOf([bytes.slice(0, 2), bytes.slice(2)]), 1024, TOO_LARGE);
    expect(text).toBe('a€b');
  });

  it('strips a leading BOM', async () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...enc.encode('hello')]);
    expect(await readBoundedText(streamOf([bytes]), 1024, TOO_LARGE)).toBe('hello');
  });

  it('accepts a body of exactly maxBytes', async () => {
    const bytes = enc.encode('abcde');
    expect(await readBoundedText(streamOf([bytes.slice(0, 2), bytes.slice(2)]), 5, TOO_LARGE)).toBe('abcde');
  });

  it('fails a body of maxBytes + 1 with the caller message', async () => {
    const err = await readBoundedText(streamOf([enc.encode('abcdef')]), 5, TOO_LARGE).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).type).toBe(ErrorType.NETWORK_ERROR);
    expect((err as AppError).message).toBe(TOO_LARGE);
  });

  it('cancels the reader on overflow', async () => {
    const onCancel = jest.fn();
    // A trailing chunk keeps the stream open when the limit trips: a stream that already closed has nothing to cancel.
    const chunks = [enc.encode('abc'), enc.encode('def'), enc.encode('ghi')];
    await expect(readBoundedText(streamOf(chunks, onCancel), 5, TOO_LARGE)).rejects.toThrow(TOO_LARGE);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('does not cancel a body that was read to the end', async () => {
    const onCancel = jest.fn();
    await readBoundedText(streamOf([enc.encode('abc')], onCancel), 5, TOO_LARGE);
    expect(onCancel).not.toHaveBeenCalled();
  });
});