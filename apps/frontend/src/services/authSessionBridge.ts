export interface AuthInterceptorCallbacks {
  getAccessToken: () => string | null;
  onUnauthorized: (message: string) => void;
  onForbidden: (message: string) => void;
}

let callbacks: AuthInterceptorCallbacks = {
  getAccessToken: () => null,
  onUnauthorized: () => undefined,
  onForbidden: () => undefined,
};

export function registerAuthCallbacks(nextCallbacks: AuthInterceptorCallbacks): void {
  callbacks = nextCallbacks;
}

export function getAuthCallbacks(): AuthInterceptorCallbacks {
  return callbacks;
}
