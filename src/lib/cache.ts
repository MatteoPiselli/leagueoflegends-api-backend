/** True while a document saved at `updatedAt` is younger than `ttlMs`. */
export function isFresh(updatedAt: Date, ttlMs: number, now = Date.now()): boolean {
  return now - updatedAt.getTime() < ttlMs;
}
