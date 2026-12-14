import { ChangeDetectionStrategy, Component } from '@angular/core';
import { BookingComponent } from './booking/booking';

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BookingComponent],
  styleUrl: './app.css',
  template: `
    <a class="skip-link" href="#main">Skip to booking</a>
    <header class="site-header">
      <h1>Alder Courts</h1>
      <p>Book a one-hour slot. Holds last a few minutes; confirm one to keep it.</p>
    </header>
    <main id="main" tabindex="-1">
      <app-booking />
    </main>
    <footer class="site-footer">
      <p>Alder Courts is an invented venue and this page is a demonstration. All names and data are invented.</p>
    </footer>
  `,
})
export class App {}
