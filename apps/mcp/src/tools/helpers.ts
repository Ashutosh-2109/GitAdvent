import { scheduling } from "@gitadvent/core";

export function okResult<T extends Record<string, unknown>>(payload: T) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload,
  };
}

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

export async function runTool<T extends Record<string, unknown>>(fn: () => Promise<T> | T) {
  try {
    return okResult(await fn());
  } catch (err) {
    return errorResult(err);
  }
}
