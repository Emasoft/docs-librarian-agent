var ErrorType = /* @__PURE__ */ ((ErrorType2) => {
  ErrorType2["NETWORK_ERROR"] = "NETWORK_ERROR";
  ErrorType2["PARSE_ERROR"] = "PARSE_ERROR";
  ErrorType2["NOT_FOUND"] = "NOT_FOUND";
  ErrorType2["INVALID_INPUT"] = "INVALID_INPUT";
  ErrorType2["TIMEOUT"] = "TIMEOUT";
  ErrorType2["RATE_LIMITED"] = "RATE_LIMITED";
  ErrorType2["API_ERROR"] = "API_ERROR";
  ErrorType2["CACHE_ERROR"] = "CACHE_ERROR";
  ErrorType2["VALIDATION_ERROR"] = "VALIDATION_ERROR";
  ErrorType2["SERVICE_UNAVAILABLE"] = "SERVICE_UNAVAILABLE";
  ErrorType2["UNKNOWN"] = "UNKNOWN";
  return ErrorType2;
})(ErrorType || {});
class AppError extends Error {
  type;
  originalError;
  // mutable: createToolErrorResponse appends tool-specific suggestions
  suggestions;
  constructor(init) {
    super(init.message, init.originalError ? { cause: init.originalError } : void 0);
    this.name = "AppError";
    this.type = init.type;
    this.originalError = init.originalError;
    this.suggestions = init.suggestions;
  }
}
export {
  AppError,
  ErrorType
};
