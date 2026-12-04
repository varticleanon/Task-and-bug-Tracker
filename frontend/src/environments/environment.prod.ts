/**
 * Konfigurasi environment produksi.
 *
 * Produksi disajikan via nginx (Docker Compose) yang mem-proxy
 * "/api/v1/*" ke backend Go di port 8080, jadi apiUrl tetap relatif
 * tanpa prefix /absproxy (hanya berlaku di dev code-server).
 */
export const environment = {
  production: true,
  apiUrl: '/api/v1',
  // Set false to temporarily bypass the widget. Requires a frontend rebuild.
  recaptchaEnabled: false,
  // Public reCAPTCHA v2 site key; safe to ship to the browser.
  recaptchaSiteKey: '6LfHmjQuAAAAAC5Oqe42-Q8Qs1NhLXqwcO1kB6kN'
};
