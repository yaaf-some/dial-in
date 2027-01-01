import { MAX_BODY_BYTES } from "@dial-in/shared";
import type { z } from "zod";

type ErrorStatus = 400 | 403 | 413 | 415 | 429 | 503;

/** An error whose message is safe to show to the caller. Anything else becomes a 500. */
export class ApiError extends Error {
  constructor(
    readonly status: ErrorStatus,
    readonly code: string,
    message: string,
    readonly headers: Record<string, string> = {},
  ) {
    super(message);
  }
}

/** Rejects posts from other sites and bodies a plain HTML form could send. */
export function requireSameOriginJson(request: Request) {
  const origin = request.headers.get("Origin");
  if (origin !== null && origin !== new URL(request.url).origin) {
    throw new ApiError(
      403,
      "cross_origin",
      "Requests from other origins are not allowed.",
    );
  }
  const type = request.headers.get("Content-Type")?.split(";")[0]?.trim().toLowerCase();
  if (type !== "application/json") {
    throw new ApiError(415, "unsupported_media_type", "Send application/json.");
  }
}

/** One IPv6 customer holds a whole /64, so a full address would be a limit per request. */
export function networkKey(ip: string): string {
  if (!ip.includes(":")) return ip;
  const [head = [], tail = []] = ip.split("::").map((s) => s.split(":").filter(Boolean));
  const zeros = new Array<string>(Math.max(0, 8 - head.length - tail.length)).fill("0");
  return `${[...head, ...zeros, ...tail].slice(0, 4).join(":")}::/64`;
}

/**
 * The session limit is the fair one. The network limit is looser and catches a client
 * that drops its cookie to get a fresh session every time.
 */
export async function limit(
  env: Env,
  request: Request,
  sessionId: string,
  delta: 1 | 5,
): Promise<void> {
  const ip = networkKey(request.headers.get("CF-Connecting-IP") ?? "local");
  const allowed =
    (await env.SESSION_LIMITER.limit({ key: `session:${sessionId}`, delta })).success &&
    (await env.NETWORK_LIMITER.limit({ key: `network:${ip}`, delta })).success;
  if (!allowed) {
    // The binding does not say when the window resets. 60 s is its full length.
    throw new ApiError(429, "rate_limited", "Too many requests. Try again in a minute.", {
      "Retry-After": "60",
    });
  }
}

/** Counts the bytes that arrive, because Content-Length can be absent. */
async function readCapped(request: Request): Promise<Uint8Array> {
  const bytes = new Uint8Array(MAX_BODY_BYTES);
  let size = 0;
  const reader = request.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    if (size + value.byteLength > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new ApiError(
        413,
        "body_too_large",
        `The body limit is ${MAX_BODY_BYTES} bytes.`,
      );
    }
    bytes.set(value, size);
    size += value.byteLength;
  }
  return bytes.subarray(0, size);
}

export async function readJson<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  const bytes = await readCapped(request);
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new ApiError(400, "invalid_json", "The body is not valid JSON.");
  }
  const parsed = schema.safeParse(json);
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  const where = issue?.path.join(".") || "body";
  throw new ApiError(400, "invalid_input", `${where}: ${issue?.message ?? "invalid"}`);
}
