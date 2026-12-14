import { TestBed } from '@angular/core/testing';
import { Slot } from '../core/models';
import { slots } from '../testing/helpers';
import { SlotListComponent } from './slot-list';

const EARLY = Date.parse('2030-06-14T12:00:00Z');

function setup(list: Slot[], options: { now?: number; selected?: string | null } = {}) {
  const fixture = TestBed.createComponent(SlotListComponent);
  fixture.componentRef.setInput('slots', list);
  fixture.componentRef.setInput('now', options.now ?? EARLY);
  fixture.componentRef.setInput('selected', options.selected ?? null);
  fixture.detectChanges();
  const buttons = (): HTMLButtonElement[] => Array.from(fixture.nativeElement.querySelectorAll('button'));
  return { fixture, buttons };
}

describe('SlotListComponent', () => {
  it('renders a button per slot with its time and state', () => {
    const { buttons } = setup(slots());

    expect(buttons()).toHaveLength(10);
    expect(buttons()[0]?.textContent).toContain('08:00 to 09:00 UTC');
    expect(buttons()[0]?.textContent).toContain('Free');
  });

  it('disables held and confirmed slots and names their state in text', () => {
    const { buttons } = setup(slots(['free', 'held', 'confirmed']));

    expect(buttons()[0]?.disabled).toBe(false);
    expect(buttons()[1]?.disabled).toBe(true);
    expect(buttons()[1]?.textContent).toContain('Held');
    expect(buttons()[2]?.disabled).toBe(true);
    expect(buttons()[2]?.textContent).toContain('Confirmed');
  });

  it('disables slots that have started and labels them Past', () => {
    const { buttons } = setup(slots(), { now: Date.parse('2030-06-15T09:30:00Z') });

    expect(buttons()[0]?.disabled).toBe(true);
    expect(buttons()[1]?.disabled).toBe(true);
    expect(buttons()[1]?.textContent).toContain('Past');
    expect(buttons()[2]?.disabled).toBe(false);
  });

  it('emits the slot start when a free slot is clicked', () => {
    const { fixture, buttons } = setup(slots());
    const picked: string[] = [];
    fixture.componentInstance.pick.subscribe((start) => picked.push(start));

    buttons()[2]?.click();

    expect(picked).toEqual(['2030-06-15T10:00:00Z']);
  });

  it('does not emit when a disabled slot is clicked', () => {
    const { fixture, buttons } = setup(slots(['held']));
    const picked: string[] = [];
    fixture.componentInstance.pick.subscribe((start) => picked.push(start));

    buttons()[0]?.click();

    expect(picked).toEqual([]);
  });

  it('marks the selected slot with aria-pressed and the word Selected', () => {
    const { buttons } = setup(slots(), { selected: '2030-06-15T09:00:00Z' });

    expect(buttons()[1]?.getAttribute('aria-pressed')).toBe('true');
    expect(buttons()[1]?.textContent).toContain('Selected');
    expect(buttons()[0]?.getAttribute('aria-pressed')).toBe('false');
  });

  it('shows a message when there are no slots', () => {
    const { fixture, buttons } = setup([]);

    expect(buttons()).toHaveLength(0);
    expect(fixture.nativeElement.textContent).toContain('No slots to show.');
  });
});
