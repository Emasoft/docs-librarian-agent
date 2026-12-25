import { expect } from '@jest/globals';

/**
 * Asserts the MCP content of an Apple Design example or download: one text block
 * containing `textFragment`, then one PNG image block carrying `imageBytes`.
 */
export function expectTextAndPngImage(
  content: unknown,
  textFragment: string,
  imageBytes: Buffer,
): void {
  expect(content).toEqual([
    expect.objectContaining({
      type: 'text',
      text: expect.stringContaining(textFragment),
    }),
    expect.objectContaining({
      type: 'image',
      data: imageBytes.toString('base64'),
      mimeType: 'image/png',
    }),
  ]);
}
