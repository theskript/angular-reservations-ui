import type { Page, Route } from '@playwright/test';

export interface FakeReservation {
  id: string;
  resource_id: string;
  slot_start: string;
  slot_end: string;
  customer_ref: string;
  status: 'held' | 'confirmed' | 'cancelled' | 'expired';
  held_until: string | null;
  version: number;
  created_at: string;
}

export interface CapturedRequest {
  method: string;
  path: string;
  search: string;
  headers: Record<string, string>;
  body: string | null;
}

interface StoredKey {
  hash: string;
  response: FakeReservation;
}

const HOLD_MS = 10 * 60 * 1000;
const FIRST_HOUR = 8;
const LAST_HOUR = 17;

function stamp(ms: number): string {
  return `${new Date(ms).toISOString().slice(0, 19)}Z`;
}

export class FakeApi {
  now: () => number = () => Date.now();
  abortNextCreate: 'before' | 'after' | null = null;
  replays = 0;

  readonly resources = [
    { id: 'court-1', name: 'Court 1', kind: 'tennis_court' },
    { id: 'court-2', name: 'Court 2', kind: 'tennis_court' },
  ];
  readonly reservations: FakeReservation[] = [];
  readonly requests: CapturedRequest[] = [];

  private readonly keys = new Map<string, StoredKey>();
  private counter = 0;

  async install(page: Page): Promise<void> {
    await page.route('**/api/**', (route) => this.handle(route));
  }

  createRequests(): CapturedRequest[] {
    return this.requests.filter((request) => request.method === 'POST' && request.path === '/reservations');
  }

  externalHold(resourceId: string, slotStart: string, customerRef = 'other@example.com'): FakeReservation {
    return this.insert(resourceId, slotStart, customerRef);
  }

  cancelExternally(id: string): void {
    const found = this.reservations.find((candidate) => candidate.id === id);
    if (found) {
      found.status = 'cancelled';
      found.held_until = null;
      found.version += 1;
    }
  }

  private view(reservation: FakeReservation): FakeReservation {
    const expired =
      reservation.status === 'held' && reservation.held_until !== null && Date.parse(reservation.held_until) <= this.now();
    return expired ? { ...reservation, status: 'expired' } : { ...reservation };
  }

  private isLive(reservation: FakeReservation): boolean {
    const status = this.view(reservation).status;
    return status === 'held' || status === 'confirmed';
  }

  private insert(resourceId: string, slotStart: string, customerRef: string): FakeReservation {
    const created: FakeReservation = {
      id: `res-${++this.counter}`,
      resource_id: resourceId,
      slot_start: slotStart,
      slot_end: stamp(Date.parse(slotStart) + 3_600_000),
      customer_ref: customerRef,
      status: 'held',
      held_until: stamp(this.now() + HOLD_MS),
      version: 1,
      created_at: stamp(this.now()),
    };
    this.reservations.push(created);
    return created;
  }

  private async problem(route: Route, status: number, code: string, detail: string): Promise<void> {
    await route.fulfill({
      status,
      contentType: 'application/problem+json',
      body: JSON.stringify({ type: `urn:reservation-api:problem:${code}`, title: code, status, detail, code }),
    });
  }

  private async json(route: Route, status: number, body: unknown, headers: Record<string, string> = {}): Promise<void> {
    await route.fulfill({ status, contentType: 'application/json', headers, body: JSON.stringify(body) });
  }

  private async handle(route: Route): Promise<void> {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^\/api/, '');
    const method = request.method();
    this.requests.push({ method, path, search: url.search, headers: request.headers(), body: request.postData() });

    if (method === 'GET' && path === '/resources') {
      return this.json(route, 200, this.resources);
    }
    const availability = /^\/resources\/([^/]+)\/availability$/.exec(path);
    if (method === 'GET' && availability) {
      return this.availability(route, decodeURIComponent(availability[1] ?? ''), url.searchParams.get('date'));
    }
    if (method === 'POST' && path === '/reservations') {
      return this.create(route);
    }
    const item = /^\/reservations\/([^/]+)(\/confirm|\/cancel)?$/.exec(path);
    if (item) {
      const id = decodeURIComponent(item[1] ?? '');
      const found = this.reservations.find((candidate) => candidate.id === id);
      if (!found) {
        return this.problem(route, 404, 'not_found', 'reservation not found');
      }
      if (method === 'GET' && !item[2]) {
        return this.json(route, 200, this.view(found));
      }
      if (method === 'POST' && item[2] === '/confirm') {
        return this.confirm(route, found);
      }
      if (method === 'POST' && item[2] === '/cancel') {
        return this.cancel(route, found);
      }
    }
    return this.problem(route, 404, 'not_found', 'Not Found');
  }

  private async availability(route: Route, resourceId: string, date: string | null): Promise<void> {
    if (!this.resources.some((resource) => resource.id === resourceId)) {
      return this.problem(route, 404, 'not_found', 'resource not found');
    }
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return this.problem(route, 422, 'validation', 'query.date: Input should be a valid date');
    }
    const slots = Array.from({ length: LAST_HOUR - FIRST_HOUR + 1 }, (_, index) => {
      const start = `${date}T${String(FIRST_HOUR + index).padStart(2, '0')}:00:00Z`;
      const taken = this.reservations.find(
        (reservation) =>
          reservation.resource_id === resourceId && reservation.slot_start === start && this.isLive(reservation),
      );
      return {
        start,
        end: stamp(Date.parse(start) + 3_600_000),
        status: taken ? this.view(taken).status : 'free',
      };
    });
    return this.json(route, 200, { resource_id: resourceId, date, slots });
  }

  private async create(route: Route): Promise<void> {
    const request = route.request();
    if (this.abortNextCreate === 'before') {
      this.abortNextCreate = null;
      return route.abort('failed');
    }
    const key = request.headers()['idempotency-key'] ?? '';
    if (key.length < 8 || key.length > 64) {
      return this.problem(route, 422, 'validation', 'header.Idempotency-Key: String should have at least 8 characters');
    }
    let payload: { resource_id?: unknown; slot_start?: unknown; customer_ref?: unknown };
    try {
      payload = JSON.parse(request.postData() ?? '');
    } catch {
      return this.problem(route, 422, 'validation', 'body: JSON decode error');
    }
    const resourceId = String(payload.resource_id ?? '');
    const slotStart = String(payload.slot_start ?? '');
    const customerRef = String(payload.customer_ref ?? '');
    if (customerRef.length < 1 || customerRef.length > 64) {
      return this.problem(route, 422, 'validation', 'body.customer_ref: String should have 1 to 64 characters');
    }
    const hash = JSON.stringify([resourceId, slotStart, customerRef]);
    const stored = this.keys.get(key);
    if (stored) {
      if (stored.hash !== hash) {
        return this.problem(route, 422, 'idempotency_conflict', 'the Idempotency-Key was already used with a different request body');
      }
      this.replays += 1;
      return this.respondCreate(route, 200, stored.response, { 'Idempotent-Replay': 'true' });
    }
    const start = Date.parse(slotStart);
    const hour = new Date(start).getUTCHours();
    if (Number.isNaN(start) || start % 3_600_000 !== 0 || hour < FIRST_HOUR || hour > LAST_HOUR) {
      return this.problem(route, 422, 'validation', 'slot_start must be on the hour, between 08:00 and 17:00 UTC');
    }
    if (start <= this.now()) {
      return this.problem(route, 422, 'validation', 'slot_start must be in the future');
    }
    if (!this.resources.some((resource) => resource.id === resourceId)) {
      return this.problem(route, 404, 'not_found', 'resource not found');
    }
    const taken = this.reservations.some(
      (reservation) => reservation.resource_id === resourceId && reservation.slot_start === slotStart && this.isLive(reservation),
    );
    if (taken) {
      return this.problem(route, 409, 'slot_taken', 'the slot is already held or confirmed');
    }
    const created = this.insert(resourceId, slotStart, customerRef);
    const snapshot = this.view(created);
    this.keys.set(key, { hash, response: snapshot });
    return this.respondCreate(route, 201, snapshot, {});
  }

  private async respondCreate(
    route: Route,
    status: number,
    body: FakeReservation,
    headers: Record<string, string>,
  ): Promise<void> {
    if (this.abortNextCreate === 'after') {
      this.abortNextCreate = null;
      return route.abort('failed');
    }
    return this.json(route, status, body, headers);
  }

  private async confirm(route: Route, found: FakeReservation): Promise<void> {
    const header = route.request().headers()['if-match'];
    if (header === undefined) {
      return this.problem(route, 428, 'precondition_required', 'an If-Match header with the reservation version is required');
    }
    if (!/^\d+$/.test(header.trim()) || Number(header) !== found.version) {
      return this.problem(route, 412, 'version_mismatch', `the reservation is at version ${found.version}`);
    }
    const current = this.view(found);
    if (current.status === 'expired') {
      return this.problem(route, 409, 'hold_expired', 'the hold has expired');
    }
    if (current.status !== 'held') {
      return this.problem(route, 409, 'invalid_state', `a ${current.status} reservation cannot be confirmed`);
    }
    found.status = 'confirmed';
    found.held_until = null;
    found.version += 1;
    return this.json(route, 200, this.view(found));
  }

  private async cancel(route: Route, found: FakeReservation): Promise<void> {
    const current = this.view(found);
    if (current.status === 'held' || current.status === 'confirmed') {
      found.status = 'cancelled';
      found.held_until = null;
      found.version += 1;
    }
    return this.json(route, 200, this.view(found));
  }
}
