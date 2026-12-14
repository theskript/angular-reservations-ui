import { DestroyRef, Injectable, Signal, inject, signal } from '@angular/core';

@Injectable({ providedIn: 'root', useFactory: () => new SystemClock() })
export abstract class Clock {
  abstract readonly now: Signal<number>;
}

export class SystemClock extends Clock {
  private readonly current = signal(Date.now());
  readonly now = this.current.asReadonly();

  constructor() {
    super();
    const timer = setInterval(() => this.current.set(Date.now()), 1000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }
}
