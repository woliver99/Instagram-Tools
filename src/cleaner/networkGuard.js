let isPatched = false;
let rateLimitHandler = null;

export function initNetworkGuard(onRateLimit) {
  rateLimitHandler = typeof onRateLimit === "function" ? onRateLimit : null;
  if (isPatched) return;

  const originalFetch = window.fetch;
  isPatched = true;

  window.fetch = async (...args) => {
    const response = await originalFetch(...args);
    if (response.status === 429 && rateLimitHandler) {
      rateLimitHandler(response);
    }
    return response;
  };
}
