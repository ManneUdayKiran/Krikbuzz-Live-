/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_WS_PATH?: string;
  readonly VITE_WS_RECONNECT_INITIAL_MS?: string;
  readonly VITE_WS_RECONNECT_MAX_MS?: string;
  readonly VITE_AUTH_PASSWORD_MIN_LENGTH?: string;
  readonly VITE_PWA_ENABLED?: string;
  readonly VITE_VOICE_ENABLED?: string;
  readonly VITE_DEFAULT_VOICE_LANGUAGE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
