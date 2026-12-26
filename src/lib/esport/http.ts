/** Leaguepedia is an unofficial source: a slow answer counts as a failure. */
export const ESPORT_TIMEOUT_MS = 8_000;

export class EsportSourceError extends Error {
  constructor(reason: string) {
    super(`leaguepedia: ${reason}`);
    this.name = "EsportSourceError";
  }
}

/**
 * GET returning JSON, every failure as EsportSourceError. Separate from the
 * Riot client on purpose: Riot needs status-level handling (404, 429 with
 * Retry-After, rate-limit queue) that Leaguepedia does not.
 */
export async function fetchJson<T>(
  url: string,
  headers: Record<string, string>,
  timeoutMs = ESPORT_TIMEOUT_MS,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { headers: { Accept: "application/json", ...headers }, signal: AbortSignal.timeout(timeoutMs) });
  } catch {
    throw new EsportSourceError("no answer");
  }
  if (!response.ok) throw new EsportSourceError(`HTTP ${response.status}`);
  try {
    return (await response.json()) as T;
  } catch {
    throw new EsportSourceError("invalid JSON");
  }
}
