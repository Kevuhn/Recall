export interface Rate {
  /** Most that can be spent at once. */
  burst: number;
  /** How much comes back each second. */
  perSecond: number;
}

/** Allows bursts up to a limit, then a steady rate. */
export class TokenBucket {
  private tokens: number;
  private updatedAt: number;

  constructor(
    private readonly rate: Rate,
    private readonly now: () => number = Date.now,
  ) {
    this.tokens = rate.burst;
    this.updatedAt = now();
  }

  has(cost = 1): boolean {
    this.refill();
    return this.tokens >= cost;
  }

  take(cost = 1): boolean {
    if (!this.has(cost)) return false;
    this.tokens -= cost;
    return true;
  }

  get isFull(): boolean {
    this.refill();
    return this.tokens >= this.rate.burst;
  }

  private refill(): void {
    const now = this.now();
    const elapsed = Math.max(0, now - this.updatedAt) / 1000;
    this.tokens = Math.min(this.rate.burst, this.tokens + elapsed * this.rate.perSecond);
    this.updatedAt = now;
  }
}

/** One bucket per key (for example per IP). Call sweep() regularly to forget idle keys. */
export class KeyedLimiter {
  private buckets = new Map<string, TokenBucket>();

  constructor(
    private readonly rate: Rate,
    private readonly now: () => number = Date.now,
  ) {}

  has(key: string, cost = 1): boolean {
    return this.buckets.get(key)?.has(cost) ?? cost <= this.rate.burst;
  }

  take(key: string, cost = 1): boolean {
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = new TokenBucket(this.rate, this.now);
      this.buckets.set(key, bucket);
    }
    return bucket.take(cost);
  }

  /** Full buckets hold no information, so they can be dropped. */
  sweep(): void {
    for (const [key, bucket] of this.buckets) {
      if (bucket.isFull) this.buckets.delete(key);
    }
  }

  get size(): number {
    return this.buckets.size;
  }
}
