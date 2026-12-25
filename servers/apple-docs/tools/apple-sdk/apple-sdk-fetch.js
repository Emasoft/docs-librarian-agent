import { AppError, ErrorType } from "../../types/error.js";
import { readBoundedText } from "../../utils/bounded-body.js";
import { REQUEST_CONFIG } from "../../utils/constants.js";
const APPLE_SDK_DATA_BASE = "https://developer.apple.com/tutorials/data/documentation/";
const MAX_BYTES = 4 * 1024 * 1024;
function validateAppleSdkUrl(rawUrl) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new AppError({ type: ErrorType.INVALID_INPUT, message: `Not a valid URL: ${rawUrl}` });
  }
  const ok = url.toString() === `https://developer.apple.com${url.pathname}` && url.pathname.startsWith("/tutorials/data/documentation/") && url.pathname.endsWith(".json") && !url.pathname.includes("..");
  if (!ok) {
    throw new AppError({
      type: ErrorType.INVALID_INPUT,
      message: `Refusing to fetch ${rawUrl}: only ${APPLE_SDK_DATA_BASE}<path>.json is allowed.`
    });
  }
  return url.toString();
}
async function fetchAppleSdkJson(rawUrl, options = {}) {
  const url = validateAppleSdkUrl(rawUrl);
  options.signal?.throwIfAborted();
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const timeout = AbortSignal.timeout(options.timeoutMs ?? REQUEST_CONFIG.TIMEOUT);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  const failTimeout = () => new AppError({ type: ErrorType.TIMEOUT, message: `Apple release notes request for ${url} timed out.`, suggestions: ["Retry the request."] });
  let response;
  try {
    response = await fetchImpl(url, {
      // WHY no-cache: Apple's CDN serves max-age=300; the notes are edited in place during betas and the user wants current text.
      headers: { "Cache-Control": "no-cache" },
      // WHY manual: a redirect would leave the allowlisted path unchecked; it is reported as a named error below.
      redirect: "manual",
      signal
    });
  } catch (error) {
    if (timeout.aborted) {
      throw failTimeout();
    }
    throw new AppError({
      type: ErrorType.NETWORK_ERROR,
      message: `Apple release notes fetch failed for ${url}: ${error instanceof Error ? error.message : String(error)}`,
      suggestions: ["Retry the request; no cached or stale fallback is used."]
    });
  }
  if (response.status >= 300 && response.status < 400) {
    throw new AppError({
      type: ErrorType.NETWORK_ERROR,
      message: `Apple redirected ${url} to ${response.headers.get("Location") ?? "(no Location header)"}; not followed.`
    });
  }
  if (response.status !== 200) {
    throw new AppError({
      type: response.status === 404 ? ErrorType.NOT_FOUND : ErrorType.NETWORK_ERROR,
      message: `Apple release notes request for ${url} answered HTTP ${response.status}, expected 200.`,
      suggestions: ["Retry the request; no cached or stale fallback is used."]
    });
  }
  const declared = Number(response.headers.get("Content-Length"));
  if (Number.isFinite(declared) && declared > MAX_BYTES) {
    throw new AppError({ type: ErrorType.NETWORK_ERROR, message: `Apple release notes response for ${url} declares ${declared} bytes, over the ${MAX_BYTES} byte limit.` });
  }
  let text;
  try {
    if (response.body === null) {
      throw new AppError({ type: ErrorType.NETWORK_ERROR, message: `Apple release notes response for ${url} has no body.` });
    }
    text = await readBoundedText(response.body, MAX_BYTES, `Apple release notes response for ${url} exceeds the ${MAX_BYTES} byte limit.`);
  } catch (error) {
    if (timeout.aborted) {
      throw failTimeout();
    }
    throw error;
  }
  if (Buffer.byteLength(text, "utf8") > MAX_BYTES) {
    throw new AppError({ type: ErrorType.NETWORK_ERROR, message: `Apple release notes response for ${url} exceeds the ${MAX_BYTES} byte limit.` });
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new AppError({
      type: ErrorType.PARSE_ERROR,
      message: `Apple release notes response for ${url} is not valid JSON.`,
      originalError: error instanceof Error ? error : void 0
    });
  }
}
export {
  APPLE_SDK_DATA_BASE,
  fetchAppleSdkJson,
  validateAppleSdkUrl
};
