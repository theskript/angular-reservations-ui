import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { BookingStore, NoticeKind } from '../core/booking.store';
import { isoDate } from '../core/time';
import { HoldFormComponent } from '../hold-form/hold-form';
import { HoldsPanelComponent } from '../holds-panel/holds-panel';
import { SlotListComponent } from '../slot-list/slot-list';

const NOTICE_LABELS: Record<NoticeKind, string> = {
  success: 'Done',
  error: 'Problem',
  info: 'Note',
};

@Component({
  selector: 'app-booking',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SlotListComponent, HoldFormComponent, HoldsPanelComponent],
  templateUrl: './booking.html',
})
export class BookingComponent {
  protected readonly store = inject(BookingStore);
  protected readonly today = computed(() => isoDate(this.store.now()));
  protected readonly noticeLabel = computed(() => NOTICE_LABELS[this.store.notice().kind]);

  constructor() {
    this.store.start();
  }

  protected onResource(event: Event): void {
    this.store.setResource((event.target as HTMLSelectElement).value);
  }

  protected onDate(event: Event): void {
    this.store.setDate((event.target as HTMLInputElement).value);
  }
}
