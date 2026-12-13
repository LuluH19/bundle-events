export interface ProviderStep<T> {
  name: string;
  run: () => Promise<T>;
}

export interface FallbackResult<T> {
  source: string | null;
  value: T;
}

export type FallbackErrorHandler = (name: string, error: unknown) => void;

const SECRET_PARAM = /([?&](?:api[_-]?key|apikey|access_token|token|key|secret|password|auth)=)[^&\s"'`]+/gi;
const AUTH_HEADER = /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi;
const MAX_ERROR_LEN = 200;

function extractErrorMessage(err: unknown, depth = 0): string {
  if (err == null) return "unknown error";
  if (typeof err === "string") return err;
  if (typeof err === "object") {
    const { name, message, cause } = err as { name?: unknown; message?: unknown; cause?: unknown };
    const msg = typeof message === "string" && message.trim() ? message.trim() : "";
    const label =
      typeof name === "string" && name && name !== "Error" && !msg.startsWith(name)
        ? msg
          ? `${name}: ${msg}`
          : name
        : msg || (typeof name === "string" && name ? name : "unknown error");
    if (cause !== undefined && cause !== err && depth < 2) {
      const causeText = extractErrorMessage(cause, depth + 1);
      if (causeText && causeText !== "unknown error" && !label.includes(causeText)) {
        return `${label} (${causeText})`;
      }
    }
    return label;
  }
  return String(err);
}

/** Formats an error into a concise single-line string with query secrets and auth tokens redacted. */
export function sanitizeErrorMessage(err: unknown): string {
  const cleaned = extractErrorMessage(err)
    .replace(SECRET_PARAM, "$1[REDACTED]")
    .replace(AUTH_HEADER, "$1 [REDACTED]")
    .replace(/[\r\n]+/g, " ")
    .trim();
  if (!cleaned) return "unknown error";
  return cleaned.length > MAX_ERROR_LEN ? `${cleaned.slice(0, MAX_ERROR_LEN)}…` : cleaned;
}

const logProviderFailure: FallbackErrorHandler = (name, error) => {
  console.warn(`[fallback] provider "${name}" failed: ${sanitizeErrorMessage(error)}`);
};

function notifyError(onError: FallbackErrorHandler, name: string, error: unknown) {
  try {
    onError(name, error);
  } catch {
    // Logging must never break a fallback chain.
  }
}

function runStep<T>(step: ProviderStep<T>): Promise<T> {
  try {
    return step.run();
  } catch (err) {
    return Promise.reject(err);
  }
}

export async function firstNonEmpty<T>(
  steps: ProviderStep<T[]>[],
  onError: FallbackErrorHandler = logProviderFailure
): Promise<FallbackResult<T[]>> {
  for (const step of steps) {
    try {
      const value = await step.run();
      if (value.length > 0) return { source: step.name, value };
    } catch (err) {
      notifyError(onError, step.name, err);
      continue;
    }
  }
  return { source: null, value: [] };
}

export async function firstSuccess<T>(
  steps: ProviderStep<T>[],
  onError: FallbackErrorHandler = logProviderFailure
): Promise<FallbackResult<T>> {
  let lastError: unknown = new Error("No provider available");
  for (const step of steps) {
    try {
      return { source: step.name, value: await step.run() };
    } catch (err) {
      notifyError(onError, step.name, err);
      lastError = err;
    }
  }
  throw lastError;
}

export async function firstNonEmptyParallel<T>(
  steps: ProviderStep<T[]>[],
  onError: FallbackErrorHandler = logProviderFailure
): Promise<FallbackResult<T[]>> {
  const running = steps.map((step) =>
    runStep(step).catch((err) => {
      notifyError(onError, step.name, err);
      return [] as T[];
    })
  );
  for (let i = 0; i < steps.length; i++) {
    const value = await running[i];
    if (value.length > 0) return { source: steps[i].name, value };
  }
  return { source: null, value: [] };
}

export function withBudget<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      }
    );
  });
}
