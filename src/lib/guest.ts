import { createHmac, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { headers } from 'next/headers';
import QRCode from 'qrcode';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { db } from './db';
import { HttpError, rateLimit, requireUser } from './auth';
import { hash } from './security';

const settingsKey = 'guestCheckout';
const policy = z.object({
  enabled: z.boolean(), allowCash: z.boolean(),
  maxPesos: z.number().int().min(1).max(100000),
  holdMinutes: z.number().int().min(5).max(60),
}).strict();
const defaults = { enabled: false, allowCash: false, maxPesos: 1000, holdMinutes: 15 };
const phone = z.string().trim().regex(/^09\d{9}$/, 'Use an 11-digit mobile number starting with 09.');
const token = z.string().uuid();
const proof = z.object({ phone, grant: token, tracking: token });
const active = { notIn: ['COMPLETED','CANCELLED'] };
function fail(status: number, message: string): never { throw new HttpError(status, message); }
function keyed(value: string) {
  const key = process.env.AUTH_ENCRYPTION_KEY;
  if (!key || !/^[a-f0-9]{64}$/i.test(key)) fail(503, 'Verification is unavailable.');
  return createHmac('sha256', Buffer.from(key, 'hex')).update('guest:' + value).digest('hex');
}
function pickupCode(id: string) { return keyed('pickup:' + id).slice(0, 10).toUpperCase(); }
export async function validatePickup(id: string, input?: string) {
  await rateLimit('pickup-code:' + id, 10, 300);
  if (!input || input.trim().toUpperCase() !== pickupCode(id)) fail(400, 'Check the guest pickup code.');
}

async function settings(client: Prisma.TransactionClient = db) {
  const row = await client.setting.findUnique({ where: { key: settingsKey } });
  const stored = policy.safeParse(row?.value);
  const config = stored.success ? stored.data : defaults;
  const sms = !!process.env.SEMAPHORE_API_KEY?.trim();
  const gcash = !!await client.siteImage.count({ where: { slot:'gcash' } });
  return { ...config, sms, gcash, available: config.enabled && sms && gcash };
}
export async function guestRead(path: string) {
  if (path === 'guest/settings') {
    await requireUser(['ADMIN']);
    return settings();
  }
  if (path === 'guest/options') {
    const { available, allowCash, maxPesos, holdMinutes } = await settings();
    return available ? { available, allowCash, maxPesos, holdMinutes } : { available: false };
  }
  fail(404, 'Unknown guest page.');
}

async function sendSMS(number: string, code: string) {
  const sender = process.env.SEMAPHORE_SENDERNAME?.trim();
  const body = new URLSearchParams({
    apikey: process.env.SEMAPHORE_API_KEY!.trim(), number, code,
    message: 'Your CULTIVA pickup verification code is {otp}. Valid for 5 minutes. Do not share this code.',
    ...(sender ? { sendername: sender } : {}),
  });
  try {
    const response = await fetch('https://api.semaphore.co/api/v4/otp', {
      method: 'POST', body, signal: AbortSignal.timeout(10000), redirect: 'error',
    });
    const [message] = await response.json();
    if (response.ok && message?.message_id && /^(pending|success|sent|queued)$/i.test(message.status)) return;
  } catch { /* Never log provider payloads, phone numbers or codes. */ }
  fail(503, 'Could not send the code. Try again in one minute or sign in.');
}

async function send(body: unknown) {
  const number = z.object({ phone }).parse(body).phone;
  const phoneKey = keyed('phone:' + number);
  const h = await headers();
  const source = h.get('x-real-ip') || h.get('x-forwarded-for')?.split(',').at(-1)?.trim() || 'unknown';
  await rateLimit('guest-ip:' + keyed(source), 15, 3600);
  await rateLimit('guest-wait:' + phoneKey, 1, 60);
  await rateLimit('guest-sms:' + phoneKey, 3, 900);
  await rateLimit('guest-sms-budget', 100, 3600);
  const challenge = randomUUID();
  const code = String(randomInt(100000, 1000000));
  // Only the latest challenge for this mobile can be verified.
  const data = { challenge, codeHash: keyed(challenge + ':' + code), expiresAt: new Date(Date.now()+300000), failures: 0, proofHash: null };
  await db.guestChallenge.upsert({ where: { phoneKey }, create: { phoneKey, ...data }, update: data });
  try { await sendSMS(number, code); }
  catch (error) { await db.guestChallenge.deleteMany({ where: { challenge } }); throw error; }
  return { challenge };
}

async function verify(body: unknown) {
  const { challenge, code, phone: number } = z.object({ challenge: token, code: z.string().regex(/^\d{6}$/), phone }).parse(body);
  const phoneKey = keyed('phone:' + number);
  const grant = randomUUID();
  const ok = await db.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${phoneKey}))`;
    const row = await tx.guestChallenge.findUnique({ where: { challenge } });
    if (!row || row.phoneKey !== phoneKey || row.proofHash || row.failures >= 5 || row.expiresAt <= new Date()) return false;
    const valid = timingSafeEqual(Buffer.from(row.codeHash), Buffer.from(keyed(challenge + ':' + code)));
    const updated = await tx.guestChallenge.updateMany({ where: { challenge, proofHash: null },
      data: valid ? { proofHash: hash(grant), expiresAt: new Date(Date.now()+600000) } : { failures: { increment: 1 } } });
    return valid && updated.count === 1;
  });
  if (!ok) fail(400, 'Invalid or expired code. Request a new code after five attempts.');
  return { grant };
}

// Consume the phone proof and reserve the pickup slot in the same transaction.
export async function reserveGuest(tx: Prisma.TransactionClient, body: unknown, total: number, method: string) {
  const { phone: number, grant, tracking } = proof.parse(body);
  const phoneKey = keyed('phone:' + number);
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${phoneKey}))`;
  const config = await settings(tx);
  if (!config.available) fail(409, 'Guest checkout is unavailable. Please sign in.');
  if (method === 'Cash' && !config.allowCash) fail(403, 'Guests must pay via GCash.');
  if (total <= 0 || total > config.maxPesos * 100) fail(400, 'This amount is outside the guest checkout limit.');
  const consumed = await tx.guestChallenge.deleteMany({ where: { phoneKey, proofHash: hash(grant), expiresAt: { gt: new Date() } } });
  if (!consumed.count) fail(403, 'Verify your mobile number again.');
  if (await tx.guestPickup.findFirst({ where: { phoneKey, order: { status: active } } }))
    fail(409, 'This number already has an active order. Use your tracking link or contact the shop.');
  return {
    isGuest: true,
    guestDeadline: method === 'GCash' ? new Date(Date.now()+config.holdMinutes*60000) : null,
    guestPickup: { create: { phoneKey, trackingHash: hash(tracking), holdMinutes: config.holdMinutes } },
  };
}

export async function guestAccess(body: unknown) {
  const { tracking } = z.object({ tracking: token }).parse(body);
  const row = await db.guestPickup.findUnique({ where: { trackingHash: hash(tracking) }, include: { order: true } });
  if (!row || !row.order.isGuest || Date.now()-row.order.createdAt.getTime() > 30*86400000) fail(404, 'Tracking link unavailable. Contact the shop.');
  return row;
}

export async function guestWrite(path: string, body: unknown) {
  if (path === 'guest/settings') {
    const admin = await requireUser(['ADMIN']);
    const data = policy.parse(body);
    const { sms, gcash } = await settings();
    if (data.enabled && !(sms && gcash)) fail(409, 'Set up SMS and GCash first.');
    await db.$transaction([
      db.setting.upsert({ where: { key: settingsKey }, create: { key: settingsKey, value: data }, update: { value: data } }),
      db.audit.create({ data: { actor: admin.id, action: 'GUEST_SETTINGS', target: JSON.stringify(data) } }),
    ]);
    return settings();
  }
  if (path === 'guest/track' || path === 'guest/recipient') {
    const { order, returnReason } = await guestAccess(body);
    const { id, total, paid, status, paymentChoice, pickupDate, pickupTime, items, guestDeadline } = order;
    if (path === 'guest/recipient') {
      if (paymentChoice !== 'GCash' || paid || status !== 'PENDING' || order.gcashReference) fail(409,'Check your order status.');
      const image = await db.siteImage.findUnique({ where: { slot:'gcash' } });
      if (!image) fail(409, 'Contact the shop before paying.');
      return { phone: image.phone, src: 'data:image/png;base64,' + Buffer.from(image.bytes).toString('base64') };
    }
    const code = status === 'READY' ? pickupCode(id) : null;
    return { id, total, paid, status, paymentChoice, pickupDate, pickupTime, items, guestDeadline,
      submitted: !!order.gcashReference, returnReason, code, qr: code ? await QRCode.toDataURL(code) : null };
  }
  if (!(await settings()).available) fail(403, 'Guest checkout is unavailable. Sign in to order.');
  if (path === 'guest/send') return send(body);
  if (path === 'guest/verify') return verify(body);
  fail(404,'Unknown guest action.');
}
