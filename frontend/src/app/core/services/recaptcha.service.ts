import { Injectable } from '@angular/core';
import { environment } from '../../../environments/environment';

interface RecaptchaRenderOptions {
  sitekey: string;
  callback: (token: string) => void;
  'expired-callback': () => void;
  'error-callback': () => void;
}

interface RecaptchaApi {
  ready: (callback: () => void) => void;
  render: (container: HTMLElement, options: RecaptchaRenderOptions) => number;
  reset: (widgetId: number) => void;
}

declare global {
  interface Window {
    grecaptcha?: RecaptchaApi;
  }
}

/**
 * Loads the reCAPTCHA v2 API once and renders an explicit widget per form.
 * Site key is public; the secret is verified server-side only.
 */
@Injectable({ providedIn: 'root' })
export class RecaptchaService {
  private scriptPromise: Promise<void> | null = null;

  render(
    container: HTMLElement,
    onToken: (token: string) => void,
    onExpire: () => void
  ): Promise<number> {
    return this.loadScript().then(
      () =>
        new Promise<number>(resolve => {
          window.grecaptcha!.ready(() => {
            const widgetId = window.grecaptcha!.render(container, {
              sitekey: environment.recaptchaSiteKey,
              callback: onToken,
              'expired-callback': onExpire,
              'error-callback': onExpire
            });
            resolve(widgetId);
          });
        })
    );
  }

  reset(widgetId: number): void {
    window.grecaptcha?.reset(widgetId);
  }

  private loadScript(): Promise<void> {
    if (window.grecaptcha?.ready) {
      return Promise.resolve();
    }
    if (!this.scriptPromise) {
      this.scriptPromise = new Promise<void>((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://www.google.com/recaptcha/api.js?render=explicit';
        script.async = true;
        script.defer = true;
        script.onload = () => resolve();
        script.onerror = () => {
          this.scriptPromise = null;
          reject(new Error('Failed to load reCAPTCHA API'));
        };
        document.head.appendChild(script);
      });
    }
    return this.scriptPromise;
  }
}
