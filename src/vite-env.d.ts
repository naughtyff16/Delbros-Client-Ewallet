/// <reference types="vite/client" />

// Browser settings from .env (see .env.example). VITE_* values are public — they end up in the bundle.
interface ImportMetaEnv {
  /** Portal API base URL, e.g. "/api/v1" or "https://api.example.com/api/v1"; empty = in-browser mock. app-config.json apiBaseUrl overrides it. */
  readonly VITE_API_BASE_URL?: string;
  /** When fetch sends the session cookie: "include" (default) or "same-origin". */
  readonly VITE_API_CREDENTIALS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
