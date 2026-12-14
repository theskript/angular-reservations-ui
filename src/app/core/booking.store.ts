import { Injectable, computed, inject, signal } from '@angular/core';
import { Subject, catchError, forkJoin, map, of, switchMap, tap } from 'rxjs';
import { ApiError, toApiError } from './api-error';
import { Clock } from './clock';
import { NEW_KEY } from './keys';
import { HoldIntent, Reservation, Resource, Slot } from './models';
import { ReservationApi } from './reservation-api';
import { describeSlot, isIsoDate, slotLabel, tomorrow } from './time';
import { mapValidation } from './validation';

export type NoticeKind = 'info' | 'success' | 'error';

export interface Notice {
  kind: NoticeKind;
  text: string;
}

export interface HoldRequest {
  name: string;
  email: string;
}

export interface FieldErrors {
  email?: string;
}

interface PendingHold {
  intent: HoldIntent;
  name: string;
}

export const STORAGE_KEY = 'alder-courts.holds';

function describeFailure(error: ApiError): string {
  return error.retryable ? 'The service did not respond. Check the connection and try again.' : error.detail;
}

function readStoredIds(): string[] {
  try {
    const parsed: unknown = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function writeStoredIds(ids: string[]): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
  } catch {
    return;
  }
}

@Injectable({ providedIn: 'root' })
export class BookingStore {
  private readonly api = inject(ReservationApi);
  private readonly clock = inject(Clock);
  private readonly newKey = inject(NEW_KEY);
  private readonly slotRequests = new Subject<{ resourceId: string; date: string }>();

  readonly now = this.clock.now;
  readonly resources = signal<Resource[]>([]);
  readonly resourceId = signal('');
  readonly date = signal(tomorrow(this.clock.now()));
  readonly slots = signal<Slot[]>([]);
  readonly slotsLoading = signal(false);
  readonly selectedStart = signal<string | null>(null);
  readonly holds = signal<Reservation[]>([]);
  readonly notice = signal<Notice>({ kind: 'info', text: '' });
  readonly fieldErrors = signal<FieldErrors>({});
  readonly busy = signal(false);

  private readonly pending = signal<PendingHold | null>(null);
  readonly canRetry = computed(() => this.pending() !== null);

  readonly selectedLabel = computed(() => {
    const slot = this.slots().find((candidate) => candidate.start === this.selectedStart());
    return slot ? `${this.date()} ${slotLabel(slot)}` : null;
  });

  constructor() {
    this.slotRequests
      .pipe(
        tap(() => this.slotsLoading.set(true)),
        switchMap(({ resourceId, date }) =>
          this.api.availability(resourceId, date).pipe(
            map((availability) => availability.slots),
            catchError((error: unknown) => {
              this.say('error', `Could not load the slots. ${describeFailure(toApiError(error))}`);
              return of(null);
            }),
          ),
        ),
      )
      .subscribe((slots) => {
        this.slotsLoading.set(false);
        if (slots) {
          this.slots.set(slots);
          const selected = this.selectedStart();
          if (selected && slots.find((slot) => slot.start === selected)?.status !== 'free') {
            this.selectedStart.set(null);
          }
        }
      });
  }

  start(): void {
    this.loadResources();
    this.restoreHolds();
  }

  setResource(resourceId: string): void {
    this.resourceId.set(resourceId);
    this.selectedStart.set(null);
    this.reloadSlots();
  }

  setDate(date: string): void {
    this.date.set(date);
    this.selectedStart.set(null);
    if (!isIsoDate(date)) {
      this.say('info', 'Pick a date to see its slots.');
    }
    this.reloadSlots();
  }

  selectSlot(start: string | null): void {
    this.selectedStart.set(start);
    this.fieldErrors.set({});
  }

  reloadSlots(): void {
    const resourceId = this.resourceId();
    const date = this.date();
    if (!resourceId || !isIsoDate(date)) {
      this.slots.set([]);
      return;
    }
    this.slotRequests.next({ resourceId, date });
  }

  hold(request: HoldRequest): void {
    const resourceId = this.resourceId();
    const slotStart = this.selectedStart();
    if (this.busy() || !resourceId || !slotStart) {
      return;
    }
    const customerRef = request.email.trim().toLowerCase();
    const prior = this.pending()?.intent;
    const reusable =
      prior && prior.resourceId === resourceId && prior.slotStart === slotStart && prior.customerRef === customerRef
        ? prior
        : null;
    const intent: HoldIntent = reusable ?? { key: this.newKey(), resourceId, slotStart, customerRef };
    this.send(intent, request.name.trim());
  }

  retryHold(): void {
    const pending = this.pending();
    if (pending && !this.busy()) {
      this.send(pending.intent, pending.name);
    }
  }

  confirm(id: string): void {
    const hold = this.holds().find((candidate) => candidate.id === id);
    if (!hold || this.busy()) {
      return;
    }
    this.busy.set(true);
    this.api.confirm(id, hold.version).subscribe({
      next: (reservation) => {
        this.busy.set(false);
        this.upsert(reservation);
        this.reloadSlots();
        this.say('success', `Confirmed ${describeSlot(reservation)}.`);
      },
      error: (error: unknown) => this.onConfirmError(id, toApiError(error)),
    });
  }

  cancel(id: string): void {
    if (this.busy() || !this.holds().some((candidate) => candidate.id === id)) {
      return;
    }
    this.busy.set(true);
    this.api.cancel(id).subscribe({
      next: (reservation) => {
        this.busy.set(false);
        this.upsert(reservation);
        this.reloadSlots();
        this.say('success', `Cancelled ${describeSlot(reservation)}. The slot is free again.`);
      },
      error: (error: unknown) => {
        this.busy.set(false);
        const failure = toApiError(error);
        if (failure.code === 'not_found') {
          this.remove(id);
          this.say('error', 'That reservation no longer exists, so it was removed from your list.');
        } else {
          this.say('error', `Could not cancel. ${describeFailure(failure)}`);
        }
      },
    });
  }

  dismiss(id: string): void {
    this.remove(id);
  }

  private send(intent: HoldIntent, name: string): void {
    this.busy.set(true);
    this.fieldErrors.set({});
    this.api.create(intent).subscribe({
      next: ({ reservation, replayed }) => {
        this.busy.set(false);
        this.pending.set(null);
        this.upsert(reservation);
        this.selectedStart.set(null);
        this.reloadSlots();
        const slot = describeSlot(reservation);
        this.say(
          'success',
          replayed
            ? `This request had already been processed. Showing the existing hold for ${name}: ${slot}.`
            : `Slot held for ${name}: ${slot}. Confirm it before the hold expires.`,
        );
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.onCreateError(toApiError(error), { intent, name });
      },
    });
  }

  private onCreateError(failure: ApiError, pending: PendingHold): void {
    if (failure.retryable) {
      this.pending.set(pending);
      this.say(
        'error',
        'The service did not respond. Nothing is lost: Retry sends the same request again with the same key, so it cannot book twice.',
      );
      return;
    }
    this.pending.set(null);
    switch (failure.code) {
      case 'slot_taken':
        this.selectedStart.set(null);
        this.reloadSlots();
        this.say('error', 'That slot was taken by someone else. The list has been refreshed; pick another slot.');
        break;
      case 'validation': {
        const problems = mapValidation(failure.detail);
        this.fieldErrors.set(problems.email ? { email: problems.email } : {});
        const rest = problems.others.length ? ` ${problems.others.join('; ')}.` : '';
        this.say('error', `The service rejected the request.${rest} Check the details and try again.`);
        break;
      }
      case 'idempotency_conflict':
        this.say('error', 'This request key was already used for different details. Press Hold this slot again to start a new request.');
        break;
      case 'not_found':
        this.say('error', 'That resource no longer exists. Pick one from the list.');
        this.loadResources();
        break;
      default:
        this.say('error', `The service refused the request. ${failure.detail}`);
    }
  }

  private onConfirmError(id: string, failure: ApiError): void {
    if (failure.code === 'version_mismatch') {
      this.reread(
        id,
        (reservation) =>
          `This reservation changed since you last saw it (now version ${reservation.version}, ${reservation.status}). Nothing was overwritten. Review it and confirm again if you still want to.`,
      );
      return;
    }
    if (failure.code === 'hold_expired') {
      this.reread(
        id,
        () => 'The hold expired before it could be confirmed. The slot is free again; pick it again to start a new hold.',
        'error',
      );
      return;
    }
    if (failure.code === 'invalid_state') {
      this.reread(id, (reservation) => `This reservation is ${reservation.status} and cannot be confirmed.`, 'error');
      return;
    }
    this.busy.set(false);
    if (failure.code === 'not_found') {
      this.remove(id);
      this.say('error', 'That reservation no longer exists, so it was removed from your list.');
    } else {
      this.say('error', `Could not confirm. ${describeFailure(failure)}`);
    }
  }

  private reread(id: string, describe: (reservation: Reservation) => string, kind: NoticeKind = 'info'): void {
    this.api.get(id).subscribe({
      next: (reservation) => {
        this.busy.set(false);
        this.upsert(reservation);
        this.reloadSlots();
        this.say(kind, describe(reservation));
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.say('error', `Could not read the reservation again. ${describeFailure(toApiError(error))}`);
      },
    });
  }

  private loadResources(): void {
    this.api.listResources().subscribe({
      next: (resources) => {
        this.resources.set(resources);
        const first = resources[0];
        if (first && !resources.some((resource) => resource.id === this.resourceId())) {
          this.resourceId.set(first.id);
        }
        this.reloadSlots();
      },
      error: (error: unknown) =>
        this.say('error', `Could not load the resources. ${describeFailure(toApiError(error))}`),
    });
  }

  private restoreHolds(): void {
    const ids = readStoredIds();
    if (ids.length === 0) {
      return;
    }
    forkJoin(ids.map((id) => this.api.get(id).pipe(catchError(() => of(null))))).subscribe((found) => {
      this.holds.set(found.filter((reservation): reservation is Reservation => reservation !== null));
      this.persist();
    });
  }

  private upsert(reservation: Reservation): void {
    this.holds.update((list) =>
      list.some((candidate) => candidate.id === reservation.id)
        ? list.map((candidate) => (candidate.id === reservation.id ? reservation : candidate))
        : [reservation, ...list],
    );
    this.persist();
  }

  private remove(id: string): void {
    this.holds.update((list) => list.filter((candidate) => candidate.id !== id));
    this.persist();
  }

  private persist(): void {
    writeStoredIds(this.holds().map((candidate) => candidate.id));
  }

  private say(kind: NoticeKind, text: string): void {
    this.notice.set({ kind, text });
  }
}
