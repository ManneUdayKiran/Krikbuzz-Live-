import crypto from 'node:crypto';

export class RefreshTokenService {
  public generateRawToken(): string {
    return crypto.randomBytes(32).toString('base64url');
  }

  public hashToken(rawToken: string): string {
    return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
  }

  public isPlausibleTokenFormat(rawToken: string): boolean {
    // 32 random bytes base64url encoded is 43 characters; accept reasonable opaque entropy bounds
    return typeof rawToken === 'string' && rawToken.length >= 32 && rawToken.length <= 256;
  }
}

export const refreshTokenService = new RefreshTokenService();
