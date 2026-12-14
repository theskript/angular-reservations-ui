import { InjectionToken } from '@angular/core';

export const NEW_KEY = new InjectionToken<() => string>('NEW_KEY', {
  providedIn: 'root',
  factory: () => () => crypto.randomUUID(),
});
