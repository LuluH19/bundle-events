export interface CombinedAbortSignal {
  signal: AbortSignal;
  cleanup: () => void;
}

/**
 * Combine an optional caller AbortSignal with a timeout, falling back to a manual
 * AbortController when `AbortSignal.any` or `AbortSignal.timeout` is unavailable
 * (e.g. Safari/iOS < 17.4). Always call `cleanup()` in a `finally` block.
 */
export function withTimeoutSignal(callerSignal: AbortSignal | undefined, timeoutMs: number): CombinedAbortSignal {
  const canUseTimeout = typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function";
  const canUseAny = typeof AbortSignal !== "undefined" && typeof AbortSignal.any === "function";

  if (!callerSignal && canUseTimeout) {
    return { signal: AbortSignal.timeout(timeoutMs), cleanup: () => {} };
  }

  if (callerSignal && canUseTimeout && canUseAny) {
    return {
      signal: AbortSignal.any([callerSignal, AbortSignal.timeout(timeoutMs)]),
      cleanup: () => {},
    };
  }

  const controller = new AbortController();
  const onCallerAbort = () => {
    controller.abort(callerSignal?.reason ?? new DOMException("The operation was aborted.", "AbortError"));
  };

  if (callerSignal?.aborted) {
    onCallerAbort();
    return { signal: controller.signal, cleanup: () => {} };
  }

  callerSignal?.addEventListener("abort", onCallerAbort, { once: true });
  const timer = setTimeout(() => {
    controller.abort(new DOMException("The operation was aborted due to timeout", "TimeoutError"));
  }, timeoutMs);

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      callerSignal?.removeEventListener("abort", onCallerAbort);
    },
  };
}
