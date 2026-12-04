/**
 * Konfigurasi environment development (code-server).
 *
 * `apiUrl` mengarah ke backend Go melalui code-server proxy di port 8081:
 *   /absproxy/8081/api/v1/auth/login  ->  code-server -> localhost:8081/api/v1/auth/login
 *
 * Semua request melalui code-server (same origin), tidak ada masalah CORS.
 * base href tetap "/absproxy/4200/" untuk frontend.
 */
export const environment = {
  production: false,
  apiUrl: '/absproxy/8081/api/v1',
  // Set false to temporarily bypass the widget. Requires a frontend rebuild.
  recaptchaEnabled: false,
  // Public reCAPTCHA v2 site key; safe to ship to the browser.
  recaptchaSiteKey: '6LfHmjQuAAAAAC5Oqe42-Q8Qs1NhLXqwcO1kB6kN'
};
