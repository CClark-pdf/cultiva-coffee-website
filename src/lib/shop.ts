export const defaults = {
  brand: 'CULTIVA',
  tagline: 'COFFEE & COMPANY',
  announcement: 'A little pause. A really good coffee.',
  headline: 'Good coffee.\nGood food.',
  accent: 'Better company.',
  description:
    'Your morning ritual, a slow afternoon, or a reason to get together. There’s a little something for every moment.',
  promoBanner: '',
  featuredTitle: 'A few good reasons to stay.',
  cartTitle: 'Bring a little Cultiva to your celebration.',
  cartText: 'From intimate gatherings to big milestones, make room for good coffee and great conversations.',
  storyTitle: 'Small rituals. Meaningful moments.',
  story: 'Cultiva is a place for your everyday coffee, a comforting meal, and the people you share them with.',
  storyMore:
    'Whether you’re picking up your usual or bringing our coffee cart to a celebration, we want the experience to feel thoughtful, simple, and welcoming.',
  address: '',
  hours: '',
  phone: '',
  email: '',
  maps: '',
  facebook: '',
  instagram: '',
  footer: 'Good things happen over coffee.',
  faq: 'How do I collect my order? | Choose a pickup time at checkout and show your order number at the counter.\nWhen is my cart reserved? | After the shop verifies your 50% deposit and confirms the date.',
  policy: 'A 50% verified deposit and shop confirmation reserve your date. Pay the balance before completion.',
  paymentInfo: '',
  prepMinutes: 30,
  extraRate: 0,
  earnEvery: 0,
};
export type Content = typeof defaults;
export type Choice = { group: string; label: string; price: number };
export type Offer = { code: string; percent: number; end: string; minimum: number; requires: string[] };
export const permissions = [
  'POS',
  'Orders',
  'Payments',
  'Reservations',
  'Equipment',
  'Availability',
  'Closing',
] as const;
export function calculate(
  items: { id: string; price: number; qty: number }[],
  offers: Offer[],
  code: string,
  points: number,
  day: string,
) {
  const subtotal = items.reduce((a, i) => a + i.price * i.qty, 0);
  const offer = offers.find(
    (o) =>
      o.code === code.trim().toUpperCase() &&
      o.end >= day &&
      o.minimum <= subtotal &&
      o.requires.every((id) => items.some((i) => i.id === id)),
  );
  const discount = offer ? Math.floor((subtotal * offer.percent) / 100) : 0;
  const maxPoints = Math.max(0, Math.floor((subtotal - discount - 1) / 100));
  const used = Math.min(points, maxPoints);
  return { subtotal, discount: discount + used * 100, total: subtotal - discount - used * 100, used, offer, maxPoints };
}
export const offsetDay = (day: string, days: number) =>
  new Date(Date.parse(day + 'T00:00:00Z') + days * 86400000).toISOString().slice(0, 10);
export function forecast(history: Record<string, number>, today: string) {
  const days = Object.keys(history)
    .filter((d) => d < today)
    .sort();
  if (days.length < 14 || days[0] > offsetDay(today, -28)) return null;
  function predict(date: string) {
    const sample = Array.from({ length: 8 }, (_, i) => offsetDay(date, -7 * (i + 1))).filter(
      (d) => d >= days[0] && d < today,
    );
    return Math.round(sample.reduce((a, d) => a + (history[d] || 0), 0) / Math.max(1, sample.length));
  }
  const lastWeek = Array.from({ length: 7 }, (_, i) => offsetDay(today, i - 7));
  return {
    mae: Math.round(lastWeek.reduce((n, d) => n + Math.abs(predict(d) - (history[d] || 0)), 0) / 7),
    week: Array.from({ length: 7 }, (_, i) => {
      const day = offsetDay(today, i + 1);
      return { day, amount: predict(day) };
    }),
  };
}
