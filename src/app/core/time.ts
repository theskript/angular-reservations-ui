import { Reservation, ReservationStatus } from './models';

const DAY_MS = 86_400_000;

export function isoDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function tomorrow(ms: number): string {
  return isoDate(ms + DAY_MS);
}

export function isIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
}

export function timeOfDay(iso: string): string {
  return iso.slice(11, 16);
}

export function slotLabel(slot: { start: string; end: string }): string {
  return `${timeOfDay(slot.start)} to ${timeOfDay(slot.end)} UTC`;
}

export function describeSlot(reservation: Pick<Reservation, 'slot_start' | 'slot_end'>): string {
  const label = slotLabel({ start: reservation.slot_start, end: reservation.slot_end });
  return `${reservation.slot_start.slice(0, 10)} ${label}`;
}

export function effectiveStatus(reservation: Reservation, now: number): ReservationStatus {
  if (reservation.status === 'held' && reservation.held_until !== null && Date.parse(reservation.held_until) <= now) {
    return 'expired';
  }
  return reservation.status;
}

export function remainingSeconds(reservation: Reservation, now: number): number {
  if (effectiveStatus(reservation, now) !== 'held' || reservation.held_until === null) {
    return 0;
  }
  return Math.max(0, Math.ceil((Date.parse(reservation.held_until) - now) / 1000));
}

export function formatCountdown(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
}
