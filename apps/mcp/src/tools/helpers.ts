/**
 * Shared MCP response and error-normalization helpers used by all tool modules.
 * Converts thrown core `SchedulingError` / unknown errors into structured MCP
 * tool results (`isError: true`) without crashing the transport.
 */
import { scheduling } from "@gitadvent/core";

/** Formats a successful tool payload as both pretty JSON text and `structuredContent`. */
export function okResult<T extends Record<string, unknown>>(payload: T) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload,
  };
}

/** Normalizes any thrown value into a structured MCP `isError` response. */
export function errorResult(err: unknown) {
  const se = scheduling.asSchedulingError(err);
  const payload = {
    success: false,
    error: {
      code: se.code,
      message: se.message,
      ...(se.details !== undefined ? { details: se.details } : {}),
    },
  };
  return {
    isError: true,
    content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }],
  };
}

/** Executes a tool callback and maps its return value or error into an MCP result. */
export async function runTool<T extends Record<string, unknown>>(fn: () => Promise<T> | T) {
  try {
    return okResult(await fn());
  } catch (err) {
    return errorResult(err);
  }
}
