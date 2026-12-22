import type { Prisma } from '@prisma/client';
import { db } from './db';
import { HttpError } from './auth';

const key = 'websiteEditing';

export async function websiteEditingEnabled(client: Prisma.TransactionClient = db) {
  const current = await client.setting.findUnique({ where: { key }, select: { value: true } });
  return current ? current.value === true : true;
}

// Coordinate the switch with in-flight draft, publishing and photo writes.
async function lockEditing(tx: Prisma.TransactionClient) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(36303)`;
}

export async function requireWebsiteEditing(tx: Prisma.TransactionClient) {
  await lockEditing(tx);
  if (!(await websiteEditingEnabled(tx))) {
    throw new HttpError(403, 'Website editing is off. Enable it in Administration → Workspace settings.');
  }
}

export async function setWebsiteEditing(actor: string, enabled: boolean) {
  await db.$transaction(async (tx) => {
    await lockEditing(tx);
    await tx.setting.upsert({ where: { key }, create: { key, value: enabled }, update: { value: enabled } });
    const action = enabled ? 'WEBSITE_EDITING_ENABLED' : 'WEBSITE_EDITING_DISABLED';
    await tx.audit.create({ data: { actor, action, target: 'Website content and photos' } });
  });
}
