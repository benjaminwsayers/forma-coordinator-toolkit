export const ADMIN_READ_LIMIT_PER_MINUTE = 600;
export const ADMIN_READ_SAFE_LIMIT_PER_MINUTE = 540;
export const ADMIN_READ_WINDOW_MS = 60_000;
export const ADMIN_READ_CONCURRENCY = 5;

export interface RateLimiterOptions {
  maxRequests?: number;
  windowMs?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

export class SlidingWindowRateLimiter {
  private readonly timestamps: number[] = [];
  private readonly maxRequests: number;
  private readonly windowMs: number;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  private queue: Promise<void> = Promise.resolve();

  constructor(options: RateLimiterOptions = {}) {
    this.maxRequests = options.maxRequests ?? ADMIN_READ_SAFE_LIMIT_PER_MINUTE;
    this.windowMs = options.windowMs ?? ADMIN_READ_WINDOW_MS;
    this.now = options.now ?? Date.now;
    this.sleep = options.sleep ?? defaultSleep;
  }

  async acquire(): Promise<void> {
    const previous = this.queue;
    let release: () => void = () => undefined;
    this.queue = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      await this.waitForSlot();
    } finally {
      release();
    }
  }

  private async waitForSlot(): Promise<void> {
    while (true) {
      const now = this.now();
      this.dropExpired(now);
      if (this.timestamps.length < this.maxRequests) {
        this.timestamps.push(now);
        return;
      }
      const oldest = this.timestamps[0] ?? now;
      const waitMs = Math.max(1, this.windowMs - (now - oldest) + 1);
      await this.sleep(waitMs);
    }
  }

  private dropExpired(now: number): void {
    while (this.timestamps.length > 0 && now - (this.timestamps[0] ?? now) >= this.windowMs) {
      this.timestamps.shift();
    }
  }
}

export function createAdminReadLimiter(
  options: RateLimiterOptions = {},
): SlidingWindowRateLimiter {
  return new SlidingWindowRateLimiter({
    maxRequests: ADMIN_READ_SAFE_LIMIT_PER_MINUTE,
    windowMs: ADMIN_READ_WINDOW_MS,
    ...options,
  });
}

export async function mapPool<T, R>(
  items: T[],
  concurrency: number,
  mapper: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let nextIndex = 0;
  const workerCount = Math.max(1, Math.min(concurrency, items.length || 1));

  async function worker(): Promise<void> {
    while (nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      const item = items[index];
      if (item === undefined) {
        return;
      }
      results[index] = await mapper(item, index);
    }
  }

  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
