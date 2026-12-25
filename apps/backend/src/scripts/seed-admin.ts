import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createPrismaClient, type PrismaClient } from '@krikbuzz/database';
import { createSignupSchema } from '@krikbuzz/shared';
import { getEnv } from '../config/env.js';
import { logger } from '../config/logger.js';
import { passwordService, type PasswordService } from '../services/password.service.js';

export interface ProvisionAdminResult {
  status: 'created' | 'already_exists';
  userId: string;
  email: string;
}

export interface ProvisionAdminInput {
  name?: string;
  email?: string;
  password?: string;
  minPasswordLength?: number;
}

export async function provisionAdmin(
  client: PrismaClient,
  input: ProvisionAdminInput,
  passwords: PasswordService = passwordService,
): Promise<ProvisionAdminResult> {
  const adminSchema = createSignupSchema(input.minPasswordLength ?? 15);
  const parsed = adminSchema.safeParse({
    name: input.name,
    email: input.email,
    password: input.password,
  });

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'admin'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid administrator provisioning configuration: ${details}`);
  }

  const existing = await client.user.findFirst({
    where: {
      email: {
        equals: parsed.data.email,
        mode: 'insensitive',
      },
    },
    select: {
      id: true,
      email: true,
      role: true,
    },
  });

  if (existing) {
    if (existing.role !== 'ADMIN') {
      throw new Error(
        `Conflict: an existing FAN account (${existing.email}) uses this email. Refusing to silently promote a fan account.`,
      );
    }

    logger.info(
      { userId: existing.id, email: existing.email },
      'Admin provisioning skipped (already exists)',
    );
    return {
      status: 'already_exists',
      userId: existing.id,
      email: existing.email,
    };
  }

  const passwordHash = await passwords.hashPassword(parsed.data.password);
  const created = await client.user.create({
    data: {
      name: parsed.data.name,
      email: parsed.data.email,
      passwordHash,
      role: 'ADMIN',
      isActive: true,
    },
    select: {
      id: true,
      email: true,
    },
  });

  logger.info({ userId: created.id, email: created.email }, 'Admin provisioning completed');
  return {
    status: 'created',
    userId: created.id,
    email: created.email,
  };
}

async function main(): Promise<void> {
  const env = getEnv();
  if (!env.DATABASE_URL) {
    throw new Error('DATABASE_URL must be configured before provisioning an administrator');
  }

  const client = createPrismaClient(env.DATABASE_URL);
  try {
    const result = await provisionAdmin(client, {
      name: env.ADMIN_NAME,
      email: env.ADMIN_EMAIL,
      password: env.ADMIN_PASSWORD,
      minPasswordLength: env.AUTH_PASSWORD_MIN_LENGTH,
    });
    console.info(`Admin provisioning result: ${result.status} (${result.email})`);
  } finally {
    await client.$disconnect();
  }
}

const isDirectExecution =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectExecution) {
  main().catch((error: unknown) => {
    console.error(
      'Admin provisioning failed:',
      error instanceof Error ? error.message : 'Unknown error',
    );
    process.exit(1);
  });
}
