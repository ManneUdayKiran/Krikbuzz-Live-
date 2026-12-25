export interface FrontendEnv {
  apiBaseUrl: string;
  wsPath: string;
  wsUrl?: string;
  wsReconnectInitialMs: number;
  wsReconnectMaxMs: number;
  authPasswordMinLength: number;
}
