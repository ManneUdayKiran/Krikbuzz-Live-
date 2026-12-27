export type AuthBroadcastEvent = { type: 'LOGOUT' } | { type: 'LOGIN' };

const AUTH_CHANNEL_NAME = 'krikbuzz-auth';
let channel: BroadcastChannel | null = null;

function getChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') {
    return null;
  }
  if (!channel) {
    channel = new BroadcastChannel(AUTH_CHANNEL_NAME);
  }
  return channel;
}

export function publishAuthBroadcast(event: AuthBroadcastEvent): void {
  try {
    getChannel()?.postMessage(event);
  } catch {
    // Ignore cross-tab channel posting errors in restricted environments
  }
}

export function subscribeAuthBroadcast(handler: (event: AuthBroadcastEvent) => void): () => void {
  const ch = getChannel();
  if (!ch) {
    return () => undefined;
  }

  const listener = (message: MessageEvent<unknown>) => {
    const data = message.data;
    if (
      data &&
      typeof data === 'object' &&
      'type' in data &&
      (data.type === 'LOGOUT' || data.type === 'LOGIN')
    ) {
      handler(data as AuthBroadcastEvent);
    }
  };

  ch.addEventListener('message', listener);
  return () => {
    ch.removeEventListener('message', listener);
  };
}
