import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import * as webpush from 'web-push';
import { findMonorepoRoot } from '../config/loadEnv.js';

function main(): void {
  const rootDir = findMonorepoRoot(process.cwd());
  const envPath = path.join(rootDir, '.env');
  const writeEnv = process.argv.includes('--write-env');
  const defaultSubject = 'mailto:notifications@krikbuzz.local';

  let existingPublic = process.env['VAPID_PUBLIC_KEY']?.trim() ?? '';
  let existingPrivate = process.env['VAPID_PRIVATE_KEY']?.trim() ?? '';
  let existingSubject = process.env['VAPID_SUBJECT']?.trim() ?? '';

  if (fs.existsSync(envPath)) {
    const parsed = dotenv.parse(fs.readFileSync(envPath, 'utf8'));
    existingPublic = parsed['VAPID_PUBLIC_KEY']?.trim() || existingPublic;
    existingPrivate = parsed['VAPID_PRIVATE_KEY']?.trim() || existingPrivate;
    existingSubject = parsed['VAPID_SUBJECT']?.trim() || existingSubject;
  }

  if (existingPublic || existingPrivate) {
    console.error(
      'Refusing to overwrite existing VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY in .env or environment.',
    );
    console.error(
      'Remove existing keys manually only if you intend to invalidate existing push subscriptions.',
    );
    process.exitCode = 1;
    return;
  }

  const keys = webpush.generateVAPIDKeys();
  const subject = existingSubject || defaultSubject;

  if (writeEnv) {
    const block = [
      '',
      '# Generated Web Push VAPID keys (do not commit .env)',
      `VAPID_PUBLIC_KEY=${keys.publicKey}`,
      `VAPID_PRIVATE_KEY=${keys.privateKey}`,
      `VAPID_SUBJECT=${subject}`,
      '',
    ].join('\n');
    fs.appendFileSync(envPath, block, { encoding: 'utf8' });
    console.log(`Generated and saved VAPID keys to ignored ${envPath}.`);
    console.log(`Public key: ${keys.publicKey}`);
    return;
  }

  const localVapidPath = path.join(rootDir, '.env.vapid.local');
  if (fs.existsSync(localVapidPath)) {
    console.error(
      `Refusing to overwrite existing ${localVapidPath}. Copy values to .env or remove it first.`,
    );
    process.exitCode = 1;
    return;
  }

  fs.writeFileSync(
    localVapidPath,
    [
      '# Local Web Push VAPID credentials (ignored by Git — copy into .env)',
      `VAPID_PUBLIC_KEY=${keys.publicKey}`,
      `VAPID_PRIVATE_KEY=${keys.privateKey}`,
      `VAPID_SUBJECT=${subject}`,
      '',
    ].join('\n'),
    { encoding: 'utf8', mode: 0o600 },
  );

  console.log(`VAPID key pair generated and saved to git-ignored ${localVapidPath}.`);
  console.log(`VAPID_PUBLIC_KEY=${keys.publicKey}`);
  console.log('Add those three VAPID_* lines to your root .env and restart backend & worker.');
}

main();
