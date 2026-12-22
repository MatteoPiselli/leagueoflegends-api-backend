/** Esport sources are unofficial: a slow answer counts as a failure. */
export const ESPORT_TIMEOUT_MS = 8_000;

export class EsportSourceError extends Error {
  constructor(source: string, reason: string) {
    super(`${source}: ${reason}`);
    this.name = "EsportSourceError";
  }
}

/**
 * GET returning JSON, every failure as EsportSourceError. Separate from the
 * Riot client on purpose: Riot needs status-level handling (404, 429 with
 * Retry-After, rate-limit queue) that esport sources do not.
 */
export async function fetchJson<T>(
  source: string,
  url: string,
  headers: Record<string, string>,
  timeoutMs = ESPORT_TIMEOUT_MS,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { headers: { Accept: "application/json", ...headers }, signal: AbortSignal.timeout(timeoutMs) });
  } catch {
    throw new EsportSourceError(source, "no answer");
  }
  if (!response.ok) throw new EsportSourceError(source, `HTTP ${response.status}`);
  try {
    return (await response.json()) as T;
  } catch {
    throw new EsportSourceError(source, "invalid JSON");
  }
}
