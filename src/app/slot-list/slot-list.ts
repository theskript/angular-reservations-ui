import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { Slot } from '../core/models';
import { slotLabel } from '../core/time';

interface SlotView {
  slot: Slot;
  label: string;
  state: string;
  pickable: boolean;
  selected: boolean;
}

@Component({
  selector: 'app-slot-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './slot-list.html',
})
export class SlotListComponent {
  readonly slots = input.required<Slot[]>();
  readonly selected = input<string | null>(null);
  readonly now = input.required<number>();
  readonly pick = output<string>();

  protected readonly views = computed<SlotView[]>(() =>
    this.slots().map((slot) => {
      const past = Date.parse(slot.start) <= this.now();
      const selected = slot.start === this.selected();
      const pickable = slot.status === 'free' && !past;
      return {
        slot,
        label: slotLabel(slot),
        state: selected ? 'Selected' : this.stateText(slot, past),
        pickable,
        selected,
      };
    }),
  );

  private stateText(slot: Slot, past: boolean): string {
    if (slot.status === 'free') {
      return past ? 'Past' : 'Free';
    }
    return slot.status === 'held' ? 'Held' : 'Confirmed';
  }
}
