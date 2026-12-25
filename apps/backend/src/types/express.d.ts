import 'express';
import type { PublicUser } from '@krikbuzz/shared';

export interface RequestAuthContext {
  jti: string;
  exp: number;
}

declare module 'express-serve-static-core' {
  interface Request {
    requestId?: string;
    user?: PublicUser;
    auth?: RequestAuthContext;
  }
}
