import { db } from './db';

export async function expireGuests() {
  // An atomic predicate keeps a payment or submitted reference from losing a race with expiry.
  await db.order.updateMany({ where: {
    isGuest: true, status: 'PENDING', paymentChoice: 'GCash', paid: 0,
    gcashReference: null, guestDeadline: { lte: new Date() },
  }, data: { status: 'CANCELLED', guestDeadline: null } });
}


export async function cleanupGuests() {
  await expireGuests();
  const now = new Date();
  await db.guestChallenge.deleteMany({where:{expiresAt:{lte:now}}});
  await db.attempt.deleteMany({where:{expiresAt:{lte:now},OR:[{key:{startsWith:'guest-'}},{key:{startsWith:'pickup-code:'}}]}});
}
