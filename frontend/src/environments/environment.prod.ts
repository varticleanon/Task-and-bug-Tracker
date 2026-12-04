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
  // reCAPTCHA v2 widget aktif. Set false hanya untuk bypass lokal sementara.
  recaptchaEnabled: true,
  // Public reCAPTCHA v2 site key; safe to ship to the browser.
  recaptchaSiteKey: '6LfHmjQuAAAAAC5Oqe42-Q8Qs1NhLXqwcO1kB6kN'
};
