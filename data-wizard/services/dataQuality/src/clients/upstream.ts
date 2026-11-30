/**
 * Shared JSON GET and POST helpers for calls to the other Data Wizard
 * services, with a timeout. Network failures become an HttpError chosen by the caller.
 */
import type { HttpError } from "../http.ts";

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
export function getJson(
  fetchFn: FetchFn,
  url: string,
  timeoutMs: number,
  unavailable: () => HttpError,
): Promise<UpstreamReply> {
  return requestJson(fetchFn, url, {}, timeoutMs, unavailable);
}

/**
 * POSTs a JSON body to a URL and parses the JSON reply.
 * @param fetchFn - `fetch` to use.
 * @param url - Full URL, already encoded.
 * @param body - Request body (sent as JSON).
 * @param timeoutMs - Time limit for the call.
 * @param unavailable - Builds the error thrown when there is no response in time.
 */
export function postJson(
  fetchFn: FetchFn,
  url: string,
  body: unknown,
  timeoutMs: number,
  unavailable: () => HttpError,
): Promise<UpstreamReply> {
  const init: RequestInit = { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
  return requestJson(fetchFn, url, init, timeoutMs, unavailable);
}

/**
 * Sends a request and parses the JSON body.
 * @param fetchFn - `fetch` to use.
 * @param url - Full URL, already encoded.
 * @param init - Method, headers, and body (the timeout signal is added).
 * @param timeoutMs - Time limit for the call.
 * @param unavailable - Builds the error thrown when there is no response in time.
 */
async function requestJson(
  fetchFn: FetchFn,
  url: string,
  init: RequestInit,
  timeoutMs: number,
  unavailable: () => HttpError,
): Promise<UpstreamReply> {
  let response: Response;
  try {
    response = await fetchFn(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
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
