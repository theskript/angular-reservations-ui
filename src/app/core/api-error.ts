import { HttpErrorResponse } from '@angular/common/http';
import { TimeoutError } from 'rxjs';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | null,
    readonly detail: string,
    readonly retryable: boolean,
  ) {
    super(detail);
    this.name = 'ApiError';
  }
}

function problemFrom(body: unknown): { code: string; detail: string } | null {
  if (typeof body !== 'object' || body === null) {
    return null;
  }
  const { code, detail } = body as { code?: unknown; detail?: unknown };
  return typeof code === 'string' && typeof detail === 'string' ? { code, detail } : null;
}

export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) {
    return error;
  }
  if (error instanceof TimeoutError) {
    return new ApiError(0, 'timeout', 'The request timed out.', true);
  }
  if (error instanceof HttpErrorResponse) {
    const problem = problemFrom(error.error);
    const retryable = error.status === 0 || error.status >= 500;
    const fallback = retryable ? 'The service did not respond.' : 'The request failed.';
    return new ApiError(error.status, problem?.code ?? null, problem?.detail ?? fallback, retryable);
  }
  return new ApiError(0, null, 'Unexpected error.', false);
}
