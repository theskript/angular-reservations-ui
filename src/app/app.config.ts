import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { httpProviders } from './core/http';

export const appConfig: ApplicationConfig = {
  providers: [provideBrowserGlobalErrorListeners(), ...httpProviders],
};
