import { EnvironmentInjector, createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FakeClock, START } from '../testing/helpers';
import { Clock, SystemClock } from './clock';

describe('FakeClock', () => {
  it('can be set and advanced', () => {
    const clock = new FakeClock(START);

    clock.advance(5000);
    expect(clock.now()).toBe(START + 5000);

    clock.set(START);
    expect(clock.now()).toBe(START);
  });
});

describe('SystemClock', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('is the default Clock', () => {
    expect(TestBed.inject(Clock)).toBeInstanceOf(SystemClock);
  });

  it('reports the current time and ticks every second', () => {
    const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
    const clock = runInInjectionContext(injector, () => new SystemClock());
    const first = clock.now();

    vi.advanceTimersByTime(3000);

    expect(clock.now()).toBeGreaterThanOrEqual(first + 3000);
    injector.destroy();
  });

  it('stops ticking when its injector is destroyed', () => {
    const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
    const clock = runInInjectionContext(injector, () => new SystemClock());
    vi.advanceTimersByTime(1000);
    const before = clock.now();

    injector.destroy();
    vi.advanceTimersByTime(5000);

    expect(clock.now()).toBe(before);
  });
});
