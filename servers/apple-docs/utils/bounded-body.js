import { AppError, ErrorType } from "../types/error.js";
async function readBoundedText(body, maxBytes, tooLargeMessage) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const parts = [];
  let total = 0;
  let completed = false;
  try {
    for (; ; ) {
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
    return parts.join("");
  } finally {
    if (!completed) {
      try {
        await reader.cancel();
      } catch {
      }
    }
    reader.releaseLock();
  }
}
export {
  readBoundedText
};
