const transientCodes = new Set([
  'ECONNABORTED',
  'ECONNREFUSED',
  'ECONNRESET',
  'EPIPE',
  'ETIMEDOUT',
  'EAI_AGAIN',
]);

/**
 * Whether connecting failed for a reason that may go away by itself, e.g. a
 * server dropping connections before the handshake because too many are being
 * opened at once (OpenSSH `MaxStartups` and `PerSourcePenalties`)
 */
export function isTransientError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }
  const { code } = error as NodeJS.ErrnoException;
  return (
    (code !== undefined && transientCodes.has(code)) ||
    /before handshake|waiting for handshake|not allowed at this time/i.test(
      error.message,
    )
  );
}

export interface RetryOptions {
  /** Number of retries after the first attempt */
  retries: number;
  /** Delay before the first retry in milliseconds, doubled for each further one */
  delay: number;
}

/** Calls `fn` again after transient errors, waiting longer each time */
export async function withRetry<T>(
  fn: () => Promise<T>,
  { retries, delay }: RetryOptions,
): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      if (attempt >= retries || !isTransientError(error)) {
        throw error;
      }
      // Some randomness keeps simultaneous deployments from retrying in sync
      const wait = delay * 2 ** attempt * (0.75 + Math.random() / 2);
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
}
