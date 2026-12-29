import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculate, forecast, offsetDay } from '../src/lib/shop';
import { answerShopQuestion, pairings, reviewModel } from '../src/lib/intelligence';
import { summarizeAnalytics } from '../src/lib/analytics';

test('Vouchers respect minimum, bundle, expiry and never spend more points than the balance due', () => {
  const lines = [
    { id: 'a', price: 2025, qty: 2 },
    { id: 'b', price: 3000, qty: 1 },
  ];
  const day = '2026-12-22',
    voucher = { code: 'SET', percent: 10, end: day, minimum: 5000, requires: ['a', 'b'] };
  assert.equal(calculate(lines, [voucher], 'set', 3, day).total, 6045);
  assert.equal(calculate(lines, [voucher], 'set', 999, day).total, 45);
  assert.equal(calculate(lines, [voucher], 'set', 0, offsetDay(day, 1)).discount, 0);
  assert.equal(calculate(lines.slice(0, 1), [voucher], 'set', 0, day).discount, 0);
});
test('Daily estimates abstain with little history and exclude today', () => {
  const today = '2026-12-22';
  assert.equal(forecast({}, today), null);
  const history: Record<string, number> = { [today]: 99999 };
  for (let i = 1; i <= 56; i++) history[offsetDay(today, -i)] = 123;
  const result = forecast(history, today)!;
  assert.equal(result.week.length, 7);
  assert.equal(result.mae, 0);
  assert.ok(result.week.every((d) => d.amount === 123));
});
test('Pairing counts distinct baskets and only returns repeated associations', () => {
  assert.deepEqual(
    pairings([
      ['a', 'b', 'b'],
      ['a', 'b'],
      ['b', 'a', 'c'],
    ]),
    { a: ['b'], b: ['a'], c: [] },
  );
});
test('Review text estimates require sufficient labelled reviews and known words', () => {
  assert.equal(reviewModel([]), null);
  const predict = reviewModel(
    Array.from({ length: 22 }, (_, i) =>
      i % 2 ? { stars: 5, comment: 'great coffee' } : { stars: 1, comment: 'cold meal' },
    ),
  )!;
  assert.equal(predict('great coffee'), 'Positive');
  assert.equal(predict('cold meal'), 'Negative');
  assert.equal(predict('new language'), 'Unclear');
});
test('The helper prioritizes the question over incidental matches', () => {
  const questions = [
    ['Pickup time', 'Ask for a latte'],
    ['Latte', '₱95'],
  ];
  assert.equal(answerShopQuestion(questions, 'latte po')[0].answer, '₱95');
  assert.equal(answerShopQuestion(questions, 'other').length, 0);
});
test('Product totals reconcile including fractional cent splits', () => {
  const now = new Date('2026-11-01T00:00:00Z');
  const items = ['Coffee', 'Meals', 'Pastries'].map((category) => ({
    id: category,
    name: category,
    category,
    price: 100,
    qty: 1,
  }));
  const result = summarizeAnalytics({
    now,
    days: 7,
    orders: [{ createdAt: now, channel: 'POS', status: 'COMPLETED', items, total: 280, paid: 280 }],
    previousOrders: [],
    products: [],
    bookings: [],
  });
  assert.equal(
    result.categoryTotals.reduce((a, r) => a + r.total, 0),
    result.sales,
  );
  assert.equal(result.sales, 280);
});

test('Renamed drink and food categories keep historical sales and their top five groups', () => {
  const now=new Date();
  const orders=['Coffee','Cold brew','Snacks'].map((category,i)=>({
    status:'COMPLETED',channel:'POS',createdAt:now,total:100,paid:100,
    items:[{id:i===2?'wrap':'latte',name:i===2?'Wrap':'Latte',category,qty:1,price:100,
      reportGroup:i===0?undefined:i===2?'Meals':'Coffee'}],
  }));
  const report=summarizeAnalytics({orders,days:7,bookings:[],previousOrders:[],products:[],now});
  assert.equal(report.topCoffee.length,1);
  assert.equal(report.topCoffee[0].qty,2);
  assert.equal(report.topMeals[0].name,'Wrap');
  assert.equal(report.categoryTotals.length,3);
});
