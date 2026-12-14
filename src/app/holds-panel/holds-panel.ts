import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { Reservation, ReservationStatus, Resource } from '../core/models';
import { describeSlot, effectiveStatus, formatCountdown, remainingSeconds } from '../core/time';

interface HoldRow {
  reservation: Reservation;
  status: ReservationStatus;
  statusLabel: string;
  slot: string;
  resource: string;
  countdown: string | null;
}

const STATUS_LABELS: Record<ReservationStatus, string> = {
  held: 'Held',
  confirmed: 'Confirmed',
  cancelled: 'Cancelled',
  expired: 'Expired',
};

@Component({
  selector: 'app-holds-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './holds-panel.html',
})
export class HoldsPanelComponent {
  readonly holds = input.required<Reservation[]>();
  readonly resources = input<Resource[]>([]);
  readonly now = input.required<number>();
  readonly busy = input(false);
  readonly confirmHold = output<string>();
  readonly cancelHold = output<string>();
  readonly dismissHold = output<string>();

  protected readonly rows = computed<HoldRow[]>(() =>
    this.holds().map((reservation) => {
      const status = effectiveStatus(reservation, this.now());
      const resource = this.resources().find((candidate) => candidate.id === reservation.resource_id);
      return {
        reservation,
        status,
        statusLabel: STATUS_LABELS[status],
        slot: describeSlot(reservation),
        resource: resource?.name ?? reservation.resource_id,
        countdown: status === 'held' ? `${formatCountdown(remainingSeconds(reservation, this.now()))} left` : null,
      };
    }),
  );
}
