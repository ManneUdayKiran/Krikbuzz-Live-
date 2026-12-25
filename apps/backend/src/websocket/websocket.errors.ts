import type { Duplex } from 'node:stream';

export class WebSocketUpgradeError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = 'WebSocketUpgradeError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

const HTTP_STATUS_TEXT: Record<number, string> = {
  400: 'Bad Request',
  403: 'Forbidden',
  404: 'Not Found',
  409: 'Conflict',
  503: 'Service Unavailable',
};

export function rejectWebSocketUpgrade(
  socket: Duplex,
  statusCode: number,
  code: string,
  message: string,
): void {
  const statusText = HTTP_STATUS_TEXT[statusCode] ?? 'Error';
  const body = JSON.stringify({
    error: {
      code,
      message,
    },
  });

  if (!socket.destroyed && socket.writable) {
    const response =
      `HTTP/1.1 ${statusCode} ${statusText}\r\n` +
      'Content-Type: application/json; charset=utf-8\r\n' +
      `Content-Length: ${Buffer.byteLength(body, 'utf8')}\r\n` +
      'Connection: close\r\n' +
      '\r\n' +
      body;
    socket.write(response);
  }
  socket.destroy();
}
