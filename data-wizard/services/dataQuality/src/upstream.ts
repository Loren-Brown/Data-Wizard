/**
 * Shared JSON GET helper for calls to the other Data Wizard services, with a
 * timeout. Network failures become an HttpError chosen by the caller.
 */
import type { HttpError } from "./http.ts";

/** A `fetch`-like function; tests inject a stub. */
export type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

/** Status and parsed JSON body (`null` when empty or not JSON). */
export interface UpstreamReply {
  status: number;
  body: unknown;
}

/**
 * GETs a URL and parses the JSON body.
 * @param fetchFn - `fetch` to use.
 * @param url - Full URL, already encoded.
 * @param timeoutMs - Time limit for the call.
 * @param unavailable - Builds the error thrown when there is no response in time.
 */
export async function getJson(
  fetchFn: FetchFn,
  url: string,
  timeoutMs: number,
  unavailable: () => HttpError,
): Promise<UpstreamReply> {
  let response: Response;
  try {
    response = await fetchFn(url, { signal: AbortSignal.timeout(timeoutMs) });
  } catch {
    throw unavailable();
  }
  const text = await response.text();
  let body: unknown;
  try {
    body = text === "" ? null : (JSON.parse(text) as unknown);
  } catch {
    body = null;
  }
  return { status: response.status, body };
}
