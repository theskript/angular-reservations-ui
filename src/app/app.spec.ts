import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { problem, provideApiTesting, reservation, slots } from './testing/helpers';
import { App } from './app';

const RESOURCES = [{ id: 'court-1', name: 'Court 1', kind: 'tennis_court' }];

function setup() {
  sessionStorage.clear();
  TestBed.configureTestingModule({ providers: provideApiTesting() });
  const fixture = TestBed.createComponent(App);
  const http = TestBed.inject(HttpTestingController);
  fixture.detectChanges();
  http.expectOne('/api/resources').flush(RESOURCES);
  http
    .expectOne('/api/resources/court-1/availability?date=2030-06-15')
    .flush({ resource_id: 'court-1', date: '2030-06-15', slots: slots(['free', 'held']) });
  fixture.detectChanges();
  const element: HTMLElement = fixture.nativeElement;

  const fillAndSubmit = (): void => {
    element.querySelectorAll<HTMLButtonElement>('.slot')[2]?.click();
    fixture.detectChanges();
    const name = element.querySelector<HTMLInputElement>('#hold-name') as HTMLInputElement;
    name.value = 'Sam Rivera';
    name.dispatchEvent(new Event('input'));
    const email = element.querySelector<HTMLInputElement>('#hold-email') as HTMLInputElement;
    email.value = 'sam@example.com';
    email.dispatchEvent(new Event('input'));
    element.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    fixture.detectChanges();
  };
  const retryButton = (): HTMLButtonElement | undefined =>
    Array.from(element.querySelectorAll<HTMLButtonElement>('.notice button')).find(
      (button) => button.textContent?.trim() === 'Retry',
    );
  return { fixture, http, element, fillAndSubmit, retryButton };
}

describe('App', () => {
  it('renders the title and an empty polite live region', () => {
    const { element } = setup();

    expect(element.querySelector('h1')?.textContent).toContain('Alder Courts');
    const status = element.querySelector('[role="status"]');
    expect(status?.getAttribute('aria-live')).toBe('polite');
    expect(status?.textContent?.trim()).toBe('');
  });

  it('lists the resources and the slots for tomorrow', () => {
    const { element } = setup();

    expect(element.querySelectorAll('#resource option')).toHaveLength(1);
    expect(element.querySelector<HTMLInputElement>('#date')?.value).toBe('2030-06-15');
    expect(element.querySelectorAll('.slot')).toHaveLength(10);
  });

  it('states that the venue and the data are invented', () => {
    const { element } = setup();

    expect(element.querySelector('footer')?.textContent).toContain('invented');
  });

  it('holds a selected slot with an Idempotency-Key and shows it under Your holds', () => {
    const { fixture, http, element, fillAndSubmit } = setup();

    fillAndSubmit();

    const request = http.expectOne('/api/reservations');
    expect(request.request.headers.get('Idempotency-Key')).toBe('test-key-0001');
    expect(request.request.body).toEqual({
      resource_id: 'court-1',
      slot_start: '2030-06-15T10:00:00Z',
      customer_ref: 'sam@example.com',
    });
    request.flush(reservation({ slot_start: '2030-06-15T10:00:00Z', slot_end: '2030-06-15T11:00:00Z' }), {
      status: 201,
      statusText: 'Created',
    });
    fixture.detectChanges();

    expect(element.querySelector('.hold')?.textContent).toContain('10:00 to 11:00 UTC');
    expect(element.querySelector('[role="status"]')?.textContent).toContain('Slot held for Sam Rivera');
  });

  it('shows Retry after a network failure, resends with the same key and hides it once answered', () => {
    const { fixture, http, fillAndSubmit, retryButton, element } = setup();

    fillAndSubmit();
    http.expectOne('/api/reservations').error(new ProgressEvent('error'));
    fixture.detectChanges();
    expect(retryButton()).toBeDefined();

    retryButton()?.click();
    const again = http.expectOne('/api/reservations');
    expect(again.request.headers.get('Idempotency-Key')).toBe('test-key-0001');
    again.flush(problem(409, 'slot_taken'), { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();

    expect(retryButton()).toBeUndefined();
    expect(element.querySelector('[role="status"]')?.textContent).toContain('taken by someone else');
  });
});
