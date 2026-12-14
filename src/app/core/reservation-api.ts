import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { IDEMPOTENCY_KEY } from './http';
import { Availability, CreateResult, HoldIntent, Reservation, ReservationCreate, Resource } from './models';

const BASE = '/api';

@Injectable({ providedIn: 'root' })
export class ReservationApi {
  private readonly http = inject(HttpClient);

  listResources(): Observable<Resource[]> {
    return this.http.get<Resource[]>(`${BASE}/resources`);
  }

  availability(resourceId: string, date: string): Observable<Availability> {
    return this.http.get<Availability>(`${BASE}/resources/${encodeURIComponent(resourceId)}/availability`, {
      params: { date },
    });
  }

  create(intent: HoldIntent): Observable<CreateResult> {
    const body: ReservationCreate = {
      resource_id: intent.resourceId,
      slot_start: intent.slotStart,
      customer_ref: intent.customerRef,
    };
    return this.http
      .post<Reservation>(`${BASE}/reservations`, body, {
        observe: 'response',
        context: new HttpContext().set(IDEMPOTENCY_KEY, intent.key),
      })
      .pipe(map((response) => ({ reservation: response.body as Reservation, replayed: response.status === 200 })));
  }

  get(id: string): Observable<Reservation> {
    return this.http.get<Reservation>(`${BASE}/reservations/${encodeURIComponent(id)}`);
  }

  confirm(id: string, version: number): Observable<Reservation> {
    return this.http.post<Reservation>(`${BASE}/reservations/${encodeURIComponent(id)}/confirm`, null, {
      headers: { 'If-Match': String(version) },
    });
  }

  cancel(id: string): Observable<Reservation> {
    return this.http.post<Reservation>(`${BASE}/reservations/${encodeURIComponent(id)}/cancel`, null);
  }
}
