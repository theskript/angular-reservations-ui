import { TestBed } from '@angular/core/testing';
import { HoldRequest } from '../core/booking.store';
import { HoldFormComponent, NO_SLOT_MESSAGE } from './hold-form';

const SLOT = '2030-06-15 09:00 to 10:00 UTC';

function setup(options: { slotLabel?: string | null; busy?: boolean } = {}) {
  const fixture = TestBed.createComponent(HoldFormComponent);
  fixture.componentRef.setInput('slotLabel', options.slotLabel === undefined ? SLOT : options.slotLabel);
  fixture.componentRef.setInput('busy', options.busy ?? false);
  fixture.detectChanges();
  const element: HTMLElement = fixture.nativeElement;
  const emitted: HoldRequest[] = [];
  fixture.componentInstance.holdRequested.subscribe((request) => emitted.push(request));

  const field = (id: string): HTMLInputElement => element.querySelector<HTMLInputElement>(`#${id}`) as HTMLInputElement;
  const type = (id: string, value: string): void => {
    const input = field(id);
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const submit = (): void => {
    element.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    fixture.detectChanges();
  };
  return { fixture, element, emitted, field, type, submit };
}

describe('HoldFormComponent', () => {
  it('shows no errors before anything is submitted', () => {
    const { element } = setup();

    expect(element.querySelector('.error')).toBeNull();
    expect(element.querySelector('[role="alert"]')).toBeNull();
  });

  it('shows the selected slot, or says none is selected', () => {
    const { element } = setup();
    expect(element.textContent).toContain(`Selected slot: ${SLOT}`);

    const empty = setup({ slotLabel: null });
    expect(empty.element.textContent).toContain('No slot selected yet.');
  });

  it('announces a summary of every problem when an empty form is submitted', () => {
    const { element, submit, emitted } = setup({ slotLabel: null });

    submit();

    const alert = element.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('Please fix 3 problems');
    expect(alert?.textContent).toContain('Enter your name.');
    expect(alert?.textContent).toContain('Enter your email address.');
    expect(alert?.textContent).toContain(NO_SLOT_MESSAGE);
    expect(emitted).toEqual([]);
  });

  it('ties each inline error to its field with aria-invalid and aria-describedby', () => {
    const { element, field, submit } = setup();

    submit();

    expect(field('hold-name').getAttribute('aria-invalid')).toBe('true');
    expect(field('hold-name').getAttribute('aria-describedby')).toBe('hold-name-error');
    expect(element.querySelector('#hold-name-error')?.textContent).toContain('Enter your name.');
    expect(field('hold-email').getAttribute('aria-invalid')).toBe('true');
    expect(element.querySelector('#hold-email-error')?.textContent).toContain('Enter your email address.');
  });

  it('keeps the email hint in aria-describedby next to the error', () => {
    const { field, submit } = setup();

    expect(field('hold-email').getAttribute('aria-describedby')).toBe('hold-email-hint');
    submit();

    expect(field('hold-email').getAttribute('aria-describedby')).toBe('hold-email-hint hold-email-error');
  });

  it('moves focus to the first invalid field', () => {
    const { field, type, submit } = setup();

    submit();
    expect(document.activeElement).toBe(field('hold-name'));

    type('hold-name', 'Sam Rivera');
    submit();
    expect(document.activeElement).toBe(field('hold-email'));
  });

  it('rejects an email without a domain', () => {
    const { element, type, submit, emitted } = setup();
    type('hold-name', 'Sam Rivera');
    type('hold-email', 'not-an-email');

    submit();

    expect(element.querySelector('#hold-email-error')?.textContent).toContain('Enter an email address like name@example.com.');
    expect(emitted).toEqual([]);
  });

  it('rejects a name that is too short', () => {
    const { element, type, submit } = setup();
    type('hold-name', 'S');

    submit();

    expect(element.querySelector('#hold-name-error')?.textContent).toContain('at least 2 characters');
  });

  it('rejects a name that is only spaces', () => {
    const { element, type, submit } = setup();
    type('hold-name', '    ');

    submit();

    expect(element.querySelector('#hold-name-error')?.textContent).toContain('Enter your name.');
  });

  it('rejects an email longer than the reference limit', () => {
    const { element, type, submit } = setup();
    type('hold-name', 'Sam Rivera');
    type('hold-email', `${'a'.repeat(60)}@example.com`);

    submit();

    expect(element.querySelector('#hold-email-error')?.textContent).toContain('64 characters or fewer');
  });

  it('emits the details when the form is valid and a slot is selected', () => {
    const { element, type, submit, emitted } = setup();
    type('hold-name', 'Sam Rivera');
    type('hold-email', 'sam@example.com');

    submit();

    expect(emitted).toEqual([{ name: 'Sam Rivera', email: 'sam@example.com' }]);
    expect(element.querySelector('[role="alert"]')).toBeNull();
  });

  it('does not emit and names the missing slot when details are valid but no slot is selected', () => {
    const { element, type, submit, emitted } = setup({ slotLabel: null });
    type('hold-name', 'Sam Rivera');
    type('hold-email', 'sam@example.com');

    submit();

    expect(emitted).toEqual([]);
    expect(element.querySelector('[role="alert"]')?.textContent).toContain('Please fix 1 problem');
    expect(element.querySelector('[role="alert"]')?.textContent).toContain(NO_SLOT_MESSAGE);
  });

  it('removes a field error once the value is corrected', () => {
    const { element, type, submit } = setup();
    submit();
    expect(element.querySelector('#hold-name-error')).not.toBeNull();

    type('hold-name', 'Sam Rivera');

    expect(element.querySelector('#hold-name-error')).toBeNull();
  });

  it('shows an error from the service on the email field', () => {
    const { fixture, element, field } = setup();

    fixture.componentRef.setInput('serverErrors', { email: 'body.customer_ref: too long' });
    fixture.detectChanges();

    expect(element.querySelector('#hold-email-error')?.textContent).toContain('body.customer_ref: too long');
    expect(field('hold-email').getAttribute('aria-invalid')).toBe('true');
  });

  it('disables the submit button while a request is in flight', () => {
    const { element } = setup({ busy: true });

    expect(element.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true);
  });
});
