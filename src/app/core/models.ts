export type SlotStatus = 'free' | 'held' | 'confirmed';
export type ReservationStatus = 'held' | 'confirmed' | 'cancelled' | 'expired';

export interface Resource {
  id: string;
  name: string;
  kind: string;
}

export interface Slot {
  start: string;
  end: string;
  status: SlotStatus;
}

export interface Availability {
  resource_id: string;
  date: string;
  slots: Slot[];
}

export interface Reservation {
  id: string;
  resource_id: string;
  slot_start: string;
  slot_end: string;
  customer_ref: string;
  status: ReservationStatus;
  held_until: string | null;
  version: number;
  created_at: string;
}

export interface ReservationCreate {
  resource_id: string;
  slot_start: string;
  customer_ref: string;
}

export interface Problem {
  type: string;
  title: string;
  status: number;
  detail: string;
  code: string;
}

export interface HoldIntent {
  key: string;
  resourceId: string;
  slotStart: string;
  customerRef: string;
}

export interface CreateResult {
  reservation: Reservation;
  replayed: boolean;
}
