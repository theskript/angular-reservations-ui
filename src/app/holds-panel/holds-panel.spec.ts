import { TestBed } from '@angular/core/testing';
import { Reservation, Resource } from '../core/models';
import { START, reservation } from '../testing/helpers';
import { HoldsPanelComponent } from './holds-panel';

const RESOURCES: Resource[] = [{ id: 'court-1', name: 'Court 1', kind: 'tennis_court' }];

function setup(holds: Reservation[], options: { now?: number; busy?: boolean; resources?: Resource[] } = {}) {
  const fixture = TestBed.createComponent(HoldsPanelComponent);
  fixture.componentRef.setInput('holds', holds);
  fixture.componentRef.setInput('resources', options.resources ?? RESOURCES);
  fixture.componentRef.setInput('now', options.now ?? START);
  fixture.componentRef.setInput('busy', options.busy ?? false);
  fixture.detectChanges();
  const element: HTMLElement = fixture.nativeElement;
  const button = (label: RegExp): HTMLButtonElement | undefined =>
    Array.from(element.querySelectorAll('button')).find((candidate) =>
      label.test(candidate.getAttribute('aria-label') ?? candidate.textContent ?? ''),
    );
  return { fixture, element, button };
}

describe('HoldsPanelComponent', () => {
  it('shows a message when there are no holds', () => {
    const { element } = setup([]);

    expect(element.textContent).toContain('You have no holds yet');
  });

  it('shows the slot, the resource name, the status and the time left', () => {
    const { element } = setup([reservation()]);

    expect(element.textContent).toContain('2030-06-15 09:00 to 10:00 UTC');
    expect(element.textContent).toContain('Court 1');
    expect(element.textContent).toContain('Held');
    expect(element.textContent).toContain('10:00 left');
  });

  it('updates the countdown when the clock moves', () => {
    const { fixture, element } = setup([reservation()]);

    fixture.componentRef.setInput('now', Date.parse('2030-06-14T12:09:30Z'));
    fixture.detectChanges();

    expect(element.textContent).toContain('0:30 left');
  });

  it('shows a hold past its time as expired and disables Confirm', () => {
    const { element, button } = setup([reservation()], { now: Date.parse('2030-06-14T12:11:00Z') });

    expect(element.textContent).toContain('Expired');
    expect(element.textContent).not.toContain('left');
    expect(button(/^Confirm/)?.disabled).toBe(true);
    expect(button(/^Remove/)).toBeDefined();
  });

  it('disables Confirm for a hold the service already reports as expired', () => {
    const { button } = setup([reservation({ status: 'expired' })]);

    expect(button(/^Confirm/)?.disabled).toBe(true);
  });

  it('emits the id when Confirm is pressed', () => {
    const { fixture, button } = setup([reservation()]);
    const ids: string[] = [];
    fixture.componentInstance.confirmHold.subscribe((id) => ids.push(id));

    button(/^Confirm hold for/)?.click();

    expect(ids).toEqual(['res-1']);
  });

  it('emits the id when Cancel is pressed on a hold', () => {
    const { fixture, button } = setup([reservation()]);
    const ids: string[] = [];
    fixture.componentInstance.cancelHold.subscribe((id) => ids.push(id));

    button(/^Cancel booking for/)?.click();

    expect(ids).toEqual(['res-1']);
  });

  it('offers Cancel but not Confirm for a confirmed reservation', () => {
    const { element, button } = setup([reservation({ status: 'confirmed', held_until: null })]);

    expect(element.textContent).toContain('Confirmed');
    expect(button(/^Cancel booking for/)).toBeDefined();
    expect(button(/^Confirm hold for/)).toBeUndefined();
  });

  it('offers only Remove for a cancelled reservation and emits its id', () => {
    const { fixture, button } = setup([reservation({ status: 'cancelled', held_until: null })]);
    const ids: string[] = [];
    fixture.componentInstance.dismissHold.subscribe((id) => ids.push(id));

    expect(button(/^Confirm hold for/)).toBeUndefined();
    expect(button(/^Cancel booking for/)).toBeUndefined();
    button(/^Remove/)?.click();

    expect(ids).toEqual(['res-1']);
  });

  it('disables Confirm and Cancel while a request is in flight', () => {
    const { button } = setup([reservation()], { busy: true });

    expect(button(/^Confirm hold for/)?.disabled).toBe(true);
    expect(button(/^Cancel booking for/)?.disabled).toBe(true);
  });

  it('falls back to the resource id when the resource is unknown', () => {
    const { element } = setup([reservation({ resource_id: 'court-9' })]);

    expect(element.textContent).toContain('court-9');
  });
});
