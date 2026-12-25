import argon2 from 'argon2';

export const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19456, // 19 MiB (OWASP minimum Argon2id recommendation)
  timeCost: 2,
  parallelism: 1,
} as const;

// Precomputed valid Argon2id hash used as a constant-work dummy check when a login email does not exist.
const DUMMY_ARGON2ID_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$K7xW4y9vB2nQ8pL1mR3sTw$Q8n7xK2mP5vL9zW4rT6yB1cN3jF8hD0sA2eG5kM7uP4';

export class PasswordService {
  public async hashPassword(password: string): Promise<string> {
    return argon2.hash(password, ARGON2_OPTIONS);
  }

  public async verifyPassword(storedHash: string, suppliedPassword: string): Promise<boolean> {
    if (!storedHash || !suppliedPassword) {
      return false;
    }

    try {
      return await argon2.verify(storedHash, suppliedPassword);
    } catch {
      // Malformed or unrecognized stored hashes fail safely instead of leaking parser errors.
      return false;
    }
  }

  public needsRehash(storedHash: string): boolean {
    if (!storedHash) {
      return false;
    }

    try {
      return argon2.needsRehash(storedHash, ARGON2_OPTIONS);
    } catch {
      return false;
    }
  }

  public async dummyVerify(suppliedPassword: string): Promise<void> {
    await this.verifyPassword(DUMMY_ARGON2ID_HASH, suppliedPassword);
  }
}

export const passwordService = new PasswordService();
