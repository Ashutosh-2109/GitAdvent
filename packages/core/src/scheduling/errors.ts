/** Error categories for Issue Maintainer scheduling & GitHub operations. */
export type SchedulingErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "VALIDATION_ERROR"
  | "DUPLICATE_SCHEDULE"
  | "ISSUE_CLOSED"
  | "RATE_LIMITED"
  | "CONFLICT"
  | "UPSTREAM_ERROR"
  | "INTERNAL_ERROR";

export class SchedulingError extends Error {
  readonly code: SchedulingErrorCode;
  readonly details?: unknown;

  constructor(code: SchedulingErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = "SchedulingError";
    this.code = code;
    this.details = details;
  }
}

export function asSchedulingError(err: unknown): SchedulingError {
  if (err instanceof SchedulingError) return err;
  const msg = err instanceof Error ? err.message : String(err);
  return new SchedulingError("INTERNAL_ERROR", msg);
}
