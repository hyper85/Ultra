/* A time limit for the app's own server calls. A phone that loses its connection mid-request (a tunnel, a lift)
   can leave a fetch open for minutes, and the screen said "Tænker…" or "Henter…" until the app was closed.
   The server functions stop at 60 s, so 75 s is always enough for an answer; a test can shorten it. */
export const NET_TIMEOUT = () => (typeof globalThis !== "undefined" && +globalThis.__ULTRA_NET_TIMEOUT > 0 ? +globalThis.__ULTRA_NET_TIMEOUT : 75_000);
export const timeoutSignal = (ms = NET_TIMEOUT()) => (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(ms) : undefined);
