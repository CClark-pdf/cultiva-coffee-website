import { z } from 'zod';
import { requireWebsiteEditing, setWebsiteEditing, websiteEditingEnabled } from './website-editing';
import { currentSession } from './auth';
import { pairings, reviewModel } from './intelligence';
import { db } from './db';
import { Prisma } from '@prisma/client';
import { HttpError, requireUser, rateLimit } from './auth';
import { defaults, permissions, forecast, offsetDay, type Content, type Offer } from './shop';
import { todayManila, validDate, reservedStatuses } from './rules';
import { recoveryReady, updatesReady } from './mail';
const fail = (message: string, status = 400): never => {
  throw new HttpError(status, message);
};
const day = z.string().refine(validDate, 'Enter a valid date.');
const id = z.string().min(1).max(120);
const amount = z.number().int().min(0).max(100000000);
const schema = z
  .object({
    ...Object.fromEntries(Object.keys(defaults).map((k) => [k, z.string().trim().max(2400)])),
    policy: z.string().trim().min(1).max(2400),
    brand: z.string().trim().min(1).max(42),
    headline: z.string().trim().min(1).max(130),
    prepMinutes: z.number().int().min(1).max(240),
    extraRate: amount,
    earnEvery: z.number().int().min(0).max(10000),
  })
  .catchall(z.string().max(2400));
async function setting<T>(key: string, fallback: T) {
  const row = await db.setting.findUnique({ where: { key } });
  return row ? (row.value as T) : fallback;
}
export async function shopContent() {
  return { ...defaults, ...(await setting<Partial<Content>>('live', {})) };
}
export const offers = () => setting<Offer[]>('offers', []);
export const staffAccess = () => setting<string[]>('access', [...permissions]);
export async function enforce(role: string, cap: string) {
  if (role === 'STAFF' && !(await staffAccess()).includes(cap)) fail('This action is disabled for Staff.', 403);
}
export async function saveSetting(actor: string, key: string, value: Prisma.InputJsonValue) {
  await db.$transaction([
    db.setting.upsert({ where: { key }, create: { key, value }, update: { value } }),
    db.audit.create({ data: { actor, action: 'UPDATED_' + key.toUpperCase(), target: key } }),
  ]);
}
const ops = ['STAFF', 'ADMIN'];
const admin = ['ADMIN'];
type Line = { id: string; name: string; qty: number; price: number };
type Pay = { method: string; amount: number; by: string; actorId?: string; at: string; reference: string };
export async function ledger(from: string, to: string, actor?: string, client: Prisma.TransactionClient = db) {
  const start = new Date(from + 'T00:00:00+08:00'),
    end = new Date(offsetDay(to, 1) + 'T00:00:00+08:00');
  const rows = await client.$queryRaw<{ id: string; kind: string; entry: Pay }[]>`
 SELECT id,kind,entry FROM (SELECT id,'Order' kind,payments FROM "Order" WHERE "createdAt"<${end}
 UNION ALL SELECT id,'Rental' kind,payments FROM "Booking" WHERE "createdAt"<${end}) p
 CROSS JOIN LATERAL jsonb_array_elements(p.payments) entry
 WHERE (entry->>'at')::timestamptz>=${start} AND (entry->>'at')::timestamptz<${end} ORDER BY entry->>'at' DESC`;
  const entries = rows.filter((r) => !actor || (r.entry.actorId || r.entry.by) === actor);
  const sum = (fn: (e: Pay) => boolean) => entries.reduce((a, r) => a + (fn(r.entry) ? r.entry.amount : 0), 0);
  return {
    cash: sum((e) => e.method === 'Cash'),
    gcash: sum((e) => e.method === 'GCash'),
    bank: sum((e) => e.method === 'Bank transfer'),
    refunds: -sum((e) => e.amount < 0),
    collected: sum(() => true),
    entries,
  };
}
function range(params: URLSearchParams) {
  const from = day.parse(params.get('from') || todayManila()),
    to = day.parse(params.get('to') || todayManila());
  if (from > to || to > todayManila() || to > offsetDay(from, 365)) fail('Choose up to 366 days ending by today.');
  return { from, to };
}
export async function reports(from: string, to: string) {
  const start = new Date(from + 'T00:00:00+08:00'),
    end = new Date(offsetDay(to, 1) + 'T00:00:00+08:00');
  const previousStart = new Date(start.getTime() - (end.getTime() - start.getTime()));
  const [money, expenses, orders, bookings, reviews, history, products, prior, previous, training] = await Promise.all([
    ledger(from, to),
    db.expense.findMany({ where: { date: { gte: from, lte: to } }, orderBy: { date: 'desc' } }),
    db.order.findMany({
      where: { status: 'COMPLETED', createdAt: { gte: start, lt: end } },
      select: { total: true, paid: true, userId: true, items: true, createdAt: true },
    }),
    db.booking.findMany({
      where: { eventDate: { gte: from, lte: to } },
      select: { packageName: true, status: true, total: true, paid: true },
    }),
    db.review.findMany({ where: { createdAt: { gte: start, lt: end } }, orderBy: { createdAt: 'desc' } }),
    db.order.findMany({
      where: { status: 'COMPLETED', createdAt: { gte: new Date(offsetDay(todayManila(), -70) + 'T00:00:00+08:00') } },
      select: { createdAt: true, total: true },
    }),
    db.product.findMany({ select: { id: true, name: true } }),
    db.order.findMany({
      where: { createdAt: { lt: start }, status: 'COMPLETED', userId: { not: null } },
      distinct: ['userId'],
      select: { userId: true },
    }),
    db.order.aggregate({
      where: { createdAt: { gte: previousStart, lt: start }, status: 'COMPLETED' },
      _sum: { total: true },
    }),
    db.review.findMany({
      where: { createdAt: { lt: start }, comment: { not: '' } },
      select: { stars: true, comment: true },
      orderBy: { createdAt: 'desc' },
      take: 3000,
    }),
  ]);
  const classifier = reviewModel(training);
  const past = new Set(prior.map((x) => x.userId)),
    customers = new Map<string, number>(),
    units = new Map<string, number>(),
    pairs = new Map<string, number>(),
    packages = new Map<string, number>();
  const daily: Record<string, number> = {},
    series: Record<string, number> = {};
  for (const o of history) {
    const d = todayManila(o.createdAt);
    daily[d] = (daily[d] || 0) + o.total;
  }
  for (const o of orders) {
    const date = todayManila(o.createdAt);
    series[date] = (series[date] || 0) + o.total;
    if (o.userId) customers.set(o.userId, (customers.get(o.userId) || 0) + 1);
    const lines = o.items as Line[];
    for (const l of lines) units.set(l.id, (units.get(l.id) || 0) + l.qty);
    const names = [...new Set(lines.map((i) => i.name))].sort();
    names.forEach((a, i) =>
      names.slice(i + 1).forEach((b) => {
        const key = a + ' + ' + b;
        pairs.set(key, (pairs.get(key) || 0) + 1);
      }),
    );
  }
  for (const b of bookings)
    if (reservedStatuses.includes(b.status)) packages.set(b.packageName, (packages.get(b.packageName) || 0) + 1);
  const ranking = products.map((p) => ({ ...p, units: units.get(p.id) || 0 })).sort((a, b) => b.units - a.units);
  const returning = [...customers.keys()].filter((id) => past.has(id)).length;
  const cost = expenses.reduce((n, e) => n + e.amount, 0),
    sales = orders.reduce((n, o) => n + o.total, 0),
    rental = bookings.reduce((n, b) => n + (b.status === 'COMPLETED' ? b.total : 0), 0);
  const net =
    orders.reduce((n, o) => n + o.paid, 0) +
    bookings.reduce((n, b) => n + (b.status === 'COMPLETED' ? b.paid : 0), 0) -
    cost;
  return {
    ...money,
    expenses,
    cost,
    sales,
    rental,
    series,
    net,
    previousSales: previous._sum.total || 0,
    textModel: !!classifier,
    orderCount: orders.length,
    previousCustomers: past.size,
    returning,
    newCustomers: customers.size - returning,
    repeat: [...customers.values()].filter((x) => x > 1).length,
    bookingCount: bookings.length,
    confirmed: bookings.filter((b) => reservedStatuses.includes(b.status)).length,
    cancelled: bookings.filter((b) => b.status === 'CANCELLED').length,
    packages: [...packages].sort((a, b) => b[1] - a[1]),
    ranking,
    pairs: [...pairs].sort((a, b) => b[1] - a[1]).slice(0, 5),
    prediction: forecast(daily, todayManila()),
    reviews: reviews.map((r) => ({
      ...r,
      sentiment: classifier?.(r.comment) || null,
      product: products.find((p) => p.id === r.productId)?.name || 'Archived item',
    })),
  };
}
// The owner landing page uses small aggregates, independent of the detailed reports.
export async function dashboardSummary() {
  const today = todayManila();
  const start = new Date(offsetDay(today, -6) + 'T00:00:00+08:00');
  const end = new Date(offsetDay(today, 1) + 'T00:00:00+08:00');
  const upcoming = { eventDate: { gte: today }, status: { in: ['CONFIRMED', 'PREPARING', 'READY', 'ONGOING'] } };
  const orderCounts = db.order.groupBy({ by: ['status'], where: { status: { in: ['PENDING','ACCEPTED','PREPARING','READY'] } }, _count: true });
  const [sales, active, requests, transfers, events, next, held] = await db.$transaction([
    db.order.findMany({
      where: { status: 'COMPLETED', createdAt: { gte: start, lt: end } },
      select: { total: true, createdAt: true },
    }),
    orderCounts,
    db.booking.count({ where: { status: 'PENDING' } }),
    db.order.count({ where: { gcashReference: { not: null }, paid: 0, status: { notIn: ['CANCELLED','COMPLETED'] } } }),
    db.booking.count({ where: upcoming }),
    db.booking.findFirst({ where: upcoming, orderBy: { eventDate: 'asc' }, select: { eventDate: true, eventTime: true } }),
    db.order.count({ where: { isGuest: true, status: "PENDING", paymentChoice: "GCash", paid: { lt: db.order.fields.total } } }),
  ]);
  const week = Array.from({ length: 7 }, (_, i) => ({ date: offsetDay(today, i - 6), amount: 0, orders: 0 }));
  for (const sale of sales) {
    const bucket = week.find((d) => d.date === todayManila(sale.createdAt));
    if (bucket) {
      bucket.amount += sale.total;
      bucket.orders++;
    }
  }
  return {
    week, events, next, requests, transfers,
    active: active.reduce((total, item) => total + item._count, 0),
    pending: Math.max(0, (active.find((item) => item.status === 'PENDING')?._count || 0) - held),
    ready: active.find((item) => item.status === 'READY')?._count || 0,
  };
}

export async function extraRead(path: string, params: URLSearchParams) {
  if (path === 'shop/pairs') {
    const orders = await db.order.findMany({
      where: { status: 'COMPLETED' },
      orderBy: { createdAt: 'desc' },
      select: { items: true },
      take: 1000,
    });
    return pairings(orders.map((o) => (o.items as Line[]).map((i) => i.id)));
  }
  if (path === 'shop/public')
    return {
      content: await shopContent(),
      offers: (await offers()).filter((o) => o.end >= todayManila()),
      ratings: await db.review.groupBy({ by: ['productId'], _avg: { stars: true }, _count: true }),
    };
  const u = await requireUser();
  if (path === 'shop/me')
    return {
      sessions: await db.session.count({ where: { userId: u.id, expiresAt: { gt: new Date() }, verified: true } }),
      ...(u.role === 'ADMIN' ? { websiteEditing: await websiteEditingEnabled() } : {}),
      points: u.points,
      favorites: u.favorites,
      access: u.role === 'ADMIN' ? [...permissions] : u.role === 'STAFF' ? await staffAccess() : [],
      reviews: await db.review.findMany({ where: { userId: u.id }, select: { orderId: true, productId: true } }),
    };
  if (path === 'shop/closing' || path === 'shop/shift') {
    await requireUser(ops);
    const { from, to } = range(params);
    const own = path === 'shop/shift';
    if (!own) await enforce(u.role, 'Closing');
    return {
      ...(await ledger(from, to, own ? u.id : undefined)),
      closing: own ? null : await db.closing.findUnique({ where: { date: from } }),
    };
  }
  await requireUser(admin);
  if (path === 'shop/dashboard') return dashboardSummary();
  if (path === 'shop/cms')
    return {
      live: await shopContent(),
      draft: await setting('draft', null),
      previous: await setting('previous', null),
      offers: await offers(),
      access: await staffAccess(),
    };
  if (path === 'shop/reports') {
    const { from, to } = range(params);
    return reports(from, to);
  }
  if (path === 'shop/logs') {
    const [rows, users] = await Promise.all([
      db.audit.findMany({ orderBy: { createdAt: 'desc' }, take: 500 }),
      db.user.findMany({ select: { id: true, name: true } }),
    ]);
    return {
      rows: rows.map((x) => ({ ...x, actor: users.find((u) => u.id === x.actor)?.name || x.actor })),
      email: updatesReady(),
      recovery: recoveryReady(),
      database: 'Connected',
    };
  }
  if (path === 'shop/customers')
    return {
      rows: await db.user.findMany({
        where: { role: 'CUSTOMER' },
        select: {
          name: true,
          email: true,
          points: true,
          active: true,
          orders: { select: { id: true, total: true, status: true, createdAt: true }, orderBy: { createdAt: 'desc' } },
        },
      }),
    };
  fail('Unknown report.', 404);
}

export async function extraWrite(path: string, b: unknown) {
  const u = await requireUser();
  const log = (action: string, target: string) => ({ actor: u.id, action, target });
  if (path === 'shop/signout-others') {
    const s = await currentSession();
    if (!s || s.userId !== u.id) throw new HttpError(401, 'Sign in again.');
    await db.$transaction([
      db.session.deleteMany({ where: { userId: u.id, id: { not: s.id } } }),
      db.audit.create({ data: log('SIGNED_OUT_OTHER_DEVICES', u.id) }),
    ]);
    return { ok: true };
  }
  if (path === 'shop/favorites') {
    const { ids } = z.object({ ids: z.array(id).max(300) }).parse(b);
    await db.user.update({ where: { id: u.id }, data: { favorites: [...new Set(ids)] } });
    return { ok: true };
  }
  if (path === 'shop/review') {
    await requireUser(['CUSTOMER']);
    const d = z
      .object({
        orderId: id,
        productId: id,
        stars: z.number().int().min(1).max(5),
        comment: z.string().trim().max(600),
      })
      .parse(b);
    const o = await db.order.findFirst({ where: { id: d.orderId, userId: u.id, status: 'COMPLETED' } });
    if (!o || !(o.items as Line[]).some((i) => i.id === d.productId))
      fail('Review a product in your completed orders.', 403);
    await db.review.create({ data: { ...d, userId: u.id } });
    return { ok: true };
  }
  if (path === 'shop/reschedule') {
    const d = z.object({ id, date: day, time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/) }).parse(b);
    if (new Date(d.date + 'T' + d.time + ':00+08:00').getTime() <= Date.now()) fail('Choose a future time.');
    await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(921773)`;
      const bk = await tx.booking.findUniqueOrThrow({ where: { id: d.id } });
      if (
        !['PENDING', 'CONFIRMED'].includes(bk.status) ||
        (u.role !== 'ADMIN' && !(u.role === 'CUSTOMER' && bk.userId === u.id && bk.status === 'PENDING'))
      )
        fail('Only Admin can move confirmed bookings.', 403);
      if (
        (await tx.blockedDate.findUnique({ where: { date: d.date } })) ||
        (await tx.booking.findFirst({
          where: {
            id: { not: d.id },
            eventDate: d.date,
            OR: [{ status: { in: reservedStatuses } }, { status: 'PENDING', userId: bk.userId }],
          },
        }))
      )
        fail('Choose another date. This date is unavailable.', 409);
      await tx.booking.update({ where: { id: d.id }, data: { eventDate: d.date, eventTime: d.time } });
      await tx.audit.create({ data: log('RESCHEDULED', d.id + ' ' + bk.eventDate + ' → ' + d.date) });
      const team = await tx.user.findMany({ where: { active: true, role: { in: ops } }, select: { id: true } });
      await tx.notification.createMany({
        data: [...team.map((x) => x.id), bk.userId].map((userId) => ({
          userId,
          bookingId: d.id,
          title: 'Reservation moved',
          message: bk.packageName + ' · ' + d.date + ' at ' + d.time,
        })),
      });
    });
    return { ok: true };
  }
  await requireUser(ops);
  if (path === 'shop/reject') {
    await enforce(u.role, 'Payments');
    const d = z.object({ id, reference: id, reason: z.string().trim().min(3).max(180) }).parse(b);
    await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${d.id}))`;
      const o = await tx.order.findUniqueOrThrow({ where: { id: d.id } });
      if (o.paid || o.gcashReference !== d.reference || ['CANCELLED', 'COMPLETED'].includes(o.status))
        fail('Order changed. Refresh the queue.', 409);
      const guest = o.isGuest ? await tx.guestPickup.update({
        where: { orderId: d.id }, data: { returnReason: d.reason },
      }) : null;
      await tx.order.update({ where: { id: d.id }, data: {
        gcashReference: null, guestDeadline: guest ? new Date(Date.now()+guest.holdMinutes*60000) : null,
      } });
      if (o.userId)
        await tx.notification.create({
          data: {
            userId: o.userId,
            title: 'Check your GCash reference',
            message: '#' + d.id.slice(-6) + ' · ' + d.reason + ' Check your existing transfer before submitting again.',
          },
        });
      await tx.audit.create({ data: log('REFERENCE_RETURNED', d.id + ' ' + d.reason) });
    });
    return { ok: true };
  }
  if (path === 'shop/stock') {
    await enforce(u.role, 'Availability');
    const d = z.object({ id, available: z.boolean() }).parse(b);
    await db.$transaction([
      db.product.update({ where: { id: d.id }, data: { available: d.available } }),
      db.audit.create({ data: log(d.available ? 'AVAILABLE' : 'SOLD_OUT', d.id) }),
    ]);
    return { ok: true };
  }
  if (path === 'shop/close') {
    await enforce(u.role, 'Closing');
    const d = z.object({ date: day, cash: amount, gcash: amount, note: z.string().max(300) }).parse(b);
    if (d.date > todayManila()) fail('Cannot close a future day.');
    await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(36302)`;
      const m = await ledger(d.date, d.date, undefined, tx);
      if ((m.cash !== d.cash || m.gcash !== d.gcash) && !d.note.trim()) fail('Explain the difference before closing.');
      await tx.closing.create({ data: { ...d, actor: u.name, expectedCash: m.cash, expectedGcash: m.gcash } });
      await tx.audit.create({ data: log('DAY_CLOSED', d.date) });
    });
    return { ok: true };
  }
  await requireUser(admin);
  if (path === 'shop/website-editing') {
    const { enabled } = z.object({ enabled: z.boolean() }).strict().parse(b);
    await setWebsiteEditing(u.id, enabled);
    return { enabled };
  }
  if (path === 'shop/reopen') {
    const d = z.object({ date: day }).parse(b);
    await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(36302)`;
      const old = await tx.closing.delete({ where: { date: d.date } });
      await tx.audit.create({ data: log('DAY_REOPENED', JSON.stringify(old)) });
    });
    return { ok: true };
  }
  if (path === 'shop/expense') {
    const d = z
      .object({
        date: day,
        amount: amount.positive(),
        category: z.string().trim().min(2).max(60),
        note: z.string().trim().min(2).max(300),
      })
      .parse(b);
    if (d.date > todayManila()) fail('Choose today or an earlier date.');
    await db.$transaction([
      db.expense.create({ data: { ...d, actor: u.name } }),
      db.audit.create({ data: log('EXPENSE', d.date + ' ' + d.category + ' ' + d.amount) }),
    ]);
    return { ok: true };
  }
  if (path === 'shop/access') {
    const d = z.array(z.enum(permissions)).parse(b);
    if (d.includes('Payments') && !d.includes('Orders')) fail('Payments require the Orders permission.');
    await saveSetting(u.id, 'access', d);
    return { ok: true };
  }
  if (path === 'shop/offers') {
    const d = z
      .array(
        z.object({
          code: z
            .string()
            .trim()
            .toUpperCase()
            .regex(/^[A-Z0-9_-]{2,30}$/),
          percent: z.number().int().min(1).max(99),
          end: day,
          minimum: amount,
          requires: z.array(id).max(20),
        }),
      )
      .max(50)
      .parse(b);
    if (new Set(d.map((x) => x.code)).size !== d.length) fail('Use unique promo codes.');
    await saveSetting(u.id, 'offers', d);
    return { ok: true };
  }
  if (path === 'shop/options') {
    const d = z
      .object({
        id,
        options: z
          .array(
            z.object({
              group: z.string().trim().min(1).max(40),
              label: z.string().trim().min(1).max(60),
              price: amount,
            }),
          )
          .max(100),
      })
      .parse(b);
    if (new Set(d.options.map((x) => JSON.stringify([x.group, x.label]))).size !== d.options.length)
      fail('Remove duplicate choices.');
    await db.$transaction([
      db.product.update({ where: { id: d.id }, data: { options: d.options } }),
      db.audit.create({ data: log('PRODUCT_OPTIONS', d.id) }),
    ]);
    return { ok: true };
  }
  if (path === 'shop/draft' || path === 'shop/publish') {
    const value = schema.parse(b);
    for (const key of ['facebook', 'instagram', 'maps'])
      if (value[key] && !/^https:\/\/[^\s]+$/i.test(String(value[key])))
        fail('Use a secure https link for ' + key + '.');
    await db.$transaction(async (tx) => {
      await requireWebsiteEditing(tx);
      if (path === 'shop/draft') {
        const key = 'draft';
        await tx.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
        await tx.audit.create({ data: log('UPDATED_DRAFT', key) });
        return;
      }
      const old = await tx.setting.findUnique({ where: { key: 'live' } });
      for (const [key, data] of [
        ['previous', old?.value || defaults],
        ['live', value],
      ] as const)
        await tx.setting.upsert({ where: { key }, create: { key, value: data }, update: { value: data } });
      await tx.setting.deleteMany({ where: { key: 'draft' } });
      await tx.audit.create({ data: log('CONTENT_PUBLISHED', 'Website') });
    });
    return { ok: true };
  }
  fail('Unknown action.', 404);
}
