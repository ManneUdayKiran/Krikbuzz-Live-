import { parseRealtimeMatchEvent, type RealtimeMatchEvent } from '@krikbuzz/shared';
import { getFrontendEnv } from '../utils/env';
import { buildMatchWebSocketUrl, computeReconnectDelayMs } from '../utils/reconnect';

export type ClientSocketLifecycleState =
  'IDLE' | 'CONNECTING' | 'CONNECTED' | 'RECONNECTING' | 'OFFLINE' | 'ERROR' | 'CLOSED';

export interface SocketStatusUpdate {
  state: ClientSocketLifecycleState;
  reconnectAttempt: number;
  reason?: string;
}

export interface MatchSocketListener {
  onEvent?: (event: RealtimeMatchEvent) => void;
  onStatusChange?: (update: SocketStatusUpdate) => void;
  onError?: (message: string) => void;
}

export type WebSocketConstructor = new (url: string) => WebSocket;

export interface MatchWebSocketClientOptions {
  WebSocketClass?: WebSocketConstructor;
  getSinceCursor?: () => number;
  initialReconnectDelayMs?: number;
  maxReconnectDelayMs?: number;
  randomFn?: () => number;
}

export class MatchWebSocketClient {
  private readonly WebSocketClass: WebSocketConstructor;
  private readonly getSinceCursor: () => number;
  private readonly initialReconnectDelayMs: number;
  private readonly maxReconnectDelayMs: number;
  private readonly randomFn: () => number;

  private readonly listeners = new Set<MatchSocketListener>();
  private socket: WebSocket | null = null;
  private matchId: string | null = null;
  private lastKnownSince = 0;
  private state: ClientSocketLifecycleState = 'IDLE';
  private generation = 0;
  private intentionalDisconnect = false;
  private reconnectAttempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private networkListenersAttached = false;

  private readonly handleOnline = (): void => {
    if (this.intentionalDisconnect || !this.matchId) {
      return;
    }
    this.reconnectAttempt = 0;
    this.reconnect();
  };

  private readonly handleOffline = (): void => {
    if (this.intentionalDisconnect || !this.matchId) {
      return;
    }
    this.clearReconnectTimer();
    this.generation += 1;
    this.closeActiveSocketOnly(1000, 'Browser offline');
    this.setState('OFFLINE', 'Browser offline; preserving latest score');
  };

  constructor(options: MatchWebSocketClientOptions = {}) {
    const env = getFrontendEnv();
    const DefaultWs =
      typeof WebSocket !== 'undefined' ? WebSocket : (null as unknown as WebSocketConstructor);

    this.WebSocketClass = options.WebSocketClass ?? DefaultWs;
    this.getSinceCursor = options.getSinceCursor ?? (() => this.lastKnownSince);
    this.initialReconnectDelayMs = options.initialReconnectDelayMs ?? env.wsReconnectInitialMs;
    this.maxReconnectDelayMs = options.maxReconnectDelayMs ?? env.wsReconnectMaxMs;
    this.randomFn = options.randomFn ?? Math.random;
  }

  public getConnectionState(): ClientSocketLifecycleState {
    return this.state;
  }

  public subscribe(listener: MatchSocketListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.unsubscribe(listener);
    };
  }

  public unsubscribe(listener: MatchSocketListener): void {
    this.listeners.delete(listener);
  }

  public connect(matchId: string, since: number): void {
    this.attachNetworkListeners();
    this.clearReconnectTimer();
    this.closeActiveSocketOnly(1000, 'Switching WebSocket connection');

    this.matchId = matchId;
    this.lastKnownSince = Math.max(0, since);
    this.intentionalDisconnect = false;
    this.reconnectAttempt = 0;

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.setState('OFFLINE', 'Browser is offline');
      return;
    }

    this.openSocket(this.lastKnownSince, false);
  }

  public reconnect(sinceOverride?: number): void {
    if (!this.matchId) {
      return;
    }
    this.attachNetworkListeners();
    this.clearReconnectTimer();
    this.closeActiveSocketOnly(1000, 'Reconnecting WebSocket');
    this.intentionalDisconnect = false;

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.setState('OFFLINE', 'Browser is offline');
      return;
    }

    const effectiveSince =
      sinceOverride !== undefined
        ? Math.max(0, sinceOverride)
        : Math.max(this.lastKnownSince, this.getSinceCursor());

    this.openSocket(effectiveSince, true);
  }

  public disconnect(): void {
    this.intentionalDisconnect = true;
    this.clearReconnectTimer();
    this.generation += 1;
    this.closeActiveSocketOnly(1000, 'Client disconnected');
    this.detachNetworkListeners();
    this.setState('CLOSED', 'Disconnected');
  }

  private openSocket(since: number, isRetry: boolean): void {
    if (!this.matchId || !this.WebSocketClass) {
      this.setState('ERROR', 'WebSocket API is unavailable in this environment');
      return;
    }

    this.generation += 1;
    const currentGen = this.generation;
    this.setState(isRetry ? 'RECONNECTING' : 'CONNECTING');

    const url = buildMatchWebSocketUrl(this.matchId, since);
    let ws: WebSocket;
    try {
      ws = new this.WebSocketClass(url);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to initialize WebSocket';
      this.emitError(msg);
      this.setState('ERROR', msg);
      this.scheduleReconnect();
      return;
    }

    this.socket = ws;

    ws.onopen = () => {
      if (currentGen !== this.generation || this.intentionalDisconnect) {
        return;
      }
      this.reconnectAttempt = 0;
      this.setState('CONNECTED');
    };

    ws.onmessage = (messageEvent: MessageEvent) => {
      if (currentGen !== this.generation || this.intentionalDisconnect) {
        return;
      }

      if (typeof messageEvent.data !== 'string') {
        return;
      }

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(messageEvent.data);
      } catch {
        return;
      }

      const event = parseRealtimeMatchEvent(parsedJson);
      if (!event) {
        return;
      }

      if (event.type === 'ball' && event.seq > this.lastKnownSince) {
        this.lastKnownSince = event.seq;
      }

      for (const listener of this.listeners) {
        listener.onEvent?.(event);
      }
    };

    ws.onerror = () => {
      if (currentGen !== this.generation || this.intentionalDisconnect) {
        return;
      }
      this.emitError('WebSocket connection encountered an error');
    };

    ws.onclose = (closeEvent: CloseEvent) => {
      if (currentGen !== this.generation) {
        return;
      }

      this.socket = null;
      if (this.intentionalDisconnect) {
        return;
      }

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        this.setState('OFFLINE', 'Connection lost while offline');
        return;
      }

      const reason = closeEvent.reason || 'Connection interrupted';
      this.setState('RECONNECTING', reason);
      this.scheduleReconnect();
    };
  }

  private scheduleReconnect(): void {
    if (this.intentionalDisconnect || this.reconnectTimer !== null || !this.matchId) {
      return;
    }

    const delayMs = computeReconnectDelayMs(
      this.reconnectAttempt,
      this.initialReconnectDelayMs,
      this.maxReconnectDelayMs,
      this.randomFn,
    );
    this.reconnectAttempt += 1;
    this.setState('RECONNECTING', `Reconnecting in ${Math.round(delayMs / 100) / 10}s...`);

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.intentionalDisconnect || !this.matchId) {
        return;
      }
      const nextSince = Math.max(this.lastKnownSince, this.getSinceCursor());
      this.openSocket(nextSince, true);
    }, delayMs);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private closeActiveSocketOnly(code: number, reason: string): void {
    const active = this.socket;
    this.socket = null;
    if (!active) {
      return;
    }
    try {
      active.onopen = null;
      active.onmessage = null;
      active.onerror = null;
      active.onclose = null;
      active.close(code, reason);
    } catch {
      // Ignore close errors on already-closed sockets
    }
  }

  private attachNetworkListeners(): void {
    if (this.networkListenersAttached || typeof window === 'undefined') {
      return;
    }
    this.networkListenersAttached = true;
    window.addEventListener('online', this.handleOnline);
    window.addEventListener('offline', this.handleOffline);
  }

  private detachNetworkListeners(): void {
    if (!this.networkListenersAttached || typeof window === 'undefined') {
      return;
    }
    this.networkListenersAttached = false;
    window.removeEventListener('online', this.handleOnline);
    window.removeEventListener('offline', this.handleOffline);
  }

  private setState(nextState: ClientSocketLifecycleState, reason?: string): void {
    this.state = nextState;
    for (const listener of this.listeners) {
      listener.onStatusChange?.({
        state: nextState,
        reconnectAttempt: this.reconnectAttempt,
        ...(reason ? { reason } : {}),
      });
    }
  }

  private emitError(message: string): void {
    for (const listener of this.listeners) {
      listener.onError?.(message);
    }
  }
}
