import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideApiTesting, reservation } from '../testing/helpers';
import { HoldIntent } from './models';
import { ReservationApi } from './reservation-api';

const INTENT: HoldIntent = {
  key: 'key-0001-abcdef',
  resourceId: 'court-1',
  slotStart: '2030-06-15T09:00:00Z',
  customerRef: 'sam@example.com',
};

describe('ReservationApi', () => {
  let api: ReservationApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: provideApiTesting() });
    api = TestBed.inject(ReservationApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lists resources with GET /api/resources', () => {
    api.listResources().subscribe();

    const request = http.expectOne('/api/resources');

    expect(request.request.method).toBe('GET');
    request.flush([]);
  });

  it('reads availability with the date as a query parameter', () => {
    api.availability('court-1', '2030-06-15').subscribe();

    const request = http.expectOne('/api/resources/court-1/availability?date=2030-06-15');

    expect(request.request.method).toBe('GET');
    request.flush({ resource_id: 'court-1', date: '2030-06-15', slots: [] });
  });

  it('encodes the resource id in the path', () => {
    api.availability('room a/1', '2030-06-15').subscribe();

    http.expectOne('/api/resources/room%20a%2F1/availability?date=2030-06-15').flush({});
  });

  it('creates a reservation with POST and the documented body', () => {
    api.create(INTENT).subscribe();

    const request = http.expectOne('/api/reservations');

    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      resource_id: 'court-1',
      slot_start: '2030-06-15T09:00:00Z',
      customer_ref: 'sam@example.com',
    });
    request.flush(reservation(), { status: 201, statusText: 'Created' });
  });

  it('sends the intent key as the Idempotency-Key header on create', () => {
    api.create(INTENT).subscribe();

    const request = http.expectOne('/api/reservations');

    expect(request.request.headers.get('Idempotency-Key')).toBe('key-0001-abcdef');
    request.flush(reservation(), { status: 201, statusText: 'Created' });
  });

  it('reports a 201 as a new reservation', () => {
    let replayed: boolean | undefined;
    api.create(INTENT).subscribe((result) => (replayed = result.replayed));

    http.expectOne('/api/reservations').flush(reservation(), { status: 201, statusText: 'Created' });

    expect(replayed).toBe(false);
  });

  it('reports a 200 as a replay of an earlier request', () => {
    let replayed: boolean | undefined;
    api.create(INTENT).subscribe((result) => (replayed = result.replayed));

    http.expectOne('/api/reservations').flush(reservation(), { status: 200, statusText: 'OK' });

    expect(replayed).toBe(true);
  });

  it('sends the same key again when the same intent is retried', () => {
    api.create(INTENT).subscribe({ error: () => undefined });
    http.expectOne('/api/reservations').error(new ProgressEvent('error'));

    api.create(INTENT).subscribe();
    const retry = http.expectOne('/api/reservations');

    expect(retry.request.headers.get('Idempotency-Key')).toBe('key-0001-abcdef');
    retry.flush(reservation(), { status: 200, statusText: 'OK' });
  });

  it('sends a different key for a different intent', () => {
    api.create(INTENT).subscribe();
    const first = http.expectOne('/api/reservations');
    first.flush(reservation(), { status: 201, statusText: 'Created' });

    api.create({ ...INTENT, key: 'key-0002-abcdef' }).subscribe();
    const second = http.expectOne('/api/reservations');

    expect(second.request.headers.get('Idempotency-Key')).toBe('key-0002-abcdef');
    expect(first.request.headers.get('Idempotency-Key')).not.toBe(second.request.headers.get('Idempotency-Key'));
    second.flush(reservation(), { status: 201, statusText: 'Created' });
  });

  it('reads a reservation with GET', () => {
    api.get('res-1').subscribe();

    const request = http.expectOne('/api/reservations/res-1');

    expect(request.request.method).toBe('GET');
    request.flush(reservation());
  });

  it('confirms with POST and the version in If-Match', () => {
    api.confirm('res-1', 3).subscribe();

    const request = http.expectOne('/api/reservations/res-1/confirm');

    expect(request.request.method).toBe('POST');
    expect(request.request.headers.get('If-Match')).toBe('3');
    expect(request.request.headers.has('Idempotency-Key')).toBe(false);
    request.flush(reservation({ status: 'confirmed', version: 4 }));
  });

  it('cancels with POST and no precondition header', () => {
    api.cancel('res-1').subscribe();

    const request = http.expectOne('/api/reservations/res-1/cancel');

    expect(request.request.method).toBe('POST');
    expect(request.request.headers.has('If-Match')).toBe(false);
    request.flush(reservation({ status: 'cancelled', version: 2 }));
  });
});
