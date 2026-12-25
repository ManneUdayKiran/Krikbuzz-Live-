import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { userRoleSchema, type UserRole } from '@krikbuzz/shared';
import { getEnv } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

export interface AccessTokenInput {
  userId: string;
  role: UserRole;
  jti?: string;
}

export interface VerifiedAccessToken {
  sub: string;
  role: UserRole;
  jti: string;
  iss: string;
  aud: string;
  iat: number;
  exp: number;
}

export interface GeneratedAccessToken {
  token: string;
  jti: string;
  expiresAt: number;
}

export interface TokenServiceConfig {
  secret?: string;
  expiresIn: string;
  issuer: string;
  audience: string;
}

const DURATION_UNITS_SECONDS: Record<string, number> = {
  s: 1,
  m: 60,
  h: 3600,
  d: 86400,
};

export function parseDurationToSeconds(raw: string): number {
  const match = /^(\d+)(s|m|h|d)?$/i.exec(raw.trim());
  if (!match?.[1]) {
    throw new AppError(500, 'INTERNAL_SERVER_ERROR', 'Invalid JWT expiration configuration');
  }

  const amount = Number.parseInt(match[1], 10);
  const unit = (match[2] ?? 's').toLowerCase();
  const multiplier = DURATION_UNITS_SECONDS[unit];

  if (!Number.isSafeInteger(amount) || amount <= 0 || !multiplier) {
    throw new AppError(500, 'INTERNAL_SERVER_ERROR', 'Invalid JWT expiration duration');
  }

  return amount * multiplier;
}

export class TokenService {
  private readonly overrideConfig?: Partial<TokenServiceConfig>;

  constructor(overrideConfig?: Partial<TokenServiceConfig>) {
    this.overrideConfig = overrideConfig;
  }

  private getConfig(): {
    secret: string;
    expiresInSeconds: number;
    issuer: string;
    audience: string;
  } {
    const env = getEnv();
    const secret = this.overrideConfig?.secret ?? env.JWT_SECRET;
    const expiresIn = this.overrideConfig?.expiresIn ?? env.JWT_EXPIRES_IN;
    const issuer = this.overrideConfig?.issuer ?? env.JWT_ISSUER;
    const audience = this.overrideConfig?.audience ?? env.JWT_AUDIENCE;

    if (!secret || Buffer.byteLength(secret, 'utf8') < 32) {
      throw new AppError(
        503,
        'AUTH_SERVICE_UNAVAILABLE',
        'Authentication token service is not configured',
      );
    }

    return {
      secret,
      expiresInSeconds: parseDurationToSeconds(expiresIn),
      issuer,
      audience,
    };
  }

  public generateAccessToken(input: AccessTokenInput): GeneratedAccessToken {
    const config = this.getConfig();
    const jti = input.jti ?? crypto.randomUUID();

    const token = jwt.sign(
      {
        sub: input.userId,
        role: input.role,
        jti,
      },
      config.secret,
      {
        algorithm: 'HS256',
        expiresIn: config.expiresInSeconds,
        issuer: config.issuer,
        audience: config.audience,
      },
    );

    const decoded = jwt.decode(token) as { exp?: number } | null;
    const expiresAt =
      typeof decoded?.exp === 'number'
        ? decoded.exp
        : Math.floor(Date.now() / 1000) + config.expiresInSeconds;

    return { token, jti, expiresAt };
  }

  public verifyAccessToken(token: string): VerifiedAccessToken {
    const config = this.getConfig();

    if (!token || token.trim().length === 0) {
      throw new AppError(401, 'INVALID_TOKEN', 'Access token is missing');
    }

    let rawDecoded: string | jwt.JwtPayload;
    try {
      rawDecoded = jwt.verify(token, config.secret, {
        algorithms: ['HS256'],
        issuer: config.issuer,
        audience: config.audience,
      });
    } catch (error) {
      if (error instanceof jwt.TokenExpiredError) {
        throw new AppError(401, 'TOKEN_EXPIRED', 'Access token has expired');
      }
      throw new AppError(401, 'INVALID_TOKEN', 'Invalid access token');
    }

    if (typeof rawDecoded !== 'object' || rawDecoded === null) {
      throw new AppError(401, 'INVALID_TOKEN', 'Invalid access token payload');
    }

    const { sub, role, jti, iss, aud, iat, exp } = rawDecoded as Record<string, unknown>;
    const parsedRole = userRoleSchema.safeParse(role);

    if (
      typeof sub !== 'string' ||
      sub.length === 0 ||
      typeof jti !== 'string' ||
      jti.length === 0 ||
      typeof iss !== 'string' ||
      typeof aud !== 'string' ||
      typeof iat !== 'number' ||
      typeof exp !== 'number' ||
      !parsedRole.success
    ) {
      throw new AppError(401, 'INVALID_TOKEN', 'Access token is missing required claims');
    }

    return {
      sub,
      role: parsedRole.data,
      jti,
      iss,
      aud,
      iat,
      exp,
    };
  }

  public extractBearerToken(authorizationHeader?: string): string {
    if (!authorizationHeader) {
      throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required');
    }

    const match = /^Bearer\s+(\S+)$/.exec(authorizationHeader.trim());
    if (!match?.[1]) {
      throw new AppError(401, 'INVALID_TOKEN', 'Authorization header must use Bearer token');
    }

    return match[1];
  }
}

export const tokenService = new TokenService();
