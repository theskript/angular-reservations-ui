import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { FakeClock, problem, provideApiTesting, reservation, slots } from '../testing/helpers';
import { BookingStore, STORAGE_KEY } from './booking.store';
import { Slot } from './models';

const DATE = '2030-06-15';
const HOLD = { name: 'Sam Rivera', email: 'sam@example.com' };
const RESOURCES = [
  { id: 'court-1', name: 'Court 1', kind: 'tennis_court' },
  { id: 'court-2', name: 'Court 2', kind: 'tennis_court' },
];

function slotAt(hour: number): string {
  return `${DATE}T${String(hour).padStart(2, '0')}:00:00Z`;
}

function availabilityUrl(resourceId: string, date: string): string {
  return `/api/resources/${resourceId}/availability?date=${date}`;
}

const CREATED = { status: 201, statusText: 'Created' };

describe('BookingStore', () => {
  let store: BookingStore;
  let http: HttpTestingController;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: provideApiTesting(new FakeClock()) });
    store = TestBed.inject(BookingStore);
    http = TestBed.inject(HttpTestingController);
  });

  function flushSlots(statuses: Slot['status'][] = []): void {
    const resourceId = store.resourceId();
    const date = store.date();
    http
      .expectOne(availabilityUrl(resourceId, date))
      .flush({ resource_id: resourceId, date, slots: slots(statuses) });
  }

  function boot(): void {
    store.start();
    http.expectOne('/api/resources').flush(RESOURCES);
    flushSlots();
  }

  function holdOne(): void {
    boot();
    store.selectSlot(slotAt(9));
    store.hold(HOLD);
    http.expectOne('/api/reservations').flush(reservation(), CREATED);
    flushSlots(['free', 'held']);
  }

  describe('slots', () => {
    it('loads the resources and then the slots for tomorrow', () => {
      boot();

      expect(store.resources()).toEqual(RESOURCES);
      expect(store.resourceId()).toBe('court-1');
      expect(store.date()).toBe(DATE);
      expect(store.slots()).toHaveLength(10);
      expect(store.slotsLoading()).toBe(false);
    });

    it('reloads the slots when the date changes', () => {
      boot();

      store.setDate('2030-06-16');
      http
        .expectOne(availabilityUrl('court-1', '2030-06-16'))
        .flush({ resource_id: 'court-1', date: '2030-06-16', slots: slots(['held']) });

      expect(store.slots()[0]?.status).toBe('held');
    });

    it('reloads the slots and clears the selection when the resource changes', () => {
      boot();
      store.selectSlot(slotAt(9));

      store.setResource('court-2');

      expect(store.selectedStart()).toBeNull();
      http.expectOne(availabilityUrl('court-2', DATE));
    });

    it('cancels an older slot request when a newer one starts', () => {
      boot();

      store.setDate('2030-06-16');
      store.setDate('2030-06-17');
      const older = http.expectOne(availabilityUrl('court-1', '2030-06-16'));
      const newer = http.expectOne(availabilityUrl('court-1', '2030-06-17'));
      newer.flush({ resource_id: 'court-1', date: '2030-06-17', slots: slots(['confirmed']) });

      expect(older.cancelled).toBe(true);
      expect(store.slots()[0]?.status).toBe('confirmed');
    });

    it('reports a failed slot load without losing the notice kind', () => {
      boot();

      store.reloadSlots();
      http.expectOne(availabilityUrl('court-1', DATE)).error(new ProgressEvent('error'));

      expect(store.notice().kind).toBe('error');
      expect(store.notice().text).toContain('Could not load the slots');
      expect(store.slotsLoading()).toBe(false);
    });

    it('asks for a date and sends no request when the date is cleared', () => {
      boot();

      store.setDate('');

      expect(store.slots()).toEqual([]);
      expect(store.notice().text).toBe('Pick a date to see its slots.');
      http.expectNone((request) => request.url.includes('availability'));
    });

    it('labels the selected slot with its date and time', () => {
      boot();

      store.selectSlot(slotAt(9));

      expect(store.selectedLabel()).toBe('2030-06-15 09:00 to 10:00 UTC');
    });

    it('drops the selection when a refresh shows the slot is no longer free', () => {
      boot();
      store.selectSlot(slotAt(9));

      store.reloadSlots();
      flushSlots(['free', 'held']);

      expect(store.selectedStart()).toBeNull();
    });
  });

  describe('hold', () => {
    it('sends a create request with the documented body and a key', () => {
      boot();
      store.selectSlot(slotAt(9));

      store.hold({ name: 'Sam Rivera', email: '  Sam@Example.com ' });
      const request = http.expectOne('/api/reservations');

      expect(request.request.method).toBe('POST');
      expect(request.request.body).toEqual({
        resource_id: 'court-1',
        slot_start: slotAt(9),
        customer_ref: 'sam@example.com',
      });
      expect(request.request.headers.get('Idempotency-Key')).toBe('test-key-0001');
    });

    it('adds the hold, says so, clears the selection and refreshes the slots', () => {
      boot();
      store.selectSlot(slotAt(9));

      store.hold(HOLD);
      http.expectOne('/api/reservations').flush(reservation(), CREATED);

      expect(store.holds()).toHaveLength(1);
      expect(store.notice().kind).toBe('success');
      expect(store.notice().text).toContain('Slot held for Sam Rivera');
      expect(store.selectedStart()).toBeNull();
      expect(store.busy()).toBe(false);
      http.expectOne(availabilityUrl('court-1', DATE));
    });

    it('does nothing when no slot is selected', () => {
      boot();

      store.hold(HOLD);

      http.expectNone('/api/reservations');
    });

    it('ignores a second submit while the first is in flight', () => {
      boot();
      store.selectSlot(slotAt(9));

      store.hold(HOLD);
      store.hold(HOLD);

      http.expectOne('/api/reservations');
    });

    it('says a replayed response was already processed', () => {
      boot();
      store.selectSlot(slotAt(9));

      store.hold(HOLD);
      http.expectOne('/api/reservations').flush(reservation(), { status: 200, statusText: 'OK' });

      expect(store.notice().text).toContain('already been processed');
      expect(store.holds()).toHaveLength(1);
    });

    it('offers a retry after a network failure and keeps nothing', () => {
      boot();
      store.selectSlot(slotAt(9));

      store.hold(HOLD);
      http.expectOne('/api/reservations').error(new ProgressEvent('error'));

      expect(store.canRetry()).toBe(true);
      expect(store.notice().kind).toBe('error');
      expect(store.notice().text).toContain('did not respond');
      expect(store.holds()).toEqual([]);
      expect(store.busy()).toBe(false);
    });

    it('retries with the same key after a network failure', () => {
      boot();
      store.selectSlot(slotAt(9));
      store.hold(HOLD);
      http.expectOne('/api/reservations').error(new ProgressEvent('error'));

      store.retryHold();
      const retry = http.expectOne('/api/reservations');

      expect(retry.request.headers.get('Idempotency-Key')).toBe('test-key-0001');
      retry.flush(reservation(), CREATED);
      expect(store.canRetry()).toBe(false);
      expect(store.holds()).toHaveLength(1);
    });

    it('treats a 503 as retryable with the same key', () => {
      boot();
      store.selectSlot(slotAt(9));
      store.hold(HOLD);
      http.expectOne('/api/reservations').flush(problem(503, 'http_error'), { status: 503, statusText: 'Unavailable' });

      expect(store.canRetry()).toBe(true);
      store.retryHold();

      expect(http.expectOne('/api/reservations').request.headers.get('Idempotency-Key')).toBe('test-key-0001');
    });

    it('reuses the key when the same details are submitted again after a failure', () => {
      boot();
      store.selectSlot(slotAt(9));
      store.hold(HOLD);
      http.expectOne('/api/reservations').error(new ProgressEvent('error'));

      store.hold({ name: 'Sam Rivera', email: 'SAM@example.com' });

      expect(http.expectOne('/api/reservations').request.headers.get('Idempotency-Key')).toBe('test-key-0001');
    });

    it('uses a new key when the email changes after a failure', () => {
      boot();
      store.selectSlot(slotAt(9));
      store.hold(HOLD);
      http.expectOne('/api/reservations').error(new ProgressEvent('error'));

      store.hold({ name: 'Sam Rivera', email: 'other@example.com' });

      expect(http.expectOne('/api/reservations').request.headers.get('Idempotency-Key')).toBe('test-key-0002');
    });

    it('uses a new key when the slot changes after a failure', () => {
      boot();
      store.selectSlot(slotAt(9));
      store.hold(HOLD);
      http.expectOne('/api/reservations').error(new ProgressEvent('error'));

      store.selectSlot(slotAt(10));
      store.hold(HOLD);

      expect(http.expectOne('/api/reservations').request.headers.get('Idempotency-Key')).toBe('test-key-0002');
    });

    it('uses a new key for a new hold after a success', () => {
      holdOne();

      store.selectSlot(slotAt(10));
      store.hold(HOLD);

      expect(http.expectOne('/api/reservations').request.headers.get('Idempotency-Key')).toBe('test-key-0002');
    });

    it('maps slot_taken to a message, refreshes the slots and offers no retry', () => {
      boot();
      store.selectSlot(slotAt(9));

      store.hold(HOLD);
      http.expectOne('/api/reservations').flush(problem(409, 'slot_taken'), { status: 409, statusText: 'Conflict' });
      flushSlots(['free', 'held']);

      expect(store.notice().text).toContain('taken by someone else');
      expect(store.selectedStart()).toBeNull();
      expect(store.canRetry()).toBe(false);
      expect(store.slots()[1]?.status).toBe('held');
      expect(store.holds()).toEqual([]);
    });

    it('maps a 422 customer_ref problem to the email field', () => {
      boot();
      store.selectSlot(slotAt(9));

      store.hold(HOLD);
      http
        .expectOne('/api/reservations')
        .flush(problem(422, 'validation', 'body.customer_ref: String should have at most 64 characters'), {
          status: 422,
          statusText: 'Unprocessable',
        });

      expect(store.fieldErrors().email).toContain('customer_ref');
      expect(store.notice().kind).toBe('error');
      expect(store.canRetry()).toBe(false);
    });

    it('shows other 422 problems in the notice', () => {
      boot();
      store.selectSlot(slotAt(9));

      store.hold(HOLD);
      http
        .expectOne('/api/reservations')
        .flush(problem(422, 'validation', 'slot_start must be in the future'), { status: 422, statusText: 'Unprocessable' });

      expect(store.fieldErrors()).toEqual({});
      expect(store.notice().text).toContain('slot_start must be in the future');
    });

    it('maps idempotency_conflict and gives the next attempt a new key', () => {
      boot();
      store.selectSlot(slotAt(9));
      store.hold(HOLD);
      http
        .expectOne('/api/reservations')
        .flush(problem(422, 'idempotency_conflict'), { status: 422, statusText: 'Unprocessable' });

      expect(store.notice().text).toContain('already used for different details');
      expect(store.canRetry()).toBe(false);
      store.hold(HOLD);

      expect(http.expectOne('/api/reservations').request.headers.get('Idempotency-Key')).toBe('test-key-0002');
    });

    it('reloads the resources when the resource is reported missing', () => {
      boot();
      store.selectSlot(slotAt(9));

      store.hold(HOLD);
      http.expectOne('/api/reservations').flush(problem(404, 'not_found'), { status: 404, statusText: 'Not Found' });

      expect(store.notice().text).toContain('no longer exists');
      http.expectOne('/api/resources');
    });

    it('shows the service detail for an unmapped refusal', () => {
      boot();
      store.selectSlot(slotAt(9));

      store.hold(HOLD);
      http
        .expectOne('/api/reservations')
        .flush(problem(428, 'precondition_required', 'needs a version'), { status: 428, statusText: 'Precondition Required' });

      expect(store.notice().text).toBe('The service refused the request. needs a version');
      expect(store.canRetry()).toBe(false);
    });
  });

  describe('confirm', () => {
    it('confirms with the version in If-Match and updates the hold', () => {
      holdOne();

      store.confirm('res-1');
      const request = http.expectOne('/api/reservations/res-1/confirm');
      request.flush(reservation({ status: 'confirmed', version: 2, held_until: null }));

      expect(request.request.headers.get('If-Match')).toBe('1');
      expect(store.holds()[0]?.status).toBe('confirmed');
      expect(store.notice().kind).toBe('success');
      expect(store.notice().text).toContain('Confirmed');
      http.expectOne(availabilityUrl('court-1', DATE));
    });

    it('re-reads the reservation on a 412 and tells the user it changed', () => {
      holdOne();

      store.confirm('res-1');
      http
        .expectOne('/api/reservations/res-1/confirm')
        .flush(problem(412, 'version_mismatch'), { status: 412, statusText: 'Precondition Failed' });
      http
        .expectOne('/api/reservations/res-1')
        .flush(reservation({ status: 'cancelled', version: 2, held_until: null }));

      expect(store.holds()[0]?.status).toBe('cancelled');
      expect(store.notice().kind).toBe('info');
      expect(store.notice().text).toContain('changed since you last saw it (now version 2, cancelled)');
      expect(store.busy()).toBe(false);
      http.expectNone('/api/reservations/res-1/confirm');
    });

    it('re-reads the reservation on hold_expired and shows it as expired', () => {
      holdOne();

      store.confirm('res-1');
      http
        .expectOne('/api/reservations/res-1/confirm')
        .flush(problem(409, 'hold_expired'), { status: 409, statusText: 'Conflict' });
      http.expectOne('/api/reservations/res-1').flush(reservation({ status: 'expired' }));

      expect(store.holds()[0]?.status).toBe('expired');
      expect(store.notice().text).toContain('expired');
      expect(store.notice().kind).toBe('error');
    });

    it('re-reads the reservation on invalid_state and names the state', () => {
      holdOne();

      store.confirm('res-1');
      http
        .expectOne('/api/reservations/res-1/confirm')
        .flush(problem(409, 'invalid_state'), { status: 409, statusText: 'Conflict' });
      http
        .expectOne('/api/reservations/res-1')
        .flush(reservation({ status: 'confirmed', version: 2, held_until: null }));

      expect(store.notice().text).toContain('is confirmed and cannot be confirmed');
    });

    it('removes a reservation the service no longer knows', () => {
      holdOne();

      store.confirm('res-1');
      http
        .expectOne('/api/reservations/res-1/confirm')
        .flush(problem(404, 'not_found'), { status: 404, statusText: 'Not Found' });

      expect(store.holds()).toEqual([]);
      expect(store.notice().text).toContain('no longer exists');
    });

    it('keeps the hold and says so when the service does not respond', () => {
      holdOne();

      store.confirm('res-1');
      http.expectOne('/api/reservations/res-1/confirm').error(new ProgressEvent('error'));

      expect(store.holds()[0]?.status).toBe('held');
      expect(store.notice().text).toContain('Could not confirm');
      expect(store.busy()).toBe(false);
    });

    it('reports a failed re-read after a 412', () => {
      holdOne();

      store.confirm('res-1');
      http
        .expectOne('/api/reservations/res-1/confirm')
        .flush(problem(412, 'version_mismatch'), { status: 412, statusText: 'Precondition Failed' });
      http.expectOne('/api/reservations/res-1').error(new ProgressEvent('error'));

      expect(store.notice().text).toContain('Could not read the reservation again');
      expect(store.busy()).toBe(false);
    });

    it('ignores a hold it does not know', () => {
      boot();

      store.confirm('missing');

      http.expectNone('/api/reservations/missing/confirm');
    });
  });

  describe('cancel and dismiss', () => {
    it('cancels a hold and updates it', () => {
      holdOne();

      store.cancel('res-1');
      const request = http.expectOne('/api/reservations/res-1/cancel');
      request.flush(reservation({ status: 'cancelled', version: 2, held_until: null }));

      expect(request.request.method).toBe('POST');
      expect(store.holds()[0]?.status).toBe('cancelled');
      expect(store.notice().text).toContain('Cancelled');
      http.expectOne(availabilityUrl('court-1', DATE));
    });

    it('removes a reservation that is missing on cancel', () => {
      holdOne();

      store.cancel('res-1');
      http
        .expectOne('/api/reservations/res-1/cancel')
        .flush(problem(404, 'not_found'), { status: 404, statusText: 'Not Found' });

      expect(store.holds()).toEqual([]);
    });

    it('reports a failed cancel and keeps the hold', () => {
      holdOne();

      store.cancel('res-1');
      http.expectOne('/api/reservations/res-1/cancel').error(new ProgressEvent('error'));

      expect(store.holds()).toHaveLength(1);
      expect(store.notice().text).toContain('Could not cancel');
    });

    it('removes a hold from the list on dismiss', () => {
      holdOne();

      store.dismiss('res-1');

      expect(store.holds()).toEqual([]);
    });
  });

  describe('stored holds', () => {
    it('stores the ids of the holds in session storage', () => {
      holdOne();

      expect(JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? 'null')).toEqual(['res-1']);
    });

    it('updates the stored ids when a hold is dismissed', () => {
      holdOne();

      store.dismiss('res-1');

      expect(JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? 'null')).toEqual([]);
    });

    it('restores the stored holds and drops the ones the service no longer has', () => {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(['res-1', 'gone']));

      store.start();
      http.expectOne('/api/resources').flush(RESOURCES);
      flushSlots();
      http.expectOne('/api/reservations/res-1').flush(reservation());
      http
        .expectOne('/api/reservations/gone')
        .flush(problem(404, 'not_found'), { status: 404, statusText: 'Not Found' });

      expect(store.holds().map((hold) => hold.id)).toEqual(['res-1']);
      expect(JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? 'null')).toEqual(['res-1']);
    });

    it('ignores unreadable stored data', () => {
      sessionStorage.setItem(STORAGE_KEY, 'not json');

      store.start();
      http.expectOne('/api/resources').flush(RESOURCES);
      flushSlots();

      expect(store.holds()).toEqual([]);
      http.expectNone((request) => request.url.startsWith('/api/reservations'));
    });
  });
});
