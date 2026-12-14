import { EnvironmentProviders, Provider, Signal, WritableSignal, signal } from '@angular/core';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Clock } from '../core/clock';
import { httpProviders } from '../core/http';
import { NEW_KEY } from '../core/keys';
import { Problem, Reservation, Slot } from '../core/models';

export const START = Date.parse('2030-06-14T12:00:00Z');

export class FakeClock extends Clock {
  private readonly current: WritableSignal<number>;
  readonly now: Signal<number>;

  constructor(start: number = START) {
    super();
    this.current = signal(start);
    this.now = this.current.asReadonly();
  }

  set(ms: number): void {
    this.current.set(ms);
  }

  advance(ms: number): void {
    this.current.update((value) => value + ms);
  }
}

export function sequentialKeys(): () => string {
  let counter = 0;
  return () => `test-key-${String(++counter).padStart(4, '0')}`;
}

export function provideApiTesting(clock: Clock = new FakeClock()): (Provider | EnvironmentProviders)[] {
  return [
    ...httpProviders,
    provideHttpClientTesting(),
    { provide: Clock, useValue: clock },
    { provide: NEW_KEY, useValue: sequentialKeys() },
  ];
}

export function reservation(overrides: Partial<Reservation> = {}): Reservation {
  return {
    id: 'res-1',
    resource_id: 'court-1',
    slot_start: '2030-06-15T09:00:00Z',
    slot_end: '2030-06-15T10:00:00Z',
    customer_ref: 'sam@example.com',
    status: 'held',
    held_until: '2030-06-14T12:10:00Z',
    version: 1,
    created_at: '2030-06-14T12:00:00Z',
    ...overrides,
  };
}

export function slots(statuses: Slot['status'][] = []): Slot[] {
  return Array.from({ length: 10 }, (_, index) => {
    const hour = String(8 + index).padStart(2, '0');
    const next = String(9 + index).padStart(2, '0');
    return {
      start: `2030-06-15T${hour}:00:00Z`,
      end: `2030-06-15T${next}:00:00Z`,
      status: statuses[index] ?? 'free',
    };
  });
}

export function problem(status: number, code: string, detail = 'detail text'): Problem {
  return {
    type: `urn:reservation-api:problem:${code}`,
    title: code,
    status,
    detail,
    code,
  };
}
