export interface AuthInterceptorCallbacks {
  getAccessToken: () => string | null;
  refreshAccessToken: () => Promise<string | null>;
  onUnauthorized: (message: string) => void;
  onForbidden: (message: string) => void;
  onClearUserCaches?: () => void;
}

let callbacks: AuthInterceptorCallbacks = {
  getAccessToken: () => null,
  refreshAccessToken: async () => null,
  onUnauthorized: () => undefined,
  onForbidden: () => undefined,
  onClearUserCaches: () => undefined,
};

export function registerAuthCallbacks(nextCallbacks: AuthInterceptorCallbacks): void {
  callbacks = nextCallbacks;
}

export function getAuthCallbacks(): AuthInterceptorCallbacks {
  return callbacks;
}
