// Operator-only recovery tool. Never expose account data or encryption keys to the web app.
import { PrismaClient, Prisma } from '@prisma/client';
import { randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { gzipSync, gunzipSync } from 'node:zlib';

const tables = [
  'User',
  'Product',
  'ProductImage',
  'Package',
  'Order',
  'GuestPickup',
  'Booking',
  'Notification',
  'PickupSchedule',
  'BlockedDate',
  'Asset',
  'Allocation',
  'Audit',
  'SiteImage',
  'Setting',
  'Expense',
  'Closing',
  'Review',
  'PaymentRef',
];
const magic = Buffer.from('CULTIVA01');
const mode = process.argv[2],
  file = process.argv[3];
if (!file || !file.endsWith('.cultiva') || !['backup', 'restore'].includes(mode))
  throw Error('Supply backup or restore and a .cultiva path');
if (
  !/^[a-f0-9]{64}$/i.test(process.env.CULTIVA_BACKUP_KEY || '') ||
  process.env.CULTIVA_BACKUP_KEY === process.env.AUTH_ENCRYPTION_KEY
)
  throw Error('Set a separate 32-byte hexadecimal CULTIVA_BACKUP_KEY in the environment.');
const key = Buffer.from(process.env.CULTIVA_BACKUP_KEY, 'hex');
const url = mode === 'backup' ? process.env.DATABASE_URL : process.env.CULTIVA_RESTORE_URL;
if (!url || (mode === 'restore' && url === process.env.DATABASE_URL))
  throw Error('Use a new, migrated, unseeded database as CULTIVA_RESTORE_URL.');
const db = new PrismaClient({ datasources: { db: { url } } });
const transaction = { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 120000 };
const version = async (tx) =>
  (
    await tx.$queryRaw`SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name DESC LIMIT 1`
  )[0]?.migration_name;
try {
  if (mode === 'backup') {
    const data = await db.$transaction(async (tx) => {
      const rows = {};
      for (const name of tables) {
        const table = Prisma.raw('"' + name + '"');
        const [row] = await tx.$queryRaw`SELECT coalesce(json_agg(t)::text,'[]') AS payload FROM ${table} t`;
        rows[name] = row.payload;
      }
      return { migration: await version(tx), rows };
    }, transaction);
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(gzipSync(JSON.stringify(data))), cipher.final()]);
    await writeFile(file, Buffer.concat([magic, iv, cipher.getAuthTag(), encrypted]), { flag: 'wx', mode: 0o600 });
    console.log('Encrypted application backup written. Store the archive and its key separately.');
  } else {
    const buf = await readFile(file);
    if (!buf.subarray(0, magic.length).equals(magic)) throw Error('Unknown archive format');
    const i = magic.length;
    const decipher = createDecipheriv('aes-256-gcm', key, buf.subarray(i, i + 12));
    decipher.setAuthTag(buf.subarray(i + 12, i + 28));
    const data = JSON.parse(
      gunzipSync(Buffer.concat([decipher.update(buf.subarray(i + 28)), decipher.final()])).toString(),
    );
    await db.$transaction(async (tx) => {
      if (!data.migration || data.migration !== (await version(tx)))
        throw Error('Migration mismatch. Restore to the same schema revision.');
      for (const name of [...tables, 'GuestChallenge', 'Session', 'PasswordResetToken', 'Attempt']) {
        const table = Prisma.raw('"' + name + '"');
        await tx.$executeRaw`LOCK TABLE ${table} IN ACCESS EXCLUSIVE MODE NOWAIT`;
        // The pickup migration initializes all seven default weekdays before seeding.
        if (name === 'PickupSchedule') {
          if (
            (await tx.pickupSchedule.count({
              where: { enabled: true, opensAt: '08:00', closesAt: '18:00', capacity: 5 },
            })) !== 7
          )
            throw Error('Restore requires an empty destination.');
          await tx.pickupSchedule.deleteMany();
          continue;
        }
        if ((await tx.$queryRaw`SELECT 1 FROM ${table} LIMIT 1`).length)
          throw Error('Restore requires an empty destination.');
      }
      for (const name of tables) {
        if (typeof data.rows[name] !== 'string') throw Error('Incomplete archive.');
        const table = Prisma.raw('"' + name + '"');
        await tx.$executeRaw`INSERT INTO ${table} SELECT * FROM json_populate_recordset(NULL::${table},${data.rows[name]}::json)`;
      }
    }, transaction);
    console.log('Restored application records. Sessions, attempts and reset tokens were excluded.');
  }
} finally {
  await db.$disconnect();
}
