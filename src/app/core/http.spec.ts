import { HttpClient, HttpContext } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { problem } from '../testing/helpers';
import { ApiError } from './api-error';
import { IDEMPOTENCY_KEY, REQUEST_TIMEOUT_MS, httpProviders } from './http';

describe('http interceptors', () => {
  let http: HttpClient;
  let controller: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...httpProviders, provideHttpClientTesting()] });
    http = TestBed.inject(HttpClient);
    controller = TestBed.inject(HttpTestingController);
  });

  function failure(call: () => void): { current: unknown } {
    const captured: { current: unknown } = { current: null };
    http.get('/api/probe').subscribe({ error: (error: unknown) => (captured.current = error) });
    call();
    return captured;
  }

  it('adds the Idempotency-Key header from the request context', () => {
    http.post('/api/reservations', {}, { context: new HttpContext().set(IDEMPOTENCY_KEY, 'key-12345678') }).subscribe();

    const request = controller.expectOne('/api/reservations');

    expect(request.request.headers.get('Idempotency-Key')).toBe('key-12345678');
    request.flush({});
  });

  it('adds no Idempotency-Key header when the context has none', () => {
    http.get('/api/resources').subscribe();

    const request = controller.expectOne('/api/resources');

    expect(request.request.headers.has('Idempotency-Key')).toBe(false);
    request.flush([]);
  });

  it('passes a successful body through unchanged', () => {
    let body: unknown;
    http.get('/api/resources').subscribe((value) => (body = value));

    controller.expectOne('/api/resources').flush([{ id: 'court-1' }]);

    expect(body).toEqual([{ id: 'court-1' }]);
  });

  it('maps a 409 slot_taken problem to a non-retryable ApiError', () => {
    const captured = failure(() =>
      controller.expectOne('/api/probe').flush(problem(409, 'slot_taken'), { status: 409, statusText: 'Conflict' }),
    );

    expect(captured.current).toBeInstanceOf(ApiError);
    expect(captured.current).toMatchObject({ status: 409, code: 'slot_taken', retryable: false });
  });

  it('maps a 412 version_mismatch problem', () => {
    const captured = failure(() =>
      controller
        .expectOne('/api/probe')
        .flush(problem(412, 'version_mismatch'), { status: 412, statusText: 'Precondition Failed' }),
    );

    expect(captured.current).toMatchObject({ status: 412, code: 'version_mismatch', retryable: false });
  });

  it('maps a 422 validation problem and keeps its detail', () => {
    const captured = failure(() =>
      controller
        .expectOne('/api/probe')
        .flush(problem(422, 'validation', 'body.customer_ref: too short'), { status: 422, statusText: 'Unprocessable' }),
    );

    expect(captured.current).toMatchObject({ status: 422, code: 'validation', detail: 'body.customer_ref: too short' });
  });

  it('maps a 404 not_found problem as non-retryable', () => {
    const captured = failure(() =>
      controller.expectOne('/api/probe').flush(problem(404, 'not_found'), { status: 404, statusText: 'Not Found' }),
    );

    expect(captured.current).toMatchObject({ status: 404, code: 'not_found', retryable: false });
  });

  it('treats a 500 without a problem body as retryable with no code', () => {
    const captured = failure(() =>
      controller.expectOne('/api/probe').flush('boom', { status: 500, statusText: 'Server Error' }),
    );

    expect(captured.current).toMatchObject({ status: 500, code: null, retryable: true });
  });

  it('treats a 502 from a proxy as retryable', () => {
    const captured = failure(() =>
      controller.expectOne('/api/probe').flush('<html></html>', { status: 502, statusText: 'Bad Gateway' }),
    );

    expect(captured.current).toMatchObject({ status: 502, retryable: true });
  });

  it('treats a network failure as retryable', () => {
    const captured = failure(() => controller.expectOne('/api/probe').error(new ProgressEvent('error')));

    expect(captured.current).toMatchObject({ status: 0, retryable: true });
  });

  it('turns a timeout into a retryable ApiError', () => {
    vi.useFakeTimers();
    try {
      const captured = failure(() => vi.advanceTimersByTime(REQUEST_TIMEOUT_MS + 1));

      expect(captured.current).toMatchObject({ code: 'timeout', retryable: true });
      expect(controller.expectOne('/api/probe').cancelled).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
