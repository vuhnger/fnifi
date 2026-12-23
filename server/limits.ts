export class TokenBucket {
  private tokens: number
  private last: number
  private readonly capacity: number
  private readonly perSecond: number

  constructor(capacity: number, perSecond: number, now: number) {
    this.capacity = capacity
    this.perSecond = perSecond
    this.tokens = capacity
    this.last = now
  }

  take(now: number): boolean {
    this.tokens = Math.min(this.capacity, this.tokens + ((now - this.last) / 1000) * this.perSecond)
    this.last = now
    if (this.tokens < 1) return false
    this.tokens--
    return true
  }

  get full() {
    return this.tokens >= this.capacity
  }

  refill(now: number) {
    this.tokens = Math.min(this.capacity, this.tokens + ((now - this.last) / 1000) * this.perSecond)
    this.last = now
  }
}

export class KeyedLimiter {
  private readonly buckets = new Map<string, TokenBucket>()
  private readonly capacity: number
  private readonly perSecond: number

  constructor(capacity: number, perSecond: number) {
    this.capacity = capacity
    this.perSecond = perSecond
  }

  take(key: string, now: number) {
    let bucket = this.buckets.get(key)
    if (!bucket) {
      bucket = new TokenBucket(this.capacity, this.perSecond, now)
      this.buckets.set(key, bucket)
    }
    return bucket.take(now)
  }

  sweep(now: number) {
    for (const [key, bucket] of this.buckets) {
      bucket.refill(now)
      if (bucket.full) this.buckets.delete(key)
    }
  }

  get size() {
    return this.buckets.size
  }
}
