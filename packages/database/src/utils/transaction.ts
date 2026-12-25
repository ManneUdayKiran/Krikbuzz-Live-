import { Prisma, type PrismaClient } from '@prisma/client';
import { prisma } from '../client.js';

export type DbClient = PrismaClient | Prisma.TransactionClient;

export interface TransactionOptions {
  maxWait?: number;
  timeout?: number;
  isolationLevel?: Prisma.TransactionIsolationLevel;
}

function isPrismaClient(client: DbClient): client is PrismaClient {
  return typeof (client as PrismaClient).$transaction === 'function';
}

export async function runInTransaction<T>(
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
  client: DbClient = prisma,
  options?: TransactionOptions,
): Promise<T> {
  if (!isPrismaClient(client)) {
    return fn(client);
  }
  return client.$transaction(fn, options);
}

export function getPrismaErrorCode(error: unknown): string | null {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return error.code;
  }
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === 'string' ? code : null;
  }
  return null;
}

export function getPostgresErrorCode(error: unknown): string | null {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    const meta = error.meta as { code?: unknown } | undefined;
    if (meta && typeof meta.code === 'string') {
      return meta.code;
    }
  }
  if (error instanceof Error) {
    const match = /\b(23505|23503|23514|22P02|P0001)\b/.exec(error.message);
    if (match?.[1]) {
      return match[1];
    }
  }
  return null;
}

export function isUniqueConstraintError(error: unknown): boolean {
  return getPrismaErrorCode(error) === 'P2002' || getPostgresErrorCode(error) === '23505';
}

export function isCheckConstraintError(error: unknown): boolean {
  if (getPostgresErrorCode(error) === '23514') {
    return true;
  }
  if (error instanceof Error && /violates check constraint/i.test(error.message)) {
    return true;
  }
  return false;
}

export function isForeignKeyError(error: unknown): boolean {
  return getPrismaErrorCode(error) === 'P2003' || getPostgresErrorCode(error) === '23503';
}
