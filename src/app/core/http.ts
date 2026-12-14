import { HttpContextToken, HttpInterceptorFn, provideHttpClient, withInterceptors } from '@angular/common/http';
import { EnvironmentProviders } from '@angular/core';
import { catchError, throwError, timeout } from 'rxjs';
import { toApiError } from './api-error';

export const REQUEST_TIMEOUT_MS = 10_000;

export const IDEMPOTENCY_KEY = new HttpContextToken<string | null>(() => null);

export const idempotencyInterceptor: HttpInterceptorFn = (request, next) => {
  const key = request.context.get(IDEMPOTENCY_KEY);
  return next(key ? request.clone({ setHeaders: { 'Idempotency-Key': key } }) : request);
};

export const problemInterceptor: HttpInterceptorFn = (request, next) =>
  next(request).pipe(
    timeout(REQUEST_TIMEOUT_MS),
    catchError((error: unknown) => throwError(() => toApiError(error))),
  );

export const httpProviders: EnvironmentProviders[] = [
  provideHttpClient(withInterceptors([idempotencyInterceptor, problemInterceptor])),
];
