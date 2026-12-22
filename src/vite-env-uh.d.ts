// Build-time switches. Written with dot access so Vite can replace them with constants and drop unused code.
interface ImportMetaEnv {
  /** "mock" (default, demo data in the browser) or "http" (real server on cPanel). */
  readonly VITE_API_MODE?: string;
  /** "true" shows one-click demo accounts on the login page of a real-server build. */
  readonly VITE_SHOW_DEMO_ACCOUNTS?: string;
}
